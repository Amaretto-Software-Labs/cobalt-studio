// SPDX-License-Identifier: MIT
import { radiantFrame } from './radiant.mjs';
import { WIDTH, HEIGHT, FPS } from './film-settings.mjs';

const backgroundCache = new Map();

function backdrop(ctx, showcase, { width, height }) {
  let background = backgroundCache.get(showcase);
  if (!background || background.width !== ctx.canvas.width || background.height !== ctx.canvas.height) {
    background = document.createElement('canvas');
    background.width = ctx.canvas.width;
    background.height = ctx.canvas.height;
    const paint = background.getContext('2d');
    paint.scale(background.width / width, background.height / height);
    paintBackdrop(paint, showcase, width, height);
    backgroundCache.set(showcase, background);
  }
  ctx.drawImage(background, 0, 0, width, height);
}

function paintBackdrop(ctx, showcase, width, height) {
  const x = value => value * width / WIDTH;
  const y = value => value * height / HEIGHT;
  ctx.fillStyle = '#090d16';
  ctx.fillRect(0, 0, width, height);
  const glow = ctx.createRadialGradient(x(showcase ? 858 : 1020), y(showcase ? 227 : 165), 15, x(690), y(325), 825);
  glow.addColorStop(0, showcase ? '#21455b' : '#182840');
  glow.addColorStop(0.5, showcase ? '#172436' : '#111b2d');
  glow.addColorStop(1, '#090d16');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  if (showcase) {
    const horizon = y(433);
    ctx.beginPath();
    for (let column = -1370; column <= 2650; column += 212) {
      ctx.moveTo(x(640 + (column - 640) * 0.20), horizon);
      ctx.lineTo(x(column), height);
    }
    for (const row of [451, 474, 503, 540, 591, 657, 716]) {
      ctx.moveTo(0, y(row));
      ctx.lineTo(width, y(row));
    }
    const grid = ctx.createLinearGradient(0, horizon, 0, height);
    grid.addColorStop(0, '#85b5d000');
    grid.addColorStop(1, '#85b5d025');
    ctx.strokeStyle = grid;
    ctx.stroke();
  }
}

export function drawBackground(ctx, cut, size, backgroundImage, time) {
  const { width, height } = size;
  const showcase = cut.cameraStyle === 'angled';
  if (cut.backgroundColor) {
    ctx.fillStyle = cut.backgroundColor;
    ctx.fillRect(0, 0, width, height);
  } else {
    backdrop(ctx, showcase, size);
  }
  if (backgroundImage) {
    const scale = Math.max(width / backgroundImage.width, height / backgroundImage.height);
    const w = backgroundImage.width * scale, h = backgroundImage.height * scale;
    ctx.drawImage(backgroundImage, (width - w) / 2, (height - h) / 2, w, h);
  }
  if (cut.backgroundShader?.intensity) {
    const { preset, speed, intensity } = cut.backgroundShader;
    const frame = Math.floor(time * FPS + 1e-7);
    ctx.save();
    ctx.globalAlpha = intensity;
    ctx.drawImage(radiantFrame(preset, frame * speed / FPS, width, height, 'background'), 0, 0, width, height);
    ctx.restore();
  }
}
