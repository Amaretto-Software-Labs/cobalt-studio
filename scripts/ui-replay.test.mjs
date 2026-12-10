// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { chromium } from '@playwright/test';
import { createCuts, filmProjection, outputSize, shotAt } from '../studio/composition.mjs';
import { defaultProjectionSurface } from '../studio/projection-surfaces.mjs';
import { projectionInputs, projectionPoint } from '../studio/projection-renderer.mjs';
import { beginElementCapture, beginUiRecording, openUiReplay, readUiElements, saveUiRecording } from './ui-replay.mjs';
import { exportCut, openFramePage } from './export-cut.mjs';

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
  const cut = createCuts(capture).main;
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
  const cut = createCuts(capture).main;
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

test('named UI elements reveal their native background and seek reproducibly in replay and MP4', async t => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'studio-element-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
  await page.setContent(`<style>
    body { margin: 0; background: rgb(0 90 200); }
    main { position: absolute; top: 100px; left: 140px; width: 260px; height: 130px; background: rgb(0 180 0); }
    button { position: absolute; top: 10px; left: 20px; width: 100px; height: 40px; border: 0; background: rgb(230 0 0); color: white; }
  </style><main><button data-studio-element="action" data-studio-label="Run action">Run</button></main>`);
  await beginUiRecording(page);
  await beginElementCapture(page);
  const start = await page.evaluate(() => Date.now());
  await page.waitForTimeout(150);
  const elements = await readUiElements(page, { origin: start, clipStart: 0 });
  assert.equal(elements.length, 1);
  const { firstFrame, lastFrame, ...geometry } = elements[0];
  assert.deepEqual(geometry, { id: 'action', label: 'Run action', x: 160 / 640, y: 110 / 360, width: 100 / 640, height: 40 / 360 });
  assert.ok(lastFrame >= 3 && lastFrame > firstFrame);
  const sha = await saveUiRecording(page, dir, start, async () => ({}));
  const capture = { width: 640, height: 360, duration: 0.5, uiReplaySha256: sha,
    timeline: [{ id: 'one', caption: '', start: 0, end: 0.5, elements }] };
  const cut = createCuts(capture).main;
  cut.shots[0].elementAnimations = [{ id: 'enter', target: 'action', preset: 'slide-up', startFrame: 0, durationFrames: 8 }];
  const videoPath = path.join(dir, 'demo.mp4');
  const render = await openUiReplay(browser, videoPath, capture, cut);
  const first = await render(0);
  const settled = await render(8 / 24);
  const moving = await render(4 / 24);
  assert.equal((await render(0)).data, first.data);
  assert.equal((await render(4 / 24)).data, moving.data);
  assert.notEqual(moving.data, first.data);
  assert.notEqual(moving.data, settled.data);

  const outputPath = path.join(dir, 'named-element.mp4');
  await exportCut({ capture, cut, videoPath, outputPath });
  const projection = filmProjection(capture, shotAt(capture, cut, 0), cut);
  const point = projection.sourceToFilm(170 / 640, 113 / 360);
  const filmX = Math.round(point.x / 2) * 2;
  const filmY = Math.round(point.y / 2) * 2;
  const pixels = (source, x, y, input) => execFileSync('ffmpeg', ['-v', 'error', '-i', source, '-vf', `crop=2:2:${x}:${y},scale=1:1`,
    '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-'], { input });
  const previewFirst = pixels('pipe:0', 340, 226, Buffer.from(first.data, 'base64'));
  const previewSettled = pixels('pipe:0', 340, 226, Buffer.from(settled.data, 'base64'));
  const faded = pixels('pipe:0', 340, 294, Buffer.from(first.data, 'base64'));
  const halfVisible = pixels('pipe:0', 340, 294, Buffer.from(moving.data, 'base64'));
  const encoded = pixels(outputPath, filmX, filmY);
  assert.ok(previewFirst[1] > 170 && previewFirst[0] < 15, 'the element reveals the native green underneath');
  assert.ok(previewSettled[0] > 220 && previewSettled[1] < 15, 'the native button returns to its own geometry');
  assert.ok(faded[1] > 170 && faded[0] < 15, 'the translated button starts transparent');
  assert.ok(halfVisible[0] > 100 && halfVisible[0] < 130 && halfVisible[1] > 70 && halfVisible[1] < 110,
    'half of the native button opacity composites at the midpoint');
  assert.ok(encoded[1] > 165 && encoded[0] < 20, 'the first encoded frame agrees with the replay source');
  assert.ok(encoded[8 * 3] > 210 && encoded[8 * 3 + 1] < 20, 'the settled encoded frame agrees with the replay source');
});

