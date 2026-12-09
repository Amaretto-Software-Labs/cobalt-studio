import { beginElementCapture, beginUiRecording, collectAssets, readUiElements, saveUiRecording } from './ui-replay.mjs';
import { beatCaption, beatId, validate, playBeat } from './storyboard.mjs';
import { localWalkthrough } from './local-walkthrough.mjs';
import { chromium } from '@playwright/test';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { setTimeout as wait } from 'node:timers/promises';

const root = fileURLToPath(new URL('../', import.meta.url));
const fps = 24;

function liveOrigin(input) {
  const url = new URL(input);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password ||
      url.href !== url.origin + '/' || !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
    throw new Error('STUDIO_APP_URL must be a loopback HTTP(S) origin. Put the page path in the storyboard.');
  return url.origin;
}

function launchStage(scratch) {
  const stage = process.env.STUDIO_STAGE_DIR;
  const args = stage
    ? ['scripts/serve.mjs', path.resolve(stage)]
    : ['scripts/author.mjs', '--project', path.join(scratch, 'subject'), '--port', '0'];
  return spawn(process.execPath, args, { cwd: root, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, NO_COLOR: '1', PORT: '0' } });
}

function visibleBounds(box, viewport) {
  if (!box) return;
  const x = Math.max(0, box.x);
  const y = Math.max(0, box.y);
  const width = Math.min(viewport.width, box.x + box.width) - x;
  const height = Math.min(viewport.height, box.y + box.height) - y;
  if (width > 0 && height > 0) return { x, y, width, height };
}

function vttText(caption) {
  return caption.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .split(/\r\n?|\n/).map(line => line.trim() ? line : '\u00a0').join('\n');
}

