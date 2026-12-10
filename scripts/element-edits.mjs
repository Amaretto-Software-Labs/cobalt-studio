// SPDX-License-Identifier: MIT
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual, parseArgs } from 'node:util';
import lockfile from 'proper-lockfile';
import { captureForCut, elementClipFrames, validateCut, validateNewCutElementTiming } from '../studio/composition.mjs';
import { discoverElements, getElementCut, requireEditableCapture } from '../studio/element-catalog.mjs';
import { isDepthAnimation, isElementId, MAX_ELEMENT_ANIMATIONS, validateElementAnimations } from '../studio/element-animations.mjs';
import { readBackground } from '../studio/background-store.mjs';
import { readJson, verifySource, writeJson } from '../studio/project-store.mjs';

const usage = `Usage: npm run --silent elements -- discover PROJECT [--cut ID] [--clip ID] [--query TEXT]
       npm run --silent elements -- preview PROJECT PATCH OUTPUT_DIR [--cut ID] [--clip ID] [--frame FRAME] [--film]
       npm run --silent elements -- apply PROJECT PATCH --revision REVISION

PATCH is a JSON array of {cut, clip, upsert?, remove?} operations.
Upsert uses stable animation IDs. Remove lists animation IDs.
Lift and Explode use ordered targets, depth (0–1), liftFrames and returnFrames.
Hold lasts for the remaining frames in durationFrames.
Preview samples the final composition at a clip-local frame. Add --film for a full render.
Apply writes the batch to a closed local project. Use the revision returned by discovery or preview.`;

function updateShot(cut, edit) {
  const shot = cut.shots.find(shot => shot.beatId === edit.clip && !shot.video);
  if (!shot) throw new Error(`Unknown recorded clip ${edit.clip} in presentation ${cut.id}.`);
  const animations = new Map((shot.elementAnimations ?? []).map(animation => [animation.id, animation]));
  for (const id of edit.remove ?? []) animations.delete(id);
  validateElementAnimations(edit.upsert);
  for (const animation of edit.upsert ?? []) animations.set(animation.id, animation);
  if (animations.size) shot.elementAnimations = [...animations.values()];
  else delete shot.elementAnimations;
}

export function elementRevision(project) {
  return createHash('sha256').update(JSON.stringify(project)).digest('hex');
}

export function applyElementEdits(project, patch, { expectedRevision } = {}) {
  const capture = requireEditableCapture(project);
  if (!Array.isArray(patch) || !patch.length || patch.length > 100) throw new Error('Provide from 1 to 100 clip edits.');
  const changes = {};
  for (const edit of patch) {
    if (typeof edit?.cut !== 'string' || typeof edit.clip !== 'string' ||
        Object.keys(edit).some(key => !['cut', 'clip', 'upsert', 'remove'].includes(key)) ||
        (edit.upsert === undefined && edit.remove === undefined) ||
        (edit.remove !== undefined && (!Array.isArray(edit.remove) || edit.remove.length > MAX_ELEMENT_ANIMATIONS || !edit.remove.every(isElementId)))) {
      throw new Error('Each edit needs a cut ID, clip ID and an upsert or remove array.');
    }
    const cut = getElementCut(project, edit.cut);
    changes[cut.id] ??= structuredClone(cut);
    updateShot(changes[cut.id], edit);
  }
  const cuts = { ...project.cuts }, exports = { ...project.exports };
  const changedCuts = [];
  for (const [id, cut] of Object.entries(changes)) {
    if (isDeepStrictEqual(cut, cuts[id])) continue;
    validateCut(cut, capture);
    validateNewCutElementTiming(cut, capture, cuts[id]);
    cuts[id] = cut;
    delete exports[id];
    changedCuts.push(id);
  }
  if (expectedRevision !== undefined && expectedRevision !== elementRevision(project) && changedCuts.length) {
    const error = new Error('The project changed after discovery or preview. Refresh the project before applying the batch.');
    error.code = 'stale_project';
    throw error;
  }
  return { project: { ...project, cuts, exports }, changedCuts };
}

export async function previewElementFrames(dir, project, cutId, clipId, localFrames) {
  const source = requireEditableCapture(project);
  const cut = getElementCut(project, cutId);
  validateCut(cut, source);
  const capture = captureForCut(source, cut);
  const index = capture.timeline.findIndex(beat => beat.id === clipId && !beat.video);
  if (index === -1) throw new Error('Unknown recorded clip: ' + clipId);
  const { first, count } = elementClipFrames(capture, index);
  if (!Array.isArray(localFrames) || !localFrames.length || localFrames.length > 8 ||
      localFrames.some(frame => !Number.isSafeInteger(frame) || frame < 0 || frame >= count)) {
    throw new Error(`Choose one to eight clip-local frames between 0 and ${count - 1}.`);
  }
  const videoPath = await verifySource(dir, source);
  const background = cut.backgroundImage ? await readBackground(dir, cut.backgroundImage) : undefined;
  const { sampleExportFrames } = await import('./export-cut.mjs');
  const data = await sampleExportFrames({ videoPath, capture, cut, frames: localFrames.map(frame => frame + first),
    background, videosDir: path.join(dir, 'videos') });
  return localFrames.map((frame, index) => ({ frame, data: data[index], mimeType: 'image/jpeg' }));
}

