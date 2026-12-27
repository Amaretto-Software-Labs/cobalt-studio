// SPDX-License-Identifier: MIT
import { drawBenchmark, graphicBounds, validateGraphic } from './benchmark.mjs';
import { motion, titlePose, validateMotion } from './motion.mjs';
import { isRadiantPreset, radiantFrame } from './radiant.mjs';
import { shadeTextMask } from './text-shader.mjs';
import { VIDEO_FPS } from './video-clips.mjs';

// Inter v4.1 variable font, distributed under LICENSE-Inter.txt.
export const TEXT_FONT_FILE = 'studio-inter.woff2';
const FAMILY = 'Studio Inter';
let fontLoad;
let glyphMask;

export function loadTextFont() {
  fontLoad ??= new FontFace(FAMILY, `url("${new URL('./studio-inter.woff2', import.meta.url)}")`, { weight: '100 900' })
    .load().then(face => { document.fonts.add(face); });
  return fontLoad;
}

export function defaultTextStyle(preset = 'plain') {
  return {
    preset,
    color: preset === 'gradient' ? '#b5c5ff' : '#f2f7ff',
    color2: '#5bdcff',
    intensity: 0.75,
    speed: 1,
    entranceFrames: 0,
  };
}

export function validateTextStyle(style) {
  if (style === undefined) return;
  if (!style || (!['plain', 'gradient', 'glow'].includes(style.preset) && !isRadiantPreset(style.preset)) ||
      ![style.color, style.color2].every(color => typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color)) ||
      !Number.isFinite(style.intensity) || style.intensity < 0 || style.intensity > 1 ||
      !Number.isFinite(style.speed) || style.speed < 0 || style.speed > 4 ||
      (style.entrance !== undefined && !['fade','reveal','stagger'].includes(style.entrance)) ||
      (style.feather !== undefined && (!Number.isInteger(style.feather) || style.feather < 0 || style.feather > 180)) ||
      (style.fontSize !== undefined && (!Number.isInteger(style.fontSize) || style.fontSize < 10 || style.fontSize > 240)) ||
      (style.weight !== undefined && (!Number.isInteger(style.weight) || style.weight < 100 || style.weight > 900)) ||
      (style.scrim !== undefined && typeof style.scrim !== 'boolean') ||
      !Number.isSafeInteger(style.entranceFrames) || style.entranceFrames < 0 || style.entranceFrames > 240) {
    throw new Error('Invalid text style.');
  }
}

export function validateTitles(titles) {
  if (titles === undefined) return;
  if (!Array.isArray(titles)) throw new Error('Provide a title list.');
  const ids = new Set();
  for (const title of titles) {
    if (!title || typeof title.id !== 'string' || !title.id.trim() || ids.has(title.id) ||
        typeof title.text !== 'string' || title.text.length > 300 ||
        !Number.isSafeInteger(title.startFrame) || title.startFrame < 0 ||
        !Number.isSafeInteger(title.durationFrames) || title.durationFrames < 1 ||
        !Number.isSafeInteger(title.startFrame + title.durationFrames) ||
        !Number.isSafeInteger(title.lane) || title.lane < 0 ||
        ![title.x, title.y].every(value => Number.isFinite(value) && value >= 0 && value <= 1) ||
        !['left', 'center', 'right'].includes(title.align) || title.style === undefined) {
      throw new Error('Invalid title text, timing, position or alignment.');
    }
    ids.add(title.id);
    validateTextStyle(title.style);
    validateGraphic(title.graphic);
    validateMotion(title.keys);
  }
  const ends = new Map();
  for (const title of [...titles].sort((a, b) => a.startFrame - b.startFrame)) {
    if (title.startFrame < (ends.get(title.lane) ?? 0)) throw new Error('Overlapping titles need separate lanes.');
    ends.set(title.lane, title.startFrame + title.durationFrames);
  }
}

export function visibleTitles(cut, time) {
  const frame = Math.floor(time * VIDEO_FPS + 1e-7);
  return (cut?.titles ?? []).filter(title => frame >= title.startFrame && frame < title.startFrame + title.durationFrames)
    .sort((a, b) => a.lane - b.lane)
    .map(title => titlePose({ ...title, localFrame: frame - title.startFrame }));
}

function wrapText(ctx, text, limit) {
  const lines = [];
  for (const paragraph of text.trim().split(/\r?\n/)) {
    let line = '';
    for (const word of paragraph.trim().split(/\s+/)) {
      const proposed = line ? line + ' ' + word : word;
      if (line && ctx.measureText(proposed).width > limit) {
        lines.push(line);
        line = word;
      } else {
        line = proposed;
      }
    }
    lines.push(line);
  }
  return lines;
}