const plan = JSON.parse(fs.readFileSync(process.argv.slice(2).find(arg => arg !== '--check') || process.env.STUDIO_DEFAULT_SCRIPT || path.join(root, 'examples/style-title.json'), 'utf8'));
validate(plan);
if (process.argv.includes('--check')) {
  console.log(plan.title + '\n' + plan.clips.map((beat, i) => (i + 1) + '. ' + beatCaption(beat) + ' (' + beat.action + ')').join('\n'));
  process.exit(0);
}
const out = path.resolve(process.argv[3] || path.join(os.tmpdir(), 'studio-demo-' + Date.now()));
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.mkdirSync(out); // A take must never overwrite another take.
fs.writeFileSync(path.join(out, 'storyboard.json'), JSON.stringify(plan, null, 2));
const frames = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-frames-'));
let server, browser, page, currentBeat;
try {
  const live = process.env.STUDIO_APP_URL;
  const stage = process.env.STUDIO_STAGE_DIR;
  if (localWalkthrough && (live || stage)) throw new Error('Local walkthroughs require the standalone Studio target.');
  if (live && stage) throw new Error('Choose one capture target: STUDIO_APP_URL or STUDIO_STAGE_DIR.');
  const origin = live ? liveOrigin(live) : await new Promise((resolve, reject) => {
    server = launchStage(frames);
    const timeout = setTimeout(() => reject(new Error('Demo server startup timed out')), 30000);
    server.once('error', error => { clearTimeout(timeout); reject(error); });
    server.once('exit', code => { clearTimeout(timeout); reject(new Error('Demo stage exited with ' + code)); });
    server.stdout.on('data', data => {
      const match = data.toString().match(/http:\/\/127\.0\.0\.1:\d+/);
      if (match) { clearTimeout(timeout); resolve(match[0]); }
    });
    server.stderr.on('data', data => process.stderr.write(data));
  });
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  const context = await browser.newContext({ viewport: plan.viewport, deviceScaleFactor: 1, colorScheme: plan.theme ?? 'dark',
    locale: 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
  await context.route('**/*', route => {
    if (new URL(route.request().url()).origin === origin) return route.continue();
    return route.abort('blockedbyclient');
  });
  if (localWalkthrough) await context.addInitScript(() => {
    window.studioHost = { capabilities: { localAgent: false } };
  });
  page = await context.newPage();
  // Canvas-heavy apps (including Studio) and full-page navigation need a pixel recording.
  const mode = process.env.STUDIO_CAPTURE_MODE || (live || stage ? 'dom' : 'video');
  if (!['video', 'dom'].includes(mode)) throw new Error('STUDIO_CAPTURE_MODE must be video or dom.');
  const getAssets = mode === 'dom' ? collectAssets(page) : null;
  let latestClick;
  await page.exposeFunction('__studioRecordClick', click => { latestClick = click; });
  await page.addInitScript(() => {
    window.addEventListener('click', event => {
      if (event.isTrusted) {
        void window.__studioRecordClick({
          timestamp: performance.timeOrigin + event.timeStamp,
          point: { x: event.clientX, y: event.clientY },
        });
      }
    }, { capture: true });
  });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(20000);
  await page.goto(origin + plan.start, { waitUntil: 'domcontentloaded' });
  await page.getByRole(plan.ready.role, { name: plan.ready.name, exact: true }).waitFor({ timeout: 90000 });
  await page.evaluate(() => document.fonts.ready);
  await page.screencast.showActions({
    cursor: 'pointer',
    duration: 450,
    style: {
      point: 'background: #488aff55; width: 18px; height: 18px; border-radius: 50%',
      title: plan.showActionLabels ? undefined : 'display: none',
    },
  });
  if (getAssets) {
    await beginUiRecording(page);
    await beginElementCapture(page);
  }
  await page.screenshot({ path: path.join(frames, '0.jpg'), quality: 90 });
  const times = [0];
  const start = performance.timeOrigin + performance.now();
  const mediaTime = timestamp => (timestamp - start) / 1000;
  const elapsed = () => mediaTime(performance.timeOrigin + performance.now());
  await page.screencast.start({ size: plan.viewport, fps, quality: 90, onFrame: ({ data, timestamp }) => {
    const time = Math.max(0, Number.isFinite(timestamp) ? mediaTime(timestamp) : elapsed());
    if (time <= times.at(-1)) return;
    fs.writeFileSync(path.join(frames, times.length + '.jpg'), data);
    times.push(time);
  } });
  const timeline = [];
  for (const [index, beat] of plan.clips.entries()) {
    currentBeat = beatCaption(beat);
    const began = elapsed();
    latestClick = undefined;
    let actionAt;
    const bounds = await playBeat(page, beat, 32, { measureTarget: true, onAction: () => { actionAt = elapsed(); } });
    const click = beat.action === 'click' && latestClick;
    if (click) actionAt = Math.max(began, mediaTime(click.timestamp));
    const target = visibleBounds(bounds, plan.viewport);
    await wait(beat.hold ?? 500);
    const elements = getAssets ? await readUiElements(page, { origin: start, clipStart: began }) : [];
    timeline.push({ id: beatId(beat, index), caption: currentBeat, action: beat.action, start: began, end: elapsed(),
      actionAt, target, point: click ? click.point : undefined, ...(elements.length ? { elements } : {}) });
  }
  // A click can finish before Chromium swaps its resulting frame. Reserve time
  // for the final visible state, even when the last beat has no hold.
  const stillAt = elapsed();
  const finalStill = await page.screenshot({ type: 'jpeg', quality: 90 });
  await page.screencast.stop();
  const uiReplaySha256 = getAssets && await page.evaluate(() => typeof window.stopStudioUiRecording === 'function')
    ? await saveUiRecording(page, out, start, getAssets) : undefined;
  if (errors.length) throw new Error([...new Set(errors)].join('\n'));
  await page.screenshot({ path: path.join(out, 'result.png') });
  const trailingFrame = times.findIndex(time => time >= stillAt);
  if (trailingFrame !== -1) times.length = trailingFrame;
  fs.writeFileSync(path.join(frames, times.length + '.jpg'), finalStill);
  times.push(stillAt);
  const duration = Math.ceil((stillAt + 2 / fps) * fps) / fps;
  timeline.at(-1).end = duration;
  const lines = times.flatMap((time, i) => ["file '" + i + ".jpg'", 'duration ' + ((times[i + 1] ?? duration) - (i ? time : 0))]);
  lines.push("file '" + (times.length - 1) + ".jpg'");
  fs.writeFileSync(path.join(frames, 'frames.txt'), lines.join('\n') + '\n');
  const cue = secs => new Date(Math.round(secs * 1000)).toISOString().slice(11,23);
  fs.writeFileSync(path.join(out, 'captions.vtt'), 'WEBVTT\n\n' + timeline.map(t =>
    cue(t.start) + ' --> ' + cue(t.end) + '\n' + vttText(t.caption)).join('\n\n') + '\n');
  const video = path.join(out, 'demo.mp4');
  execFileSync('ffmpeg', [
    '-loglevel', 'error', '-f', 'concat', '-safe', '1', '-i', 'frames.txt', '-i', path.join(out, 'captions.vtt'),
    '-map', '0:v:0', '-map', '1:s:0', '-c:s', 'mov_text', '-metadata:s:s:0', 'language=eng',
    '-vf', 'fps=' + fps + ',scale=in_range=full:out_range=tv,format=yuv420p',
    '-c:v', 'libx264', '-color_range', 'tv', '-t', String(duration), '-movflags', '+faststart', video,
  ], { cwd: frames });
  const metadata = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries',
    'stream=codec_name,codec_type,width,height,duration,pix_fmt,color_range,avg_frame_rate:format=duration', '-of', 'json', video]));
  const videoStream = metadata.streams.find(stream => stream.codec_type === 'video');
  const videoDuration = Number(videoStream?.duration);
  if (videoStream?.width !== plan.viewport.width || videoStream?.height !== plan.viewport.height ||
      !Number.isFinite(videoDuration) || Math.abs(videoDuration - duration) > 2 / fps)
    throw new Error('Encoded dimensions or timing differ from the take.');
  if (videoStream.pix_fmt !== 'yuv420p' || videoStream.color_range !== 'tv')
    throw new Error('The encoded take must use limited-range yuv420p.');
  execFileSync('ffmpeg', ['-v','error','-i',video,'-f','null','-']);
  fs.writeFileSync(path.join(out, 'manifest.json'), JSON.stringify({ target: live ? 'app' : stage ? 'static' : 'studio', uiReplaySha256,
    browser: browser.version(), title: plan.title, width: plan.viewport.width, height: plan.viewport.height,
    duration: videoDuration, metadata, timeline }, null, 2));
  console.log(video);
} catch (error) {
  if (page) await page.screenshot({ path: path.join(out, 'failure.png') }).catch(() => {});
  throw new Error('Demo failed at ' + (currentBeat || 'startup') + ': ' + error.message, { cause: error });
} finally {
  try { await browser?.close(); }
  finally {
    if (server && server.exitCode === null && server.signalCode === null) {
      const stopped = once(server, 'close');
      server.kill();
      await stopped;
    }
    fs.rmSync(frames, { recursive: true, force: true });
  }
}
