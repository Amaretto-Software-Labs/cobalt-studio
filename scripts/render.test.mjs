// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict';
import { openFramePage } from './export-cut.mjs';
import test from 'node:test';
import { chromium } from '@playwright/test';
import { captureForCut, createCuts, elementClipFrames, filmProjection, FPS, shotAt, sourceTimeAt, validateCut } from '../studio/composition.mjs';

const treatments = { cuts: { tutorial: { title: 'Tutorial' }, showcase: { title: 'Showcase', cameraStyle: 'angled', subtitles: false } } };

const capture = {
  width: 1280, height: 720, duration: 2,
  timeline: [
    { id: 'first', caption: 'First shot', start: 0, end: 1 },
    { id: 'second', caption: 'Second shot', start: 1, end: 2 },
  ],
};

test('storyboard zoom follows the recorded target in both cuts', () => {
  const recorded = structuredClone(capture);
  recorded.timeline[0].target = { x: 800, y: 120, width: 320, height: 120 };
  const cuts = createCuts(recorded, { ...treatments, clips: [{ zoom: 3.5 }, { zoom: 2.8 }] });
  for (const cut of Object.values(cuts)) {
    assert.equal(cut.shots[0].zoom, 3.5);
    assert.equal(cut.shots[0].focusX, 0.75);
    assert.equal(cut.shots[0].focusY, 0.25);
    assert.equal(cut.shots[1].zoom, 2.8);
    validateCut(cut, recorded);
  }
});

test('a title intro delays Picture and captions without shifting recorded source time', () => {
  const { tutorial } = createCuts(capture, treatments);
  tutorial.pictureStartFrame = 12;
  validateCut(tutorial, capture);
  const presentation = captureForCut(capture, tutorial);
  assert.equal(shotAt(presentation, tutorial, 11 / 24), null);
  assert.equal(shotAt(presentation, tutorial, .5).beatId, 'first');
  assert.equal(presentation.timeline[1].start, 1.5);
  assert.equal(sourceTimeAt(presentation.timeline[1], 1.75), 1.25);
  assert.equal(presentation.duration, 2.5);
  for (const invalid of [-1, 2.25, null]) {
    assert.throws(() => validateCut({ ...tutorial, pictureStartFrame: invalid }, capture), /Picture start/);
  }
});

test('cumulative frame-length edits select the incoming shot at its first sampled frame', () => {
  const recorded = {
    ...capture,
    duration: 4,
    uiReplaySha256: 'recorded',
    timeline: ['first', 'second', 'animated', 'last'].map((id, index) =>
      ({ id, caption: id, start: index, end: index + 1 })),
  };
  recorded.timeline[2].elements = [{ id: 'reply' }];
  const { tutorial } = createCuts(recorded, treatments);
  const durations = [1 / FPS, 7 / FPS, 1 / FPS, 1.01];
  for (const [index, shot] of tutorial.shots.entries()) shot.durationSeconds = durations[index];
  const animation = { id: 'appear', target: 'reply', preset: 'fade-in', startFrame: 0, durationFrames: 1 };
  tutorial.shots[2].elementAnimations = [animation];
  validateCut(tutorial, recorded);

  const presentation = captureForCut(recorded, tutorial);
  const { first, count } = elementClipFrames(presentation, 2);
  assert.deepEqual({ first, count }, { first: 8, count: 1 });
  assert.equal(shotAt(presentation, tutorial, (first - 1) / FPS).beatId, 'second');
  assert.deepEqual(shotAt(presentation, tutorial, first / FPS).elementAnimations, [animation]);
  assert.equal(shotAt(presentation, tutorial, (first + count) / FPS).beatId, 'last');
  assert.equal(presentation.duration, 9 / FPS + 1.01);
});

test('reset perspective leaves the opening shot straight on', () => {
  const { showcase } = createCuts(capture, treatments);
  const initial = shotAt(capture, showcase, 0);
  assert.notEqual(initial.tiltY, showcase.shots[0].tiltY);
  Object.assign(showcase.shots[0], { tiltX: 0, tiltY: 0 });
  for (const time of [0, 0.25, 0.95]) {
    const shot = shotAt(capture, showcase, time);
    assert.equal(shot.tiltX, 0);
    assert.equal(shot.tiltY, 0);
    assert.equal(shot.zoom, showcase.shots[0].zoom);
  }
  showcase.shots[0].tiltY = 20;
  const yawOnly = shotAt(capture, showcase, 0);
  assert.equal(yawOnly.tiltX, 0);
  assert.ok(yawOnly.tiltY > 20);
});