function textLayout(ctx, layer, width, height, caption) {
  const unit = Math.min(width, height) / 720;
  const pointSize = layer.style?.fontSize ?? (caption ? 23 : 68);
  const font = `${layer.style?.weight ?? 600} ${pointSize * unit}px "${FAMILY}", sans-serif`;
  const lineHeight = pointSize * (caption ? 29 / 23 : 80 / 68) * unit;
  const limit = (caption ? 880 : 960) * width / 1280;
  ctx.save();
  ctx.font = font;
  const lines = wrapText(ctx, layer.text, limit);
  const textWidth = Math.min(limit, Math.max((caption ? 0 : 68) * unit,
    ...lines.map(line => ctx.measureText(line).width)));
  ctx.restore();
  const boxWidth = textWidth + (caption ? 48 : 0) * unit;
  const boxHeight = lines.length * lineHeight + (caption ? 23 : 0) * unit;
  const x = caption ? (width - boxWidth) / 2 : layer.x * width - boxWidth / 2;
  const y = caption ? height - boxHeight - 23 * unit : layer.y * height - boxHeight / 2;
  return { x, y, width: boxWidth, height: boxHeight, font, lineHeight, lines,
    textWidth, baseline: y + (caption ? 26 * unit : lineHeight / 2), unit };
}

export function titleBounds(ctx, title, width = 1280, height = 720, caption = false) {
  if (title.graphic) return graphicBounds(title, width, height);
  const bounds = textLayout(ctx, title, width, height, caption);
  return { x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height };
}

function paintGlyphs(ctx, layout, align, style, frame) {
  ctx.font = layout.font;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  const x = align === 'left' ? layout.x : align === 'right' ? layout.x + layout.width : layout.x + layout.width / 2;
  const stagger = style.entrance === 'stagger' && frame + 1 < style.entranceFrames;
  const segmenter = stagger && new Intl.Segmenter(undefined, { granularity: 'grapheme' });
  const letters = stagger ? layout.lines.map(line=>[...segmenter.segment(line)]) : [];
  const total = letters.reduce((n,line)=>n+line.length,0);
  let index = 0;
  layout.lines.forEach((line, i) => {
    const y = layout.baseline + i * layout.lineHeight;
    if (!stagger || !total) { ctx.fillText(line, x, y, layout.textWidth); return; }
    // Clip the fully shaped line at grapheme boundaries to retain ligatures and kerning.
    const natural = ctx.measureText(line).width;
    const scale = Math.min(1, layout.textWidth / Math.max(1, natural));
    const offset = align === 'center' ? natural * .5 : align === 'right' ? natural : 0;
    for (const { segment, index: at } of letters[i]) {
      const left = ctx.measureText(line.slice(0,at)).width;
      const right = ctx.measureText(line.slice(0,at+segment.length)).width;
      const gap = style.entranceFrames * .65 / total;
      ctx.save();
      ctx.globalAlpha *= motion.stagger(frame + 1,index,gap,style.entranceFrames*.35);
      ctx.beginPath();
      ctx.rect(x+(left-offset)*scale,y-layout.lineHeight*.5,(right-left)*scale,layout.lineHeight);
      ctx.clip();
      ctx.fillText(line,x,y,layout.textWidth);
      ctx.restore();
      index++;
    }
  });
}

