// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict';
import test from 'node:test';
import { chromium } from '@playwright/test';
import { openFramePage } from './export-cut.mjs';
import { cameraFrame, filmProjection, outputSize } from '../studio/composition.mjs';
import { cameraGeometry } from '../studio/stage-renderer.mjs';

const formats = {
  '9:21': [720, 1680],
  '21:9': [1680, 720],
  '16:10': [1152, 720],
  '3:2': [1080, 720],
  '4:3': [960, 720],
  '5:4': [900, 720],
  '3:4': [720, 960],
  '2:3': [720, 1080],
  '10:16': [720, 1152],
  '16:9': [1280, 720],
  '9:16': [720, 1280],
  '1:1': [720, 720],
  '4:5': [720, 900],
};

test('publish resolution sets the short side and Stage shows the same crop as Film', () => {
  const capture = { width: 1440, height: 900, trimTop: 90 };
  const shot = { zoom: 1.3, focusX: .67, focusY: .58, tiltX: 16, tiltY: -28 };
  for (const [aspectRatio, [width, height]] of Object.entries(formats)) {
    const cut = { aspectRatio };
    assert.deepEqual(outputSize(cut), { width, height });
    assert.deepEqual(outputSize({ ...cut, outputHeight: 1080 }), { width: width * 1.5, height: height * 1.5 });
    const frame = cameraFrame(capture, shot, cut);
    assert.ok(Math.abs(frame.width / frame.height - width / height) < 1e-10);
    const stage = cameraGeometry(capture, cut, shot);
    const [topLeft, topRight, , bottomLeft] = stage.frame;
    const stageWidth = topRight[0] - topLeft[0];
    const stageHeight = topLeft[1] - bottomLeft[1];
    assert.ok(Math.abs(stageWidth / stageHeight - width / height) < 1e-10);
    assert.ok(Math.abs(stageWidth / stage.plane.width - frame.width / capture.width) < 1e-10);
    const film = filmProjection(capture, shot, cut);
    const projected = film.sourceToFilm(.65, .6);
    const restored = film.filmToSource(projected.x, projected.y);
    assert.ok(Math.abs(restored.x - .65) < 1e-10 && Math.abs(restored.y - .6) < 1e-10);
  }
  assert.deepEqual(outputSize({}), { width: 1280, height: 720 });
  assert.throws(() => outputSize({ aspectRatio: '0:2' }), /supported aspect ratio/);
});

test('native portrait and square renders preserve source and insert proportions, titles and captions', async t => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
  t.after(() => browser.close());
  const page = await openFramePage(browser, { width: 720, height: 1280 });
  const results = await page.evaluate(async () => {
    const { createCuts, outputSize, renderFrame } = await import('./composition.mjs');
    const capture = { width: 160, height: 90, duration: 1,
      timeline: [{ id: 'clip', caption: 'An example caption', start: 0, end: 1 }] };
    const source = document.createElement('canvas');
    source.width = capture.width;
    source.height = capture.height;
    const paint = source.getContext('2d');
    paint.fillStyle = '#303030';
    paint.fillRect(0, 0, capture.width, capture.height);
    paint.fillStyle = '#ff0000';
    paint.fillRect(74, 39, 12, 12);
    const output = document.querySelector('canvas');
    const ctx = output.getContext('2d');
    function bounds(matches) {
      const { width, height } = output;
      const { data } = ctx.getImageData(0, 0, width, height);
      let minX = width, minY = height, maxX = -1, maxY = -1;
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
        const at = (y * width + x) * 4;
        if (!matches(data[at], data[at + 1], data[at + 2], y / height)) continue;
        minX = Math.min(minX, x);
        minY = Math.min(minY, y);
        maxX = Math.max(maxX, x);
        maxY = Math.max(maxY, y);
      }
      return { w: maxX - minX + 1, h: maxY - minY + 1, x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
    }
    const red = (r, g, b) => r > 215 && g < 40 && b < 40;
    const white = (r, g, b) => r > 225 && g > 225 && b > 225;
    return ['9:16', '10:16', '16:10', '1:1', '4:5'].map(aspectRatio => {
      const { main: cut } = createCuts(capture);
      cut.aspectRatio = aspectRatio;
      cut.titles = [{ id: 'test-title', text: 'Square pixels', startFrame: 0, durationFrames: 24,
        lane: 0, x: .5, y: .25, align: 'center' }];
      const { width, height } = outputSize(cut);
      output.width = width;
      output.height = height;
      renderFrame(ctx, source, capture, cut, .5);
      const captured = bounds(red);
      const title = bounds((r, g, b, y) => y < .4 && white(r, g, b));
      const caption = bounds((r, g, b, y) => y > .8 && white(r, g, b));

      cut.videoLanes = [[{ id: 'insert', startFrame: 0, video: { inFrame: 0, outFrame: 24 } }]];
      // The import occupies the film layout and letterboxes whenever its source ratio differs.
      renderFrame(ctx, source, capture, cut, .5, undefined, undefined, new Map([['insert', source]]));
      const inserted = bounds(red);
      cut.videoLanes = [];
      cut.shots[0].tiltY = 12;
      renderFrame(ctx, source, capture, cut, .5);
      const tilted = bounds(red);
      return { width, height, captured, title, caption, inserted, tilted };
    });
  });
  for (const item of results) {
    for (const square of [item.captured, item.inserted]) {
      assert.ok(square.w > 40);
      assert.ok(Math.abs(square.w - square.h) <= 2, JSON.stringify(square));
      assert.ok(Math.abs(square.x - item.width / 2) <= 1);
    }
    assert.ok(item.title.w > 180 && Math.abs(item.title.y / item.height - .25) < .02);
    assert.ok(item.caption.w > 110 && item.caption.y / item.height > .9);
    assert.ok(item.tilted.w > 40 && Math.abs(item.tilted.x - item.width / 2) <= 5, JSON.stringify(item.tilted));
  }
});
