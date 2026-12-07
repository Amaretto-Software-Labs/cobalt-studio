// SPDX-License-Identifier: MIT
import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { exportCut } from './export-cut.mjs';
import { validate } from './storyboard.mjs';
import { projectFromTake, readJson, writeJson } from '../studio/project-store.mjs';

const usage = `Usage: npm run headless -- STORYBOARD OUTPUT_DIR [--preview-id ID] [--cut tutorial|showcase] [--capture-only]

Capture locally by default. Supply --preview-id to use the current Enclave browser in a Cobalt task.
Studio writes an editable project and a finished MP4. --capture-only skips the final render.
Use a fresh output directory. Successful runs print artifact paths as JSON.`;

function recordLocal(script, take) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [fileURLToPath(new URL('./record.mjs', import.meta.url)), script, take],
      { stdio: ['ignore', process.stderr, process.stderr] });
    child.once('error', reject);
    child.once('exit', (code, signal) => code === 0 ? resolve() : reject(new Error('Local recording stopped: ' + (signal || code))));
  });
}

export async function headless(args, { connectPreview } = {}) {
  const { positionals, values } = parseArgs({ args, allowPositionals: true, options: {
    'preview-id': { type: 'string' }, cut: { type: 'string' }, 'capture-only': { type: 'boolean' }, help: { type: 'boolean' },
  } });
  if (values.help) return usage;
  if (positionals.length !== 2) throw new Error(usage);
  const cutId = values.cut ?? 'tutorial';
  if (!['tutorial', 'showcase'].includes(cutId)) throw new Error('Choose --cut tutorial or --cut showcase.');
  const previewId = values['preview-id'];
  if (previewId !== undefined && !previewId.trim()) throw new Error('--preview-id requires a preview ID.');
  const [script, dir] = positionals.map(value => path.resolve(value));
  const plan = await readJson(script);
  validate(plan);
  await mkdir(path.dirname(dir), { recursive: true });
  await mkdir(dir);
  const take = path.join(dir, 'takes', 'source');
  if (previewId) {
    const { recordPreview } = await import('./record-preview.mjs');
    await recordPreview(plan, take, previewId, connectPreview);
  } else {
    await recordLocal(script, take);
  }
  const project = await projectFromTake(dir, take, { copy: false });
  const projectFile = path.join(dir, 'project.json');
  await writeJson(projectFile, project);
  const recording = path.join(take, 'demo.mp4');
  const artifacts = { project: projectFile, recording, captions: path.join(take, 'captions.vtt') };
  if (values['capture-only']) return artifacts;

  const relative = 'exports/source/' + cutId + '-headless.mp4';
  const output = path.join(dir, relative);
  await exportCut({ videoPath: recording, capture: project.capture, cut: project.cuts[cutId],
    outputPath: output, videosDir: path.join(dir, 'videos'), audioDir: path.join(dir, 'audio') });
  project.exports[cutId] = '/media/' + relative;
  await writeJson(projectFile, project);
  return { ...artifacts, film: output };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const result = await headless(process.argv.slice(2));
    console.log(typeof result === 'string' ? result : JSON.stringify(result));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