test('camera moves use the incoming beat duration, including cuts and the Showcase opening', () => {
  const { tutorial, showcase } = createCuts(capture, treatments);
  const [first, second] = tutorial.shots;
  first.zoom = 1;
  second.zoom = 3;
  second.transitionSeconds = 1;
  assert.equal(shotAt(capture, tutorial, 1).zoom, 1);
  assert.equal(shotAt(capture, tutorial, 1.5).zoom, 2);
  second.transitionSeconds = 0.25;
  assert.equal(shotAt(capture, tutorial, 1.25).zoom, 3);
  assert.equal(shotAt(capture, tutorial, 1.95).zoom, 3);
  second.transitionSeconds = 0;
  assert.equal(shotAt(capture, tutorial, 1).zoom, 3);
  for (const invalid of [-1, 1.01, NaN, null, '1']) {
    second.transitionSeconds = invalid;
    assert.throws(() => validateCut(tutorial, capture), /Transition duration/);
  }
  showcase.shots[0].transitionSeconds = 0.25;
  assert.equal(shotAt(capture, showcase, 0.25).tiltY, showcase.shots[0].tiltY);
  showcase.shots[0].transitionSeconds = 0;
  assert.equal(shotAt(capture, showcase, 0).zoom, showcase.shots[0].zoom);
});

test('cursor ticks respect the new shot setting as soon as the beat starts', () => {
  const { showcase } = createCuts(capture, treatments);
  showcase.shots[0].tickStrength = 0.8;
  showcase.shots[1].tickStrength = 0;
  assert.equal(shotAt(capture, showcase, 0.99).tickStrength, 0.8);
  assert.equal(shotAt(capture, showcase, 1).tickStrength, 0);
  showcase.shots[1].tickStrength = 0.7;
  assert.equal(shotAt(capture, showcase, 1).tickStrength, 0.7);
});

test('rendering honors large top trims and click points without target bounds', async t => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  t.after(() => browser.close());
  const page = await openFramePage(browser, { width: 1280, height: 720 });

  const { trimmedPixel, normalPixel, clickPixel } = await page.evaluate(async treatments => {
    const { renderFrame, createCuts } = await import('./composition.mjs');
    const context = document.querySelector('canvas').getContext('2d');
    const source = document.createElement('canvas');
    const paint = source.getContext('2d');
    source.width = source.height = 80;
    paint.fillStyle = '#e31b2c';
    paint.fillRect(0, 0, 80, 41);
    paint.fillStyle = '#20b052';
    paint.fillRect(0, 41, 80, 39);

    const trimmed = { width: 80, height: 80, trimTop: 48, timeline: [{ id: 'one', caption: '', start: 0, end: 1 }] };
    const scenic = createCuts(trimmed, treatments).showcase;
    Object.assign(scenic.shots[0], { zoom: 1, focusY: 0, tiltX: 0, tiltY: 0 });
    renderFrame(context, source, trimmed, scenic, 0);
    const trimmedPixel = Array.from(context.getImageData(640, 168, 1, 1).data);

    paint.fillRect(0, 0, 80, 80);
    const recorded = { width: 80, height: 80, timeline: [
      { id: 'one', caption: '', action: 'click', actionAt: 0.25, point: { x: 40, y: 40 }, start: 0, end: 1 },
    ] };
    const { tutorial } = createCuts(recorded, treatments);
    tutorial.shots[0].tickStrength = 1;
    renderFrame(context, source, recorded, tutorial, 0);
    const normalPixel = Array.from(context.getImageData(646, 331, 1, 1).data);
    renderFrame(context, source, recorded, tutorial, 0.25);
    const clickPixel = Array.from(context.getImageData(646, 331, 1, 1).data);
    return { trimmedPixel, normalPixel, clickPixel };
  }, treatments);

  assert.deepEqual(trimmedPixel, [32, 176, 82, 255]);
  assert.deepEqual(normalPixel, [32, 176, 82, 255]);
  assert.ok(clickPixel[2] > 170, 'a precise click point draws a visible blue tick');
});