test('angled replay lifts distinct transparent element planes and exports the same geometry', async t => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'studio-element-depth-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 640, height: 360 }, colorScheme: 'dark' });
  await page.setContent(`<style>
    html { color-scheme: dark; }
    body { margin: 0; background: rgb(0 168 0); }
    div { position: absolute; width: 42px; height: 32px; border-radius: 6px; }
    #red { left: 260px; top: 150px; background: rgb(235 0 0); }
    #blue { left: 430px; top: 184px; background: linear-gradient(to right, transparent 35%, rgb(0 0 235 / 50%) 35%); }
    #hidden { left: 242px; top: 150px; width: 15px; background: rgb(235 0 235); visibility: hidden; }
  </style><div id="red" data-studio-element="red" style="visibility:visible!important"></div>
    <div id="hidden" data-studio-element="red"></div><div id="blue" data-studio-element="blue"></div>`);
  await beginUiRecording(page);
  await beginElementCapture(page);
  const start = await page.evaluate(() => Date.now());
  const elements = await readUiElements(page, { origin: start, clipStart: 0 });
  const sha = await saveUiRecording(page, dir, start, async () => ({}));
  const capture = { width: 640, height: 360, duration: 7 / 24, uiReplaySha256: sha,
    timeline: [{ id: 'one', caption: '', start: 0, end: 7 / 24, elements }] };
  const cut = createCuts(capture).main;
  const shot = cut.shots[0];
  Object.assign(shot, { tiltX: 16, tiltY: 41, elementAnimations: [
    { id: 'explode', targets: ['blue', 'red'], preset: 'explode', depth: 1, startFrame: 0, durationFrames: 6, liftFrames: 2, returnFrames: 2 },
    { id: 'lift', targets: ['red'], preset: 'lift', depth: 1, startFrame: 2, durationFrames: 2, liftFrames: 0, returnFrames: 0 },
  ] });
  const videoPath = path.join(dir, 'demo.mp4');
  const render = await openUiReplay(browser, videoPath, capture, cut);
  const flat = await render(0);
  assert.equal(flat.depthLayers, undefined);
  const split = await render(1 / 24);
  assert.deepEqual(split.depthLayers.map(layer => [layer.target, layer.depth]), [['blue', 1 / 12], ['red', 1 / 6]]);
  const raised = await render(2 / 24);
  assert.deepEqual(raised.depthLayers.map(layer => [layer.target, layer.depth]), [['blue', 1 / 6], ['red', 1]]);
  assert.equal((await render(6 / 24)).data, flat.data);
  assert.deepEqual(await render(2 / 24), raised);

  function pixel(bytes, x, y, input = 'pipe:0', frame = 0) {
    return execFileSync('ffmpeg', ['-v', 'error', '-i', input, '-vf',
      `select=eq(n\\,${frame}),format=rgba,crop=1:1:${Math.round(x)}:${Math.round(y)}`,
      '-frames:v', '1', '-pix_fmt', 'rgba', '-f', 'rawvideo', '-'], { input: bytes });
  }
  const red = raised.depthLayers.find(layer => layer.target === 'red');
  const redBytes = Buffer.from(red.data, 'base64');
  const imageBase = Buffer.from(raised.data, 'base64');
  assert.deepEqual([...pixel(redBytes, 3, 3)], [0, 0, 0, 0], 'layer padding carries no rectangle of page background');
  assert.deepEqual([...pixel(redBytes, (249 - red.bounds.x) * 3, (166 - red.bounds.y) * 3)], [0, 0, 0, 0],
    'a hidden duplicate marker is excluded from the visible element layer');
  assert.deepEqual([...pixel(redBytes, (281 - red.bounds.x) * 3, (166 - red.bounds.y) * 3)], [235, 0, 0, 255]);
  assert.deepEqual([...pixel(imageBase, 281 * 3, 166 * 3)], [0, 168, 0, 255], 'the plane under the lifted card is repainted');

  const outputPath = path.join(dir, 'angled-depth.mp4');
  await exportCut({ capture, cut, videoPath, outputPath });
  const mapping = filmProjection(capture, shotAt(capture, cut, 2 / 24), cut);
  const at = (location, frame) => pixel(undefined, location.x, location.y, outputPath, frame);
  const redRaised = at(mapping.sourceToFilm(281 / 640, 166 / 360, 1), 2);
  const redGround = at(mapping.sourceToFilm(281 / 640, 166 / 360), 2);
  const blueRaised = at(mapping.sourceToFilm(451 / 640, 200 / 360, 1 / 6), 2);
  // Sample the shadowed green backing through the clear strip next to the translucent blue.
  const blueBacking = at(mapping.sourceToFilm(441 / 640, 200 / 360, 1 / 6), 2);
  const redReturned = at(mapping.sourceToFilm(281 / 640, 166 / 360), 6);
  assert.ok(redRaised[0] > 200 && redRaised[1] < 30, 'raised card is independently projected');
  assert.ok(redGround[0] < 30 && redGround[1] > 130, 'ground position has no duplicate or hole');
  assert.ok(blueBacking[1] > 100 && blueBacking[2] < 12, `clear strip shows the green backing: ${[...blueBacking]}`);
  assert.ok(blueRaised[0] < 15 && Math.abs(blueRaised[1] - blueBacking[1] / 2) < 12 && Math.abs(blueRaised[2] - 117) < 12,
    `50% blue composites over the shadowed backing: pixel ${[...blueRaised]}, backing ${[...blueBacking]}`);
  assert.ok(redReturned[0] > 200 && redReturned[1] < 30, 'the elevated element returns to its recorded location');

  const shadowPoint = mapping.sourceToFilm((281 + 36) / 640, (166 + 50.4) / 360);
  const shadowFringe = mapping.sourceToFilm((281 + 36) / 640, (166 + 73) / 360);
  const shadow = at(shadowPoint, 2)[1];
  const fringe = at(shadowFringe, 2)[1];
  const settled = at(shadowPoint, 6)[1];
  assert.ok(shadow < settled - 35 && fringe > shadow + 10 && fringe < settled - 5, 'the cast shadow falls onto the plane with a soft edge');
  assert.ok(Math.abs(settled - at(shadowPoint, 0)[1]) < 4, 'standing and fully returned frames cast no shadow');

  const filmPage = await openFramePage(browser, outputSize(cut));
  const film = await filmPage.evaluate(async ({ capture, cut, raised, flat }) => {
    const { renderFrame, FPS } = await import('./composition.mjs');
    const canvas = document.querySelector('canvas');
    const ctx = canvas.getContext('2d');
    async function image(data) {
      const element = new Image();
      element.src = 'data:image/png;base64,' + data;
      await element.decode();
      return element;
    }
    return Promise.all([[raised, 2], [flat, 6]].map(async ([frame, index]) => {
      const base = await image(frame.data);
      const layers = await Promise.all((frame.depthLayers ?? []).map(async ({ data, ...layer }) => ({ ...layer, image: await image(data) })));
      renderFrame(ctx, base, capture, cut, index / FPS, frame.bounds, undefined, undefined, layers);
      return canvas.toDataURL('image/png').split(',')[1];
    }));
  }, { capture, cut, raised, flat });
  for (const [index, encoded] of [shadow, settled].entries()) {
    const live = pixel(Buffer.from(film[index], 'base64'), shadowPoint.x, shadowPoint.y)[1];
    assert.ok(Math.abs(live - encoded) < 8, `Film and MP4 agree on shadow frame ${index}`);
  }

  const projectionCut = createCuts(capture).main;
  projectionCut.projectionLight = { x: 0.1, y: 0.1, z: 1, intensity: 0 };
  projectionCut.projectionSurfaces = [
    { ...defaultProjectionSurface('parent', 0, 7), x: 0.42, width: 0.5, height: 0.5, desktopFrame: true, replaceOriginal: true },
    { ...defaultProjectionSurface('breakout', 2, 4), source: { type: 'element', target: 'red' },
      breakout: true, parentSurfaceId: 'parent', x: 0.82, z: 0.35, width: 0.3, height: 0.3 },
  ];
  const mirrored = await render(1 / 24, capture, projectionCut);
  const breakout = await render(2 / 24, capture, projectionCut);
  function platePixel({ data, bounds }) {
    const png = Buffer.from(data, 'base64');
    const scale = png.readUInt32BE(16) / bounds.width;
    return [...pixel(png, 281 * scale, 166 * scale)];
  }
  assert.deepEqual(platePixel(mirrored.projectionPlate), [235, 0, 0, 255]);
  assert.deepEqual(platePixel(breakout.projectionPlate), [235, 0, 0, 255]);
  assert.deepEqual(platePixel(breakout.projectionPlates[0]), [0, 168, 0, 255]);
  assert.equal(breakout.projectionLayers[0].target, 'red');
  assert.deepEqual(await render(2 / 24, capture, projectionCut), breakout);

  const projectionOutput = path.join(dir, 'breakout.mp4');
  await exportCut({ capture, cut: projectionCut, videoPath, outputPath: projectionOutput });
  const projectionSize = outputSize(projectionCut);
  const [parent, layer] = projectionInputs(projectionCut, 2 / 24, { capture, size: projectionSize,
    source: breakout.projectionPlate.bounds, bounds: breakout.projectionPlate.bounds,
    projectionLayers: breakout.projectionLayers.map(item => ({ ...item, image: item.bounds })) });
  const childPoint = projectionPoint(layer.surface, 0.5, 0.5, projectionSize);
  const parentPoint = projectionPoint(parent.surface, 281 / 640, 166 / 360, projectionSize);
  const exportedChild = pixel(undefined, childPoint.x, childPoint.y, projectionOutput, 2);
  const exportedParent = pixel(undefined, parentPoint.x, parentPoint.y, projectionOutput, 2);
  assert.ok(exportedChild[0] > 200 && exportedChild[1] < 30, 'MP4 shows the isolated child at its attached 3D position');
  assert.ok(exportedParent[1] > 145 && exportedParent[0] < 20, 'MP4 repaints the parent plate beneath the breakout');
});