function drawMask(ctx, layout, style, align, localFrame, layerKey, drawRadiant) {
  const transform = ctx.getTransform();
  const scaleX = transform.a;
  const scaleY = transform.d;
  // Rasterize directly in output pixels. Padding leaves space for glyph bearings and glow.
  const pad = 56 * layout.unit;
  const x = Math.floor(Math.max(layout.x - pad, -pad) * scaleX);
  const y = Math.floor(Math.max(layout.y - pad, -pad) * scaleY);
  const right = Math.min((layout.x + layout.width + pad) * scaleX, ctx.canvas.width + pad * scaleX);
  const bottom = Math.min((layout.y + layout.height + pad) * scaleY, ctx.canvas.height + pad * scaleY);
  const width = Math.ceil(right) - x;
  const height = Math.ceil(bottom) - y;
  if (width <= 0 || height <= 0) return;
  glyphMask ??= document.createElement('canvas').getContext('2d');
  if (glyphMask.canvas.width !== width || glyphMask.canvas.height !== height) {
    glyphMask.canvas.width = width;
    glyphMask.canvas.height = height;
  } else glyphMask.clearRect(0, 0, width, height);
  glyphMask.setTransform(scaleX, 0, 0, scaleY, -x, -y);
  glyphMask.fillStyle = 'white';
  paintGlyphs(glyphMask, layout, align, style, localFrame);
  glyphMask.resetTransform();
  if (style.entrance === 'reveal' && style.feather && localFrame + 1 < style.entranceFrames) {
    const feather = style.feather * layout.unit * scaleX;
    const p = motion.key(0,1,(localFrame + 1) / style.entranceFrames,1);
    const edge = layout.x * scaleX - x - feather * .5 + (layout.width * scaleX + feather) * p;
    const ramp = glyphMask.createLinearGradient(edge - feather/2,0,edge + feather/2,0);
    for (let i=0; i<=16; i++) {
      const alpha = motion.mask(.5,1,i/16);
      ramp.addColorStop(i/16,'rgba(255,255,255,' + alpha + ')');
    }
    glyphMask.save();
    glyphMask.globalCompositeOperation = 'destination-in';
    glyphMask.fillStyle = ramp;
    glyphMask.fillRect(0,0,width,height);
    glyphMask.restore();
  }

  let surface = glyphMask.canvas;
  if (style.preset === 'plain' || !style.intensity || isRadiantPreset(style.preset)) {
    glyphMask.globalCompositeOperation = 'source-in';
    glyphMask.fillStyle = style.color;
    glyphMask.fillRect(0, 0, width, height);
    if (isRadiantPreset(style.preset) && style.intensity) {
      // Keep glyph edges at output resolution. Sample the pattern in logical pixels at every export size.
      const pattern = drawRadiant(style.preset, localFrame * style.speed / VIDEO_FPS,
        Math.max(1, Math.round(width / scaleX)), Math.max(1, Math.round(height / scaleY)), layerKey);
      glyphMask.globalCompositeOperation = 'source-atop';
      glyphMask.globalAlpha = style.intensity;
      glyphMask.drawImage(pattern, 0, 0, width, height);
      glyphMask.globalAlpha = 1;
    }
    glyphMask.globalCompositeOperation = 'source-over';
  } else {
    const phase = localFrame * style.speed * Math.PI / (VIDEO_FPS * (style.preset === 'glow' ? 1.25 : 1.5));
    const radius = (2 + 5 * style.intensity) * scaleY * layout.unit;
    surface = shadeTextMask(surface, style, radius, phase, (layout.x * scaleX - x) / width,
      Math.max(1, layout.textWidth * scaleX) / width);
  }
  ctx.save();
  ctx.resetTransform();
  ctx.drawImage(surface, x, y);
  ctx.restore();
}

export function drawTextLayer(ctx, layer, style, width, height, caption = false, drawRadiant = radiantFrame) {
  if (layer.graphic) {
    ctx.save();
    ctx.globalAlpha *= layer.opacity ?? 1;
    drawBenchmark(ctx, layer, width, height);
    ctx.restore();
    return;
  }
  if (!layer.text.trim()) return;
  const layout = textLayout(ctx, { ...layer, style }, width, height, caption);
  const treatment = style ?? defaultTextStyle();
  ctx.save();
  ctx.globalAlpha *= layer.opacity ?? 1;
  if (treatment.entranceFrames) {
    const p = Math.min(1, (layer.localFrame + 1) / treatment.entranceFrames);
    if (treatment.entrance === 'reveal' && p < 1 && !treatment.feather) {
      ctx.beginPath();
      ctx.rect(0, 0, layout.x + layout.width * motion.key(0,1,p,1), height);
      ctx.clip();
    } else if (!['stagger','reveal'].includes(treatment.entrance)) ctx.globalAlpha *= p;
  }
  if (treatment.scrim) {
    const shade = ctx.createLinearGradient(0, height * .63, 0, height);
    shade.addColorStop(0, 'rgba(0, 9, 14, 0)');
    shade.addColorStop(.7, 'rgba(0, 9, 14, .78)');
    shade.addColorStop(1, 'rgba(0, 9, 14, .94)');
    ctx.fillStyle = shade;
    ctx.fillRect(0, height * .63, width, height * .37);
  }
  if (caption) {
    const { x, y, width, height, unit } = layout;
    ctx.fillStyle = '#060913ee';
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, 12 * unit);
    ctx.fill();
    ctx.strokeStyle = '#9eb9d23a';
    ctx.lineWidth = unit;
    ctx.stroke();
  }
  drawMask(ctx, layout, treatment, caption ? 'center' : layer.align, layer.localFrame, caption ? 'caption' : 'title:' + layer.id, drawRadiant);
  ctx.restore();
}
