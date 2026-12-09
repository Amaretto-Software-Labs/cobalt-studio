// SPDX-License-Identifier: MIT
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createHash, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { copyFile, mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createCuts, validateCut } from './composition.mjs';
import { isElementId } from './element-animations.mjs';
import { replayFile } from '../scripts/ui-replay.mjs';
import { beatId, validate } from '../scripts/storyboard.mjs';

export const readJson = async file => JSON.parse(await readFile(file, 'utf8'));

export async function writeJson(file, value) {
  const temp = file + '.' + randomUUID() + '.tmp';
  try {
    await writeFile(temp, JSON.stringify(value, null, 2) + '\n');
    await rename(temp, file);
  } finally {
    await rm(temp, { force: true });
  }
}

export async function savedScripts(dir) {
  try {
    return await readJson(path.join(dir, 'script-library.json'));
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}

export async function saveScript(dir, storyboard) {
  validate(storyboard);
  const scripts = await savedScripts(dir);
  const id = createHash('sha256').update(JSON.stringify(storyboard)).digest('hex');
  if (!scripts.some(script => script.id === id)) {
    scripts.unshift({ id, savedAt: new Date().toISOString(), storyboard });
    await writeJson(path.join(dir, 'script-library.json'), scripts);
  }
  return scripts;
}

async function hashFile(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

export async function verifySource(dir, capture) {
  if (typeof capture.id !== 'string' || !/^[\w-]+$/.test(capture.id)) throw new Error('Invalid capture ID.');
  const source = path.join(dir, 'takes', capture.id, 'demo.mp4');
  if (await hashFile(source) !== capture.sha256) {
    throw new Error('The original recording has changed. Restore the matching demo.mp4 to continue.');
  }
  return source;
}

const run = promisify(execFile);

// Chromium and FFmpeg can disagree when converting full-range H.264 to RGB.
// Keep the original media as the export source and normalize only its browser preview.
async function browserMedia(take, width, height, duration) {
  const source = path.join(take, 'demo.mp4');
  const { stdout } = await run('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries',
    'stream=width,height,color_range,duration', '-of', 'json', source]);
  const stream = JSON.parse(stdout).streams[0];
  if (!stream || !Number.isFinite(Number(stream.duration)) || stream.width !== width || stream.height !== height || Math.abs(Number(stream.duration) - duration) > 0.15)
    throw new Error('The capture video dimensions or duration disagree with the manifest.');
  if (stream.color_range !== 'pc') return 'demo.mp4';
  const proxy = path.join(take, 'preview.mp4');
  try { await stat(proxy); }
  catch (error) {
    if (error.code !== 'ENOENT') throw error;
    const temp = path.join(take, randomUUID() + '.mp4');
    try {
      await run('ffmpeg', ['-nostdin', '-v', 'error', '-i', source, '-map', '0:v:0', '-an',
        '-vf', 'scale=in_range=full:out_range=tv,format=yuv420p', '-color_range', 'tv',
        '-c:v', 'libx264', '-crf', '15', '-preset', 'veryfast', '-threads', '2', '-movflags', '+faststart', temp]);
      await rename(temp, proxy);
    } finally {
      await rm(temp, { force: true });
    }
  }
  return 'preview.mp4';
}

function captureMetadata(storyboard, manifest, trim) {
  const width = manifest.width ?? storyboard.viewport.width;
  const height = manifest.height ?? storyboard.viewport.height;
  const duration = Number(manifest.duration ?? manifest.metadata?.format?.duration);
  if (width !== storyboard.viewport.width || height !== storyboard.viewport.height || !Number.isFinite(duration) || duration <= 0 ||
      !Array.isArray(manifest.timeline) || manifest.timeline.length !== storyboard.clips.length) {
    throw new Error('The capture manifest must contain dimensions, a duration and one timeline entry per storyboard clip.');
  }
  let previousEnd = 0;
  const ids = new Set();
  const timeline = manifest.timeline.map((row, i) => {
    const expectedId = beatId(storyboard.clips[i], i);
    const id = row.id ?? expectedId;
    if (row.id != null && row.id !== expectedId) throw new Error('The storyboard and manifest disagree on clip ' + (i + 1));
    if (row.target && (!['x','y','width','height'].every(key => Number.isFinite(row.target[key])) ||
        row.target.width <= 0 || row.target.height <= 0)) throw new Error('Invalid target bounds at clip ' + (i + 1));
    if (typeof id !== 'string' || ids.has(id) || !Number.isFinite(row.start) || row.start < 0 || !Number.isFinite(row.end) ||
        row.start < previousEnd - 0.001 || row.end <= row.start || row.end > duration + 0.15) {
      throw new Error('Invalid capture timing or clip ID at clip ' + (i + 1));
    }
    ids.add(id);
    previousEnd = row.end;
    const caption = row.caption ?? storyboard.clips[i].caption ?? '';
    const actionAt = row.actionAt ?? row.start;
    const point = row.point ?? null;
    if (typeof caption !== 'string' || caption.length > 300 ||
        !Number.isFinite(actionAt) || actionAt < row.start || actionAt > row.end ||
        (point !== null && (!Number.isFinite(point.x) || !Number.isFinite(point.y)))) {
      throw new Error('Invalid capture caption, action time or cursor position at clip ' + (i + 1));
    }
    const elements = row.elements;
    if (elements !== undefined) validateRecordedElements(elements, manifest.uiReplaySha256, i);
    return { id, caption, start: row.start, end: row.end, action: storyboard.clips[i].action,
      actionAt, point, target: row.target ?? null, ...(elements === undefined ? {} : { elements }) };
  });
  const trimTop = Number(trim ?? manifest.trimTop ?? 0);
  if (!Number.isFinite(trimTop) || trimTop < 0 || trimTop >= height) throw new Error('Invalid capture top trim.');
  return { width, height, duration, timeline, trimTop };
}

function validateRecordedElements(elements, replay, clipIndex) {
  const seen = new Set();
  const invalid = () => new Error('Invalid element catalog at clip ' + (clipIndex + 1));
  if (!replay || !Array.isArray(elements) || elements.length > 128) throw invalid();
  for (const element of elements) {
    if (!element || !isElementId(element.id) || seen.has(element.id) || typeof element.label !== 'string' ||
        !element.label.trim() || element.label.length > 120 || !['x', 'y', 'width', 'height'].every(key => Number.isFinite(element[key])) ||
        element.x < 0 || element.y < 0 || element.width <= 0 || element.height <= 0 ||
        element.x + element.width > 1 + 1e-8 || element.y + element.height > 1 + 1e-8) throw invalid();
    if ((element.firstFrame !== undefined || element.lastFrame !== undefined) &&
        (!Number.isSafeInteger(element.firstFrame) || !Number.isSafeInteger(element.lastFrame) ||
          element.firstFrame < 0 || element.lastFrame < element.firstFrame)) throw invalid();
    seen.add(element.id);
  }
}

export async function projectFromTake(dir, take, { copy = true, trim = undefined } = {}) {
  const storyboard = await readJson(path.join(take, 'storyboard.json'));
  validate(storyboard);
  const manifest = await readJson(path.join(take, 'manifest.json'));
  const metadata = captureMetadata(storyboard, manifest, trim);
  const id = copy ? randomUUID() : path.basename(take);
  const targetDir = path.join(dir, 'takes', id);
  if (copy) {
    await mkdir(path.dirname(targetDir), { recursive: true });
    await mkdir(targetDir);
  }
  try {
    if (copy) {
      for (const name of ['demo.mp4', 'manifest.json', 'storyboard.json', ...(manifest.uiReplaySha256 ? [replayFile] : [])]) {
        await copyFile(path.join(take, name), path.join(targetDir, name));
      }
    }
    if (manifest.uiReplaySha256) {
      if (await hashFile(path.join(targetDir, replayFile)) !== manifest.uiReplaySha256) throw new Error('The UI recording disagrees with the manifest.');
      metadata.uiReplaySha256 = manifest.uiReplaySha256;
      metadata.colorScheme = storyboard.theme ?? 'dark';
    }
    const media = await browserMedia(targetDir, metadata.width, metadata.height, metadata.duration);
    const sha256 = await hashFile(path.join(targetDir, 'demo.mp4'));
    const capture = { id, title: storyboard.title, sha256, videoUrl: '/media/takes/' + id + '/' + media, ...metadata };
    const cuts = createCuts(capture, storyboard);
    for (const cut of Object.values(cuts)) validateCut(cut, capture);
    return { storyboard, capture, cuts, exports: {} };
  } catch (error) {
    if (copy) await rm(targetDir, { recursive: true, force: true });
    throw error;
  }
}

export async function openProject(dir, template, importTake, trim) {
  await mkdir(dir, { recursive: true });
  const file = path.join(dir, 'project.json');
  try {
    const saved = await readJson(file);
    if (importTake) throw new Error('This project already exists. Open it without --import-take, or choose a fresh project directory.');
    validate(saved.storyboard);
    if (saved.scriptDraft) validate(saved.scriptDraft);
    if (!saved.cuts || !Object.keys(saved.cuts).length) throw new Error('The saved project needs a presentation.');
    for (const id of Object.keys(saved.cuts)) {
      if (saved.cuts?.[id]?.id !== id) throw new Error('Missing saved ' + id + ' cut.');
      validateCut(saved.cuts[id], saved.capture);
    }
    if (!saved.exports || typeof saved.exports !== 'object' || Array.isArray(saved.exports)) {
      throw new Error('Invalid saved project exports.');
    }
    for (const [kind, url] of Object.entries(saved.exports)) {
      const match = typeof url === 'string' && /^\/media\/exports\/([\w-]+)\/([\w-]+)\.(?:mp4|webm)$/.exec(url);
      if (!match || match[1] !== (saved.capture?.id ?? 'sequence') || !Object.hasOwn(saved.cuts, kind) || !match[2].startsWith(kind + '-')) throw new Error('Invalid saved project export path.');
    }
    if (saved.capture) {
      const c = saved.capture;
      captureMetadata(saved.storyboard, c);
      await verifySource(dir, c);
      const media = await browserMedia(path.join(dir, 'takes', c.id), c.width, c.height, c.duration);
      const url = '/media/takes/' + c.id + '/' + media;
      if (c.videoUrl !== url) {
        c.videoUrl = url;
        await writeJson(file, saved);
      }
    }
    return saved;
  } catch (error) {
    if (error.code !== 'ENOENT' || error.path !== file) throw error;
  }
  const storyboard = importTake ? null : await readJson(template);
  const project = importTake ? await projectFromTake(dir, importTake, { trim })
    : { storyboard, capture: null, cuts: createCuts(null, storyboard), exports: {} };
  await writeJson(file, project);
  return project;
}
