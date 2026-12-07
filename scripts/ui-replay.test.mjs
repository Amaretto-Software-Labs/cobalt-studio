// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { chromium } from '@playwright/test';
import { createCuts } from '../studio/composition.mjs';
import { beginUiRecording, saveUiRecording } from './ui-replay.mjs';
import { exportCut } from './export-cut.mjs';

test('16× MP4 resolves subpixel UI detail and replays its timed change', async t => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'studio-detail-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await page.setContent('<style>body{background:black}b{position:absolute;left:800px;top:380px;width:90px;height:90px;background:repeating-linear-gradient(90deg,black 0 .25px,white .25px .5px)}</style><b></b>');
  await beginUiRecording(page);
  const start = await page.evaluate(() => Date.now());
  await page.waitForTimeout(120);
  await page.locator('b').evaluate(element => { element.style.background = 'white'; });
  const sha = await saveUiRecording(page, dir, start, async () => ({}));
  const capture = { width: 1280, height: 720, duration: 0.5, uiReplaySha256: sha,
    timeline: [{ id: 'one', caption: '', start: 0, end: 0.5 }] };
  const cut = createCuts(capture).tutorial;
  Object.assign(cut.shots[0], { zoom: 16, focusX: 845 / 1280, focusY: 425 / 720 });
  const outputPath = path.join(dir, 'close-up.mp4');
  await exportCut({ capture, cut, videoPath: path.join(dir, 'demo.mp4'), outputPath });
  cut.outputHeight = 2160;
  Object.assign(cut.shots[0], { tiltX: 4, tiltY: -9 });
  const fourK = path.join(dir, 'tilted-4k.mp4');
  await exportCut({ capture: { ...capture, duration: 1 / 24 }, cut, videoPath: path.join(dir, 'demo.mp4'), outputPath: fourK });
  const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height',
    '-of', 'json', fourK], { encoding: 'utf8' }));
  assert.deepEqual([probe.streams[0].width, probe.streams[0].height], [3840, 2160]);
  const lines = execFileSync('ffmpeg', ['-v', 'error', '-i', outputPath, '-vf', 'format=gray,crop=900:1:190:330',
    '-f', 'rawvideo', '-pix_fmt', 'gray', 'pipe:1']);
  assert.equal(lines.length, 12 * 900);
  let edges = 0;
  for (let x = 1; x < 900; x++) if (Math.abs(lines[x] - lines[x - 1]) > 75) edges++;
  assert.ok(edges > 160, 'the encoded close-up resolves quarter-CSS-pixel stripes');
  assert.ok(lines.subarray(-900).every(pixel => pixel > 235), 'the last encoded frame shows the updated UI');
});

test('reordered replay export samples each beat at its original recording time', async t => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'studio-reorder-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
  await page.setContent('<body style="background:red"></body>');
  await beginUiRecording(page);
  const start = await page.evaluate(() => Date.now());
  await page.waitForTimeout(140);
  const changedAt = await page.evaluate(() => { document.body.style.background = 'blue'; return Date.now(); });
  const sha = await saveUiRecording(page, dir, start, async () => ({}));
  const split = (changedAt - start) / 1000 + 0.04;
  const capture = { width: 640, height: 360, duration: split + 0.25, uiReplaySha256: sha,
    timeline: [{ id: 'red', caption: '', start: 0, end: split }, { id: 'blue', caption: '', start: split, end: split + 0.25 }] };
  const cut = createCuts(capture).tutorial;
  cut.shots.reverse();
  cut.shots[0].durationSeconds = 0.5;
  cut.shots[1].durationSeconds = 0.125;
  const outputPath = path.join(dir, 'reordered.mp4');
  await exportCut({ capture, cut, videoPath: path.join(dir, 'demo.mp4'), outputPath });
  const pixels = execFileSync('ffmpeg', ['-v', 'error', '-i', outputPath, '-vf', 'crop=2:2:640:360,scale=1:1',
    '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-']);
  assert.equal(pixels.length, 15 * 3);
  assert.ok(pixels[2] > 200 && pixels[11 * 3 + 2] > 200, 'the second recorded beat plays first and holds');
  assert.ok(pixels[12 * 3] > 200 && pixels[14 * 3] > 200, 'the first recorded beat plays last');
});