test('UI transition and focus pixels agree when a recorded frame is sought directly or stepped through', async t => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'studio-replay-parity-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
  await page.setContent(`<style>
    body { margin: 0; background: black; }
    button { position: absolute; inset: 100px auto auto 100px; width: 200px; height: 100px;
      border: 0; background: red; transition: background-color 60s linear; }
    button.changed { background: blue; }
    button:focus { outline: 8px solid lime; }
  </style><button></button>`);
  await beginUiRecording(page);
  const start = await page.evaluate(() => Date.now());
  await page.waitForTimeout(70);
  const changedAt = await page.locator('button').evaluate(element => {
    element.focus();
    element.classList.add('changed');
    return Date.now();
  });
  await page.waitForTimeout(80);
  const blurredAt = await page.locator('button').evaluate(element => { element.blur(); return Date.now(); });
  const sha = await saveUiRecording(page, dir, start, async () => ({}));
  const duration = (blurredAt - start) / 1000 + 0.1;
  const capture = { width: 640, height: 360, duration, uiReplaySha256: sha,
    timeline: [{ id: 'one', caption: '', start: 0 }] };
  const cut = createCuts(capture).main;
  const media = path.join(dir, 'demo.mp4');
  const direct = await openUiReplay(browser, media, capture, cut);
  const stepped = await openUiReplay(browser, media, capture, cut);
  const changed = (changedAt - start) / 1000 + 0.025;
  const blurred = (blurredAt - start) / 1000 + 0.025;
  const before = await stepped(0);
  await stepped(Math.max(0, changed - 0.05));
  const after = await stepped(changed);
  assert.equal(after.data, (await direct(changed)).data);
  assert.equal((await stepped(blurred)).data, (await direct(blurred)).data);
  assert.equal((await stepped(changed)).data, after.data);

  function sample(frame, x, y) {
    return [...execFileSync('ffmpeg', ['-v', 'error', '-i', 'pipe:0', '-vf',
      `format=rgb24,crop=1:1:${x * 2}:${y * 2}`, '-frames:v', '1', '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-'],
    { input: Buffer.from(frame.data, 'base64') })];
  }
  assert.deepEqual(sample(before, 200, 125), [255, 0, 0]);
  assert.deepEqual(sample(after, 200, 125), [0, 0, 255]);
  assert.deepEqual(sample(after, 95, 125), [0, 255, 0]);
  assert.deepEqual(sample(await direct(blurred), 95, 125), [0, 0, 0]);
});
