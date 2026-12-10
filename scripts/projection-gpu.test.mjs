// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict';
import test from 'node:test';
import { chromium } from '@playwright/test';
import { openFramePage } from './export-cut.mjs';

test('intersecting screens occlude per pixel, cast onto receivers, and preserve transparent openings', async (t) => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
  });
  t.after(() => browser.close());
  const size = { width: 360, height: 240 };
  const page = await openFramePage(browser, size);
  const results = await page.evaluate(async (size) => {
    const { drawProjectionSurfaces } = await import('./projection-renderer.mjs');
    const { defaultProjectionSurface } = await import('./projection-surfaces.mjs');
    const canvas = document.querySelector('canvas'),
      ctx = canvas.getContext('2d');
    const entry = (color, id) => {
      const image = document.createElement('canvas');
      image.width = image.height = 100;
      const paint = image.getContext('2d');
      paint.fillStyle = color;
      paint.fillRect(0, 0, 100, 100);
      return {
        surface: { ...defaultProjectionSurface(id), width: 0.76, height: 0.78, castShadow: false },
        image,
        region: { x: 0, y: 0, width: 100, height: 100 },
        alpha: 1,
      };
    };
    const red = entry('red', 'r'),
      blue = entry('blue', 'b');
    red.surface.rotationY = 40;
    blue.surface.rotationY = -40;
    const light = { x: 0.25, y: 0.2, z: 1.6, intensity: 0 };
    const pixel = (x, y) => Array.from(ctx.getImageData(x, y, 1, 1).data).slice(0, 3);
    const paint = (entries, illumination = light) => {
      ctx.fillStyle = 'white';
      ctx.fillRect(0, 0, size.width, size.height);
      drawProjectionSurfaces(ctx, entries, size, illumination);
    };
    paint([red, blue]);
    const overlap = [pixel(125, 120), pixel(235, 120)];
    paint([blue, red]);
    const reversed = [pixel(125, 120), pixel(235, 120)];
    red.image.getContext('2d').clearRect(0, 0, 100, 100);
    paint([blue, red]);
    const clear = pixel(125, 120);
    const wall = entry('white', 'wall'),
      card = entry('white', 'card');
    Object.assign(wall.surface, { width: 1, height: 1 });
    Object.assign(card.surface, { x: 0.43, y: 0.4, z: 0.25, width: 0.24, height: 0.28, castShadow: true });
    light.intensity = 1;
    paint([wall, card], light);
    const withShadow = ctx.getImageData(0, 0, size.width, size.height).data;
    wall.surface.receiveShadow = false;
    paint([wall, card], light);
    const without = ctx.getImageData(0, 0, size.width, size.height).data;
    let shadowPixels = 0;
    for (let i = 0; i < without.length; i += 4) if (without[i] - withShadow[i] > 30) shadowPixels++;
    return { overlap, reversed, clear, shadowPixels };
  }, size);
  assert.deepEqual(results.overlap, [
    [255, 0, 0],
    [0, 0, 255],
  ]);
  assert.deepEqual(results.reversed, results.overlap);
  assert.deepEqual(results.clear, [0, 0, 255]);
  assert.ok(results.shadowPixels > 100, JSON.stringify(results));
});
