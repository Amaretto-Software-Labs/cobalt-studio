// SPDX-License-Identifier: MIT
import { drawRegionEffects, filterBackground, newEffect } from './effects.mjs';
import { defaultTextStyle, drawTextLayer } from './text-layers.mjs';

export const PREVIEW_WIDTH = 208;
export const PREVIEW_HEIGHT = 117;

function backdrop(ctx) {
  const { width, height } = ctx.canvas;
  const gradient = ctx.createLinearGradient(0, height, width, 0);
  gradient.addColorStop(0, '#133b54');
  gradient.addColorStop(.52, '#4b326b');
  gradient.addColorStop(1, '#a46091');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);
}

function sampleWindow(ctx, x, y, width, height) {
  ctx.fillStyle = '#101b2c';
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, 5);
  ctx.fill();
  ctx.fillStyle = '#304260';
  ctx.fillRect(x + 2, y + 3, width - 4, 8);
  ctx.fillStyle = '#ec9ab8';
  for (let i = 0; i < 3; i++) ctx.fillRect(x + 7 + i * 5, y + 6, 2, 2);
  ctx.font = '600 8px monospace';
  const lines = ['export async function', '  const value = await', '  return { value };', '  // Ready to publish', '  response.ok = true'];
  const colors = ['#e7a5ed', '#a8cfed', '#c4e7a1', '#969ed3', '#efbe9c'];
  lines.forEach((line, i) => {
    ctx.fillStyle = colors[i];
    ctx.fillText(line, x + 7, y + 22 + i * 10, width - 14);
  });
}

export function paintEffectPreview(ctx, effect, seconds) {
  const { width, height } = ctx.canvas;
  const progress = (1 - Math.cos(seconds * Math.PI)) / 2;
  const strength = effect.strength * (.25 + .75 * progress);
  const x = 33 + 29 * progress, y = 31 + 14 * progress;
  const preview = { ...effect, strength, rect: { x: x / width, y: y / height, w: 81 / width, h: 22 / height } };

  backdrop(ctx);
  // A second window behind the foreground makes background-only filtering visible.
  sampleWindow(ctx, 93, 12, 104, 80);
  filterBackground(ctx, [preview], width, height);
  sampleWindow(ctx, 16, 25, 118, 79);
  drawRegionEffects(ctx, [preview], (u, v) => ({ x: u * width, y: v * height, depth: 1 }),
    { x: 0, y: 0, w: 1, h: 1 }, width, height);
}

export function paintShaderPreview(ctx, preset, background, seconds, renderer) {
  const { width, height } = ctx.canvas;
  const pulse = (1 - Math.cos(seconds * Math.PI)) / 2;
  backdrop(ctx);
  if (background) {
    if (preset !== 'none') ctx.drawImage(renderer.draw(preset, seconds, width, height, 'background'), 0, 0, width, height);
    sampleWindow(ctx, width * .27 + 8 * pulse - 4, height * .28, width * .46, height * .55);
    return;
  }
  ctx.fillStyle = '#111a2bea';
  ctx.fillRect(0, 0, width, height);
  const logicalWidth = width * 3.2;
  const localFrame = Math.floor(seconds * 24);
  const layer = { id: 'preview', text: 'Aa Studio', x: (width / 2 + 5 * pulse - 2.5) / logicalWidth,
    y: .5, align: 'center', localFrame };
  const style = { ...defaultTextStyle(preset), intensity: 1 };
  drawTextLayer(ctx, layer, style, logicalWidth, height, false, renderer.draw);
}

export function previewEffect(type) {
  return newEffect(type, { x: 0, y: 0, w: 1, h: 1 });
}