async function run(args) {
  const { positionals, values } = parseArgs({ args, allowPositionals: true, options: {
    cut: { type: 'string' }, clip: { type: 'string' }, query: { type: 'string' }, frame: { type: 'string' },
    film: { type: 'boolean' }, revision: { type: 'string' }, help: { type: 'boolean' },
  } });
  if (values.help) return usage;
  const [action, projectPath, patchPath, outputPath] = positionals;
  const expected = { discover: 2, apply: 3, preview: 4 };
  if (!Object.hasOwn(expected, action) || positionals.length !== expected[action] ||
      (action !== 'discover' && values.query !== undefined) ||
      (action !== 'preview' && (values.frame !== undefined || values.film !== undefined)) ||
      (values.film && (values.clip !== undefined || values.frame !== undefined)) ||
      (action !== 'apply' && values.revision !== undefined) ||
      (action === 'apply' && (values.cut !== undefined || values.clip !== undefined ||
        !/^[a-f0-9]{64}$/.test(values.revision ?? '')))) throw new Error(usage);
  const dir = path.resolve(projectPath);
  const file = path.join(dir, 'project.json');
  if (action === 'discover') {
    const project = await readJson(file);
    return { ...discoverElements(project, values), revision: elementRevision(project) };
  }
  const patch = await readJson(path.resolve(patchPath));
  if (action === 'apply') {
    const release = await lockfile.lock(dir).catch(error => {
      if (error.code === 'ELOCKED') throw new Error('Close the Studio window and stop its project server before applying the batch.');
      throw error;
    });
    try {
      const { project, changedCuts } = applyElementEdits(await readJson(file), patch, { expectedRevision: values.revision });
      if (changedCuts.length) {
        project.chatRevision = crypto.randomUUID();
        await writeJson(file, project);
      }
      return { project: file, captureId: project.capture.id, changedCuts, revision: elementRevision(project) };
    } finally { await release(); }
  }
  const original = await readJson(file);
  const revision = elementRevision(original);
  const { project, changedCuts } = applyElementEdits(original, patch);
  const { capture } = project;
  const targetedCuts = [...new Set(patch.map(edit => edit.cut))];
  if (!values.cut && targetedCuts.length > 1) throw new Error('Choose a presentation with --cut when previewing a batch across presentations.');
  const cut = getElementCut(project, values.cut ?? targetedCuts[0]);
  const output = path.resolve(outputPath);
  const result = { captureId: capture.id, cut: cut.id, changedCuts, revision };
  if (!values.film) {
    const edit = patch.find(edit => edit.cut === cut.id && (!values.clip || edit.clip === values.clip));
    const clip = values.clip ?? edit?.clip;
    if (!clip) throw new Error('Choose a recorded clip with --clip.');
    const animation = edit?.upsert?.[0];
    const defaultFrame = animation ? animation.startFrame + Math.min(animation.durationFrames - 1,
      isDepthAnimation(animation) ? animation.liftFrames : Math.floor(animation.durationFrames / 2)) : 0;
    const frame = values.frame === undefined ? defaultFrame : /^[0-9]+$/.test(values.frame) ? Number(values.frame) : NaN;
    const [sample] = await previewElementFrames(dir, project, cut.id, clip, [frame]);
    const image = path.join(output, 'preview.jpg');
    await mkdir(output, { recursive: true });
    await writeFile(image, Buffer.from(sample.data, 'base64'), { flag: 'wx' });
    return { ...result, clip, frame, image };
  }
  const videoPath = await verifySource(dir, capture);
  await mkdir(path.dirname(output), { recursive: true });
  await mkdir(output);
  const film = path.join(output, `preview.${cut.format ?? 'mp4'}`);
  const background = cut.backgroundImage ? await readBackground(dir, cut.backgroundImage) : undefined;
  const { exportCut } = await import('./export-cut.mjs');
  await exportCut({ videoPath, capture, cut, outputPath: film, background,
    videosDir: path.join(dir, 'videos'), audioDir: path.join(dir, 'audio') });
  return { ...result, film };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const result = await run(process.argv.slice(2));
    console.log(typeof result === 'string' ? result : JSON.stringify(result, null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
