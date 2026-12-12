// SPDX-License-Identifier: MIT
import { elementShadow, elementShadowMask } from './element-depth.mjs';
import { drawRegionEffects } from './effects.mjs';
import { ease } from './film-settings.mjs';
import { projector, filmProjection } from './film-camera.mjs';
import { drawProjected } from './screen-gpu.mjs';

const screenCorners = [[-1, -1], [1, -1], [-1, 1], [1, 1]];

function polygon(ctx, points) {
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (const { x, y } of points.slice(1)) ctx.lineTo(x, y);
  ctx.closePath();
}

function screenPath(ctx, [a, b, c, d]) {
  polygon(ctx, [a, b, d, c]);
}

function screenEdges(ctx, front, back) {
  const edges = [[0, 1, '#283747'], [1, 3, '#192534'], [3, 2, '#0f1824'], [2, 0, '#344654']];
  for (const [a, b, color] of edges) {
    polygon(ctx, [front[a], front[b], back[b], back[a]]);
    ctx.fillStyle = color;
    ctx.fill();
  }
}

function drawElementPlane(ctx, { image, bounds }, capture, sourceToFilm, size, depth = 0, offsetX = 0, offsetY = 0) {
  const { x, y, width, height } = bounds;
  const left = (x + offsetX) / capture.width, right = left + width / capture.width;
  const top = (y + offsetY) / capture.height, bottom = top + height / capture.height;
  const projected = [[left, top], [right, top], [left, bottom], [right, bottom]].map(([u, v]) => sourceToFilm(u, v, depth));
  drawProjected(ctx, image, projected, bounds, bounds, 0, size);
}

function drawDepthLayers(ctx, depthLayers, capture, sourceToFilm, size, screenCorners) {
  ctx.save();
  screenPath(ctx, screenCorners);
  ctx.clip();
  for (const { image, bounds, depth } of depthLayers) {
    if (depth <= 0) continue;
    const shadow = elementShadow(depth);
    const mask = elementShadowMask(image, bounds, shadow.blur * capture.height);
    ctx.globalAlpha = shadow.opacity;
    drawElementPlane(ctx, mask, capture, sourceToFilm, size, 0, shadow.x * capture.height, shadow.y * capture.height);
  }
  ctx.restore();
  for (const layer of [...depthLayers].sort((a, b) => a.depth - b.depth)) {
    drawElementPlane(ctx, layer, capture, sourceToFilm, size, layer.depth);
  }
}

export function screen(ctx, source, capture, shot, cut, time, bounds, effects, depthLayers) {
  const showcase = cut.cameraStyle === 'angled';
  const { frame, size, width, height, cx, cy, distance, project, sourceToFilm } = filmProjection(capture, shot, cut);
  const x = Math.max(0, frame.x);
  const y = Math.max(capture.trimTop ?? 0, frame.y);
  const region = {
    x, y,
    width: Math.min(frame.x + frame.width, capture.width) - x,
    height: Math.min(frame.y + frame.height, capture.height) - y,
  };
  if (region.width <= 0 || region.height <= 0) return;

  const tilted = Math.abs(shot.tiltX) + Math.abs(shot.tiltY) > 0.01;
  // Project only the part of the camera frame covered by footage, preserving its position inside the frame.
  const framePoint = ([u, v]) => [
    (2 * (region.x - frame.x) + (u + 1) * region.width) / frame.width - 1,
    (2 * (region.y - frame.y) + (v + 1) * region.height) / frame.height - 1,
  ];
  const frameCorners = screenCorners.map(framePoint);
  const corners = frameCorners.map(project);
  for (const [spread, color] of [[15, '#02050c26'], [8, '#02050c38'], [3, '#02050c55']]) {
    const shadow = frameCorners.map(projector(shot, width + spread, height + spread, cx, cy + spread, distance));
    screenPath(ctx, shadow);
    ctx.fillStyle = color;
    ctx.fill();
  }

  if (tilted) {
    if (showcase) screenEdges(ctx, corners, frameCorners.map(projector(shot, width, height, cx, cy, distance, 17)));
    drawProjected(ctx, source, corners, region, bounds, shot.depthOfField, size);
  } else {
    const [topLeft, , , bottomRight] = corners;
    const sx = (source.videoWidth || source.width) / bounds.width;
    const sy = (source.videoHeight || source.height) / bounds.height;
    ctx.drawImage(source, (region.x - bounds.x) * sx, (region.y - bounds.y) * sy, region.width * sx, region.height * sy,
      topLeft.x, topLeft.y, bottomRight.x - topLeft.x, bottomRight.y - topLeft.y);
  }

  if (effects.length) {
    ctx.save();
    screenPath(ctx, corners);
    ctx.clip();
    drawRegionEffects(ctx, effects, sourceToFilm, {
      x: region.x / capture.width, y: region.y / capture.height, w: region.width / capture.width, h: region.height / capture.height,
    }, size.width, size.height);
    ctx.restore();
  }
  screenPath(ctx, corners);
  ctx.strokeStyle = showcase ? '#9eb9d277' : '#9eb9d23b';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  if (shot.tickStrength > 0) cursorTick(ctx, capture, shot, region, point => project(framePoint(point)), time);
  if (depthLayers.length) drawDepthLayers(ctx, depthLayers, capture, sourceToFilm, size, corners);
}

function cursorTick(ctx, capture, shot, region, project, time) {
  const beat = capture.timeline.find(beat => beat.id === shot.beatId);
  if (beat?.action !== 'click') return;
  const elapsed = time - (beat.actionAt ?? beat.start);
  const duration = 0.42;
  if (elapsed < 0 || elapsed > duration) return;
  const target = beat.target;
  const point = beat.point ?? (target && { x: target.x + target.width / 2, y: target.y + target.height / 2 });
  if (!Number.isFinite(point?.x) || !Number.isFinite(point?.y)) return;
  const u = (point.x - region.x) / region.width;
  const v = (point.y - region.y) / region.height;
  if (u < 0 || u > 1 || v < 0 || v > 1) return;
  const center = project([u * 2 - 1, v * 2 - 1]);
  const progress = elapsed / duration;
  ctx.save();
  ctx.globalAlpha = (1 - progress) ** 2 * shot.tickStrength;
  ctx.strokeStyle = '#7ce4ff';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(center.x, center.y, 6 + ease(progress) * 29, 0, 2 * Math.PI);
  ctx.stroke();
  ctx.restore();
}
