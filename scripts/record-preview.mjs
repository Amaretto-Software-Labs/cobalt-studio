// SPDX-License-Identifier: MIT
import { execFile } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { promisify } from 'node:util';
import { beatCaption, beatId, playBeat, validate } from './storyboard.mjs';
import { writeJson } from '../studio/project-store.mjs';

const run = promisify(execFile);

async function connectPreview(options) {
  let runtime;
  try { runtime = await import('/opt/cobaltcode/browser/index.mjs'); }
  catch (error) {
    if (error.code !== 'ERR_MODULE_NOT_FOUND') throw error;
    throw new Error('Using --preview-id requires a Cobalt task image with the Enclave Playwright helper.', { cause: error });
  }
  return runtime.connectTaskBrowserFromCobalt(options);
}

function seconds(timestamp) {
  return timestamp.split(':').reduce((total, part) => total * 60 + Number(part), 0);
}

async function materialize(take, plan, measured, media) {
  if (!media?.path || !media.captionsPath) throw new Error('Enclave returned no workspace video or caption file.');
  const { stdout } = await run('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries',
    'stream=width,height,duration', '-of', 'json', media.path]);
  const [video] = JSON.parse(stdout).streams;
  const duration = Number(video?.duration);
  if (!Number.isFinite(duration) || duration <= 0) throw new Error('Enclave returned a video without a usable duration.');
  const viewport = { width: video.width, height: video.height };
  const capturedPlan = { ...plan, viewport };
  validate(capturedPlan);
  const vtt = await readFile(media.captionsPath, 'utf8');
  const cues = [...vtt.replaceAll('\r', '').matchAll(/^(\d+:\d\d:\d\d\.\d{3}) --> (\d+:\d\d:\d\d\.\d{3})\n([^\n]+)/gm)];
  if (cues.length !== measured.length) throw new Error('Enclave caption timings do not cover every storyboard clip.');
  const captions = [];
  let previousEnd = 0;
  const timeline = cues.map(([, from, to, label], index) => {
    const { id, caption, action, box, size, actionOffset } = measured[index];
    const start = seconds(from), end = seconds(to);
    if (label.trim() !== id || start < previousEnd || end <= start || end > duration + 0.15)
      throw new Error('Invalid Enclave recording segment for ' + id);
    previousEnd = end;
    const sx = viewport.width / size.width, sy = viewport.height / size.height;
    const target = box && Math.abs(sx / sy - 1) < 0.01 && box.width > 0 && box.height > 0
      ? { x: box.x * sx, y: box.y * sy, width: box.width * sx, height: box.height * sy } : undefined;
    if (caption.trim()) {
      const escaped = caption.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
        .split(/\r\n?|\n/).map(line => line.trim() ? line : '\u00a0').join('\n');
      captions.push(from + ' --> ' + to + '\n' + escaped);
    }
    return { id, caption, action, start, end, actionAt: Math.min(end, start + actionOffset), target };
  });
  const captionsPath = path.join(take, 'captions.vtt');
  await writeFile(captionsPath, 'WEBVTT\n\n' + captions.join('\n\n') + '\n');
  // Replace the transport's step IDs with the storyboard's complete, optional captions.
  const inputs = captions.length ? ['-i', captionsPath, '-map', '0:v:0', '-map', '0:a?', '-map', '1:s:0', '-c:s', 'mov_text'] :
    ['-map', '0:v:0', '-map', '0:a?'];
  await run('ffmpeg', ['-nostdin', '-v', 'error', '-i', media.path, ...inputs, '-c:v', 'copy', '-c:a', 'copy',
    '-movflags', '+faststart', path.join(take, 'demo.mp4')]);
  await writeJson(path.join(take, 'storyboard.json'), capturedPlan);
  await writeJson(path.join(take, 'manifest.json'), { target: 'preview', title: plan.title, ...viewport, duration, timeline });
}

export function previewStartUrl(pageUrl, route, previewId) {
  const current = new URL(pageUrl);
  if (!['http:', 'https:'].includes(current.protocol)) throw new Error('Open the target app in the selected preview first.');
  const start = new URL(route, current);
  if (start.origin !== current.origin) throw new Error('The storyboard must start on the selected preview origin.');
  // Dedicated preview hosts serve the app at /. Shared ingress mounts it under the preview ID.
  const mount = /^\/api\/previews\/([^/]+)\/(?:content|proxy)(?=\/|$)/.exec(current.pathname);
  if (mount && mount[1].toLowerCase() === previewId.toLowerCase()) start.pathname = mount[0] + start.pathname;
  return start.href;
}

export async function recordPreview(plan, take, previewId, connect = connectPreview, resume) {
  await mkdir(take, { recursive: true });
  if (resume) {
    const { measured, media } = await resume();
    return materialize(take, plan, measured, media);
  }
  const session = await connect({ previewId, recording: true, resultPath: path.join(take, 'session.json') });
  try {
    const page = session.page;
    const signal = session.signal;
    // A hosted session has already opened the requested route and followed any sign-in redirects.
    if (!session.startPageLoaded) {
      const start = previewStartUrl(page.url(), plan.start, previewId);
      if (start !== page.url()) await page.goto(start, { waitUntil: 'domcontentloaded' });
    }
    await page.getByRole(plan.ready.role, { name: plan.ready.name, exact: true }).waitFor({ timeout: 90000 });
    await page.evaluate(() => document.fonts.ready.then(() => true));
    const measured = [];
    const result = await session.run(async () => {
      for (const [index, beat] of plan.clips.entries()) {
        signal?.throwIfAborted();
        const id = beatId(beat, index);
        await session.step(id, async activePage => {
          const began = performance.now();
          const size = await activePage.evaluate(() => ({ width: innerWidth, height: innerHeight }));
          let actionOffset = 0;
          const box = await playBeat(activePage, beat, 32, { measureTarget: true,
            onAction: () => { actionOffset = (performance.now() - began) / 1000; } });
          await wait(beat.hold ?? 500, undefined, { signal });
          measured.push({ id, caption: beatCaption(beat), action: beat.action, box, size, actionOffset });
        });
      }
    }, { record: true, beforeFinalize: recording => session.checkpointRecording?.(recording, measured) });
    if (result.execution.status !== 'passed' || result.recording.status !== 'ready')
      throw new Error(result.recording.error || 'Enclave could not finalize the storyboard recording.');
    await materialize(take, plan, measured, result.recording.value);
  } finally {
    await session.disconnect();
  }
}
