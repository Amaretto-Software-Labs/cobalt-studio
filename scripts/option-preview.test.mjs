// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { chromium } from '@playwright/test';
import { openFramePage } from './export-cut.mjs';

test('option previews render every effect and shader with motion and release shader resources', async t => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  t.after(() => browser.close());
  const page = await openFramePage(browser, { width: 208, height: 117 });
  const body = await readFile(new URL('../studio/option-preview.mjs', import.meta.url));
  await page.route('**/option-preview.mjs', route => route.fulfill({ contentType: 'text/javascript', body }));

  const results = await page.evaluate(async () => {
    const { paintEffectPreview, paintShaderPreview, previewEffect } = await import('./option-preview.mjs');
    const { effectNames } = await import('./effects.mjs');
    const { createRadiantRenderer, loadRadiantPreset, radiantLibrary } = await import('./radiant.mjs');
    const canvas = document.querySelector('canvas');
    const ctx = canvas.getContext('2d');
    const renderer = createRadiantRenderer();
    const failures = [];
    function check(name, paint, expectedFrames) {
      try {
        paint(0);
        const first = canvas.toDataURL();
        paint(.75);
        if (canvas.toDataURL() === first) failures.push(name + ' was static');
        if (document.querySelectorAll('iframe').length !== expectedFrames) failures.push(name + ' created the wrong number of shader instances');
      } catch (error) {
        failures.push(name + ': ' + error.message);
      } finally {
        renderer.release();
        if (document.querySelector('iframe')) failures.push(name + ' leaked a shader instance');
      }
    }
    for (const id of Object.keys(effectNames)) {
      const effect = previewEffect(id);
      check(id, time => paintEffectPreview(ctx, effect, time), 0);
    }
    for (const id of ['plain', 'gradient', 'glow']) {
      check(id, time => paintShaderPreview(ctx, id, false, time, renderer), 0);
    }
    const shader = document.createElement('canvas');
    shader.width = canvas.width;
    shader.height = canvas.height;
    const shaderContext = shader.getContext('2d');
    shaderContext.fillStyle = '#00a2ff';
    shaderContext.fillRect(0, 0, shader.width, shader.height);
    paintShaderPreview(ctx, 'sample', true, .75, { draw: () => shader });
    if (canvas.toDataURL() !== shader.toDataURL()) failures.push('The background preview obscured the shader.');
    for (const { id } of radiantLibrary) {
      await loadRadiantPreset(id);
      for (const background of [false, true]) {
        check(id + (background ? ' background' : ' text'),
          time => paintShaderPreview(ctx, id, background, time, renderer), 1);
      }
    }
    return failures;
  });
  assert.deepEqual(results, []);
});