test('Film samples the panned Stage frame, including newly revealed footage at its edge', async t => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
  t.after(() => browser.close());
  const page = await openFramePage(browser, { width: 1280, height: 720 });

  const samples = await page.evaluate(async treatments => {
    const { cameraFrame, createCuts, renderFrame } = await import('./composition.mjs');
    const capture = { width: 160, height: 90, timeline: [{ id: 'one', caption: '', start: 0, end: 1 }] };
    const source = document.createElement('canvas');
    source.width = 160; source.height = 90;
    const paint = source.getContext('2d');
    paint.fillStyle = '#ee0000'; paint.fillRect(0, 0, 160, 90);
    paint.fillStyle = '#00ee00'; paint.fillRect(120, 0, 40, 90);
    const output = document.createElement('canvas');
    output.width = 1280; output.height = 720;
    const ctx = output.getContext('2d', { willReadFrequently: true });
    const cut = createCuts(capture, treatments).tutorial;
    const shot = cut.shots[0];
    Object.assign(shot, { zoom: 2, focusX: .5, focusY: .5, panX: .25 });
    const frame = cameraFrame(capture, shot, cut);
    const green = x => ctx.getImageData(x, 331, 1, 1).data[1] > 200;
    renderFrame(ctx, source, capture, cut, 0);
    const flat = green(940);
    shot.tiltY = 15;
    renderFrame(ctx, source, capture, cut, 0);
    const tilted = green(940);
    shot.panX = .5;
    shot.tiltY = 0;
    renderFrame(ctx, source, capture, cut, 0);
    return { frame, flat, tilted, inside: green(350), outside: green(940) };
  }, treatments);
  assert.deepEqual(samples, { frame: {x: 80, y: 22.5, width: 80, height: 45},
    flat: true, tilted: true, inside: true, outside: false });
});

test('Film handles map back to the source during a perspective camera move', () => {
  const { showcase } = createCuts(capture, treatments);
  Object.assign(showcase.shots[1], { zoom: 4, tiltX: -22, tiltY: 32, focusX: .7, panY: .06, transitionSeconds: .8 });
  for (const time of [1, 1.4, 1.85]) {
    const mapping = filmProjection(capture, shotAt(capture, showcase, time), showcase);
    for (const [x, y] of [[.5, .5], [.66, .52], [.72, .57]]) {
      const film = mapping.sourceToFilm(x, y);
      const source = mapping.filmToSource(film.x, film.y);
      assert.ok(Math.abs(source.x - x) < 1e-8 && Math.abs(source.y - y) < 1e-8);
    }
  }
});

test('blur, tint, vignette and callouts composite only on their own layers', async t => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  t.after(() => browser.close());
  const page = await openFramePage(browser, { width: 1280, height: 720 });
  const samples = await page.evaluate(async treatments => {
    const { createCuts, renderFrame } = await import('./composition.mjs');
    const { newEffect } = await import('./effects.mjs');
    const ctx = document.querySelector('canvas').getContext('2d', { willReadFrequently: true });
    const source = document.createElement('canvas');
    source.width = 1280; source.height = 720;
    const paint = source.getContext('2d');
    paint.fillStyle = '#fff';
    paint.fillRect(0, 0, 640, 720);
    paint.fillStyle = '#000';
    paint.fillRect(640, 0, 640, 720);
    const capture = { width:1280, height:720, timeline:[{id:'one', start:0, end:1, caption:''}] };
    const cut = createCuts(capture, treatments).tutorial;
    const shot = cut.shots[0];
    const rect = { x: .3, y:.3, w:.4, h:.4 };
    const rgb = (x, y) => [...ctx.getImageData(x, y, 1, 1).data].slice(0, 3);
    const draw = type => {
      shot.effects = type ? [{ ...newEffect(type, rect), strength: 1 }] : [];
      renderFrame(ctx, source, capture, cut, .5, undefined, source);
    };
    draw(null);
    const sharp = rgb(636, 331);
    draw('blur');
    const soft = rgb(636, 331), beyondRegion = rgb(636, 150);
    draw('backgroundBlur');
    const softBackdrop = rgb(636, 700), sharpRecording = rgb(636, 331);
    draw('vignette');
    const vignetteCorner = rgb(2, 2), vignetteRecording = rgb(636, 331);
    draw('callout');
    const label = rgb(410, 195);
    return { sharp, soft, beyondRegion, softBackdrop, sharpRecording, vignetteCorner, vignetteRecording, label };
  }, treatments);
  assert.equal(samples.sharp[0], 255);
  assert.ok(samples.soft[0] > 80 && samples.soft[0] < 210);
  assert.deepEqual(samples.beyondRegion, samples.sharp);
  assert.ok(samples.softBackdrop[0] > 80 && samples.softBackdrop[0] < 210);
  assert.deepEqual(samples.sharpRecording, samples.sharp);
  assert.ok(samples.vignetteCorner[0] < 15);
  assert.deepEqual(samples.vignetteRecording, samples.sharp);
  assert.deepEqual(samples.label, [186, 250, 120]);
});
