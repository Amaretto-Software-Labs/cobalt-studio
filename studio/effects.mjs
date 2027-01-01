// SPDX-License-Identifier: MIT
import { setFilmFont } from './text-font.mjs';

export const effectNames = {
  spotlight: 'Spotlight', blur: 'Region blur', callout: 'Callout',
  backgroundBlur: 'Background blur', tint: 'Background tint', vignette: 'Background vignette',
};

export const hasRegion = type => ['spotlight', 'blur', 'callout'].includes(type);
const unit = value => Number.isFinite(value) && value >= 0 && value <= 1;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export function captureRect(bounds, capture) {
  function axis(position, length, size) {
    const start = clamp(position / size, 0, 1 - 1 / size);
    return [start, clamp((position + length) / size, start + 1 / size, 1) - start];
  }
  const [x, w] = axis(bounds.x, bounds.width, capture.width);
  const [y, h] = axis(bounds.y, bounds.height, capture.height);
  return { x, y, w, h };
}

export function newEffect(type, rect) {
  const effect = { id: crypto.randomUUID(), type, from: 0, to: 1, strength: 0.65 };
  if (hasRegion(type)) effect.rect = rect;
  if (type === 'spotlight') effect.softness = 0.2;
  if (type === 'callout') Object.assign(effect, { text: 'Callout', color: '#bafa78', strength: 1 });
  if (type === 'tint') effect.color = '#385986';
  return effect;
}

export function validateEffects(effects) {
  if (effects === undefined) return;
  if (!Array.isArray(effects)) throw new Error('Provide an effect list.');
  const ids = new Set();
  for (const e of effects) {
    if (!e || typeof e.type !== 'string' || !Object.hasOwn(effectNames, e.type) || typeof e.id !== 'string' || !e.id || ids.has(e.id) ||
        !unit(e.from) || !unit(e.to) || e.from >= e.to || !unit(e.strength)) throw new Error('Invalid timed effect.');
    ids.add(e.id);
    if (hasRegion(e.type)) {
      const r = e.rect;
      if (!r || ![r.x, r.y, r.w, r.h].every(unit) || !r.w || !r.h || r.x + r.w > 1.00000001 ||
          r.y + r.h > 1.00000001) throw new Error('Place the effect rectangle inside the recording.');
    }
    if (e.type === 'spotlight' && !unit(e.softness)) throw new Error('Invalid spotlight softness.');
    if (['tint', 'callout'].includes(e.type) && !/^#[a-f0-9]{6}$/i.test(e.color)) throw new Error('Choose a valid effect color.');
    if (e.type === 'callout' && (typeof e.text !== 'string' || e.text.length > 120)) throw new Error('Callouts allow up to 120 characters.');
  }
}

export function rectPoints({ x, y, w, h }, project) {
  return [[x, y], [x + w, y], [x + w, y + h], [x, y + h]].map(([u, v]) => project(u, v));
}

function path(points) {
  const result = new Path2D();
  result.moveTo(points[0].x, points[0].y);
  for (const p of points.slice(1)) result.lineTo(p.x, p.y);
  result.closePath();
  return result;
}

let scratch;
function scratchContext(ctx) {
  scratch ??= document.createElement('canvas');
  if (scratch.width !== ctx.canvas.width || scratch.height !== ctx.canvas.height) {
    scratch.width = ctx.canvas.width;
    scratch.height = ctx.canvas.height;
  }
  const work = scratch.getContext('2d');
  work.resetTransform();
  work.clearRect(0, 0, scratch.width, scratch.height);
  return work;
}

export function drawRegionEffects(ctx, effects, project, visible, width, height) {
  const scale = ctx.canvas.width / width;
  for (const e of effects) {
    if (!hasRegion(e.type) || !e.strength) continue;
    const left = Math.max(visible.x, e.rect.x), top = Math.max(visible.y, e.rect.y);
    const right = Math.min(visible.x + visible.w, e.rect.x + e.rect.w);
    const bottom = Math.min(visible.y + visible.h, e.rect.y + e.rect.h);
    if (left >= right || top >= bottom) {
      if (e.type === 'spotlight') {
        ctx.save();
        ctx.fillStyle = 'black';
        ctx.globalAlpha = e.strength;
        ctx.fillRect(0, 0, width, height);
        ctx.restore();
      }
      continue;
    }
    // Clip geometry before perspective division if a corner is behind the camera.
    let points = rectPoints(e.rect, project);
    if (points.some(p => p.depth <= 0.001)) points = rectPoints({ x: left, y: top, w: right - left, h: bottom - top }, project);
    const outline = path(points);
    ctx.save();
    if (e.type === 'spotlight') {
      const work = scratchContext(ctx);
      work.save();
      work.scale(scale, scale);
      work.fillStyle = 'black';
      work.fillRect(0, 0, width, height);
      work.globalCompositeOperation = 'destination-out';
      work.filter = 'blur(' + (e.softness * 24 * scale) + 'px)';
      work.fill(outline);
      work.restore();
      ctx.globalAlpha = e.strength;
      ctx.drawImage(work.canvas, 0, 0, width, height);
    } else if (e.type === 'blur') {
      const work = scratchContext(ctx);
      work.drawImage(ctx.canvas, 0, 0);
      ctx.clip(outline);
      ctx.filter = 'blur(' + (e.strength * 18 * scale) + 'px)';
      ctx.drawImage(work.canvas, 0, 0, width, height);
    } else {
      ctx.globalAlpha = e.strength;
      ctx.strokeStyle = ctx.fillStyle = e.color;
      ctx.lineWidth = 3;
      ctx.stroke(outline);
      if (e.text.trim()) {
        setFilmFont(ctx, 600, 18);
        const labelWidth = Math.min(width - 16, ctx.measureText(e.text).width + 20);
        const left = clamp(points[0].x, 0, width - labelWidth);
        const top = clamp(points[0].y - 31, 0, height - 31);
        ctx.fillRect(left, top, labelWidth, 30);
        const rgb = [1, 3, 5].map(i => parseInt(e.color.slice(i, i + 2), 16));
        ctx.fillStyle = rgb[0] * .299 + rgb[1] * .587 + rgb[2] * .114 > 145 ? '#101410' : 'white';
        ctx.fillText(e.text, left + 10, top + 21, labelWidth - 20);
      }
    }
    ctx.restore();
  }
}

export function filterBackground(ctx, effects, width, height) {
  for (const e of effects) {
    if (hasRegion(e.type) || !e.strength) continue;
    ctx.save();
    if (e.type === 'backgroundBlur') {
      const work = scratchContext(ctx);
      work.drawImage(ctx.canvas, 0, 0);
      ctx.filter = 'blur(' + (e.strength * 24 * ctx.canvas.width / width) + 'px)';
      ctx.drawImage(work.canvas, 0, 0, width, height);
    } else if (e.type === 'tint') {
      ctx.fillStyle = e.color;
      ctx.globalAlpha = e.strength;
      ctx.fillRect(0, 0, width, height);
    } else {
      const gradient = ctx.createRadialGradient(width / 2, height / 2, height / 5, width / 2, height / 2, Math.hypot(width, height) / 2);
      gradient.addColorStop(0, 'transparent');
      gradient.addColorStop(1, 'black');
      ctx.fillStyle = gradient;
      ctx.globalAlpha = e.strength;
      ctx.fillRect(0, 0, width, height);
    }
    ctx.restore();
  }
}
