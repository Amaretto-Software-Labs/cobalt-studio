// SPDX-License-Identifier: MIT
import { benchmarkBar } from './motion.mjs';

export function validateGraphic(g) {
  if (g === undefined) return;
  if (!g || g.kind !== 'benchmark' || g.version !== 1 || typeof g.opaque !== 'boolean' ||
      ![g.subtitle,g.note].every(x => typeof x === 'string' && x.length <= 240) ||
      !Number.isFinite(g.slowdown) || g.slowdown < .01 || g.slowdown > 10000 ||
      !Number.isInteger(g.delay) || g.delay < 0 || g.delay > 1440 ||
      !Array.isArray(g.rows) || g.rows.length < 1 || g.rows.length > 8)
    throw new Error('Invalid benchmark graphic.');
  for (const r of g.rows) {
    if (!r || typeof r.label !== 'string' || r.label.length > 64 ||
        !Number.isFinite(r.ms) || r.ms < .0001 || r.ms > 1e6)
      throw new Error('Each row needs a label and a positive time in milliseconds.');
  }
}

export function raceAt(g, frame, height, width = height * 16 / 9) {
  const fastest = Math.min(...g.rows.map(r => r.ms));
  return g.rows.map(({ label, ms }, i) => {
    const winner = ms === fastest;
    return { label, ms, winner, ...benchmarkBar(i, g.rows.length, width, height, frame, g.delay, ms, g.slowdown, winner) };
  });
}

export function graphicBounds(title, width, height) {
  return { x: (title.x - .5) * width, y: (title.y - .5) * height, width, height };
}

function label(ctx, text, x, y, maxWidth, size, weight, color, alignment = 'left') {
  ctx.textAlign = alignment;
  ctx.textBaseline = 'middle';
  ctx.font = weight + ' ' + size + 'px "Studio Inter", sans-serif';
  ctx.fillStyle = color;
  ctx.fillText(text, x, y, maxWidth);
}

function paragraph(ctx, text, x, y, width, size, color) {
  ctx.font = '500 ' + size + 'px "Studio Inter", sans-serif';
  let lines = [text.trim()];
  if (ctx.measureText(lines[0]).width > width) {
    const words = lines[0].split(/\s+/);
    let best = Infinity;
    for (let i=1; i<words.length; i++) {
      const pair = [words.slice(0,i).join(' '), words.slice(i).join(' ')];
      const cost = Math.max(...pair.map(line => ctx.measureText(line).width));
      if (cost < best) { best = cost; lines = pair; }
    }
  }
  lines.forEach((s,i) => label(ctx,s,x,y+(i-(lines.length-1)/2)*size*1.18,width,size,500,color));
}

export function drawBenchmark(ctx, layer, width, height) {
  const g = layer.graphic;
  const box = graphicBounds(layer, width, height), portrait = width < height;
  const frame = layer.localFrame ?? 0;
  const unit = Math.min(width, height) / 720;
  const left = width * .052, right = width * .947;
  ctx.save();
  ctx.translate(box.x, box.y);
  if (g.opaque) { ctx.fillStyle = '#010204'; ctx.fillRect(0,0,width,height); }
  label(ctx, layer.text, left, height*.106, right-left, unit*(portrait ? 74 : 92), 810, '#ffffff');
  paragraph(ctx, g.subtitle.replaceAll('{slowdown}', String(g.slowdown)), left, height*.213,
    right-left, unit*(portrait ? 29 : 28), '#c9d2db');
  for (const bar of raceAt(g,frame,height,width)) {
    const { x:barX, y, length:w, h:barHeight, labelY, labelSize } = bar;
    const labelWidth = portrait ? right-left : barX-left-width*.012;
    const hue = bar.winner ? layer.style.color : '#8195a5';
    label(ctx, bar.label, left, labelY, labelWidth, Math.min(unit*37,labelSize), 670, bar.winner ? layer.style.color : '#ccd7df');
    ctx.fillStyle = '#101820';
    ctx.fillRect(barX,y,bar.track,barHeight);
    ctx.fillStyle = hue;
    ctx.fillRect(barX,y,w,barHeight);
    if (bar.progress === 1) {
      if (bar.glint) {
        ctx.fillStyle = 'rgba(255,255,255,' + bar.glint*.64 + ')';
        ctx.fillRect(barX,y,w,barHeight);
      }
      const text = String(bar.ms) + ' ms';
      label(ctx,text,right-width*.02,y+barHeight/2,w*.88,Math.min(unit*55,barHeight*.63),750,'#06101a','right');
    } else if (bar.winner && w > 0) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(barX + w - Math.min(w,4*unit), y, Math.min(w,4*unit), barHeight);
    }
  }
  paragraph(ctx, g.note, left, height*.939, right-left, unit*(portrait ? 23 : 19), '#adbbc7');
  ctx.restore();
}
