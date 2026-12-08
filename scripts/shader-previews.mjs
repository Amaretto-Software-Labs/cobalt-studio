// SPDX-License-Identifier: MIT
import { writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import { openFramePage } from './export-cut.mjs';

const tile = { width: 192, height: 108 };
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
});
try {
  const page = await openFramePage(browser, tile);
  const image = await page.evaluate(async ({ width, height }) => {
    const { previewColumns, radiantLibrary } = await import('./radiant-library.mjs');
    const { createRadiantRenderer, loadRadiantPreset } = await import('./radiant.mjs');
    const sheet = document.createElement('canvas');
    sheet.width = previewColumns * width;
    sheet.height = Math.ceil(radiantLibrary.length / previewColumns) * height;
    const ctx = sheet.getContext('2d');
    const renderer = createRadiantRenderer();
    for (const [index, { id }] of radiantLibrary.entries()) {
      await loadRadiantPreset(id);
      const canvas = renderer.draw(id, 1, width, height, 'thumbnail');
      ctx.drawImage(canvas, index % previewColumns * width, Math.floor(index / previewColumns) * height, width, height);
      renderer.release();
    }
    return sheet.toDataURL('image/webp', 0.9).split(',')[1];
  }, tile);
  await writeFile(new URL('../studio/radiant-previews.webp', import.meta.url), Buffer.from(image, 'base64'));
} finally {
  await browser.close();
}
