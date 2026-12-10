// SPDX-License-Identifier: MIT
import { paintProjectionMeshes } from './projection-gpu.mjs';
import { projectionWorldPoint } from './projection-renderer.mjs';
import { defaultProjectionLight } from './projection-surfaces.mjs';
import { cameraFrame, frameSize } from './composition.mjs';
import { elementShadow, elementShadowMask } from './element-depth.mjs';
import { initialAzimuth } from './stage-navigation.mjs';

export const WIDTH = 1000;
export const HEIGHT = 562;
const maxPlaneWidth = 3.7;
const maxPlaneLength = 2.3;
const screenHeight = 0.045;

const add = (a, b) => a.map((n, i) => n + b[i]);
const subtract = (a, b) => a.map((n, i) => n - b[i]);
const scale = (point, factor) => point.map(n => n * factor);
const dot = (a, b) => a.reduce((sum, n, i) => sum + n * b[i], 0);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const normalize = point => scale(point, 1 / Math.hypot(...point));

export function projection(view) {
  const horizontal = Math.hypot(4.1, 6.7);
  const distance = Math.hypot(horizontal, 2.7);
  const yaw = initialAzimuth + view.yaw;
  const pitch = Math.atan2(2.7, horizontal) + view.pitch;
  const target = [0, 0, 0.65];
  const radial = [Math.sin(yaw) * Math.cos(pitch), -Math.cos(yaw) * Math.cos(pitch), Math.sin(pitch)];
  const observer = add(target, scale(radial, distance));
  const forward = scale(radial, -1);
  const right = normalize(cross(forward, [0, 0, 1]));
  const up = cross(right, forward);
  const cx = 476 + view.panX, cy = 286 + view.panY;
  const focalLength = 1110 * view.zoom;
  function project(point) {
    const relative = subtract(point, observer);
    const perspective = focalLength / dot(relative, forward);
    return [cx + dot(relative, right) * perspective, cy - dot(relative, up) * perspective];
  }
  project.depth = point => dot(subtract(point, observer), forward);
  function pointOnPlane({ x, y }, z) {
    const direction = add(forward, add(scale(right, (x - cx) / focalLength), scale(up, (cy - y) / focalLength)));
    if (Math.abs(direction[2]) < 1e-6) return null;
    const distance = (z - observer[2]) / direction[2];
    return distance > 0 ? add(observer, scale(direction, distance)) : null;
  }
  return { project, pointOnPlane };
}

function recordingPlane(capture) {
  const ratio = capture ? capture.width / capture.height : maxPlaneWidth / maxPlaneLength;
  const width = Math.min(maxPlaneWidth, maxPlaneLength * ratio);
  const length = Math.min(maxPlaneLength, maxPlaneWidth / ratio);
  return { width, length, point: (u, v) => [(u - 0.5) * width, (0.5 - v) * length, screenHeight] };
}

function drawLine(ctx, project, points, style, { close = false, fill, width = 1, dash = [] } = {}) {
  ctx.beginPath();
  points.map(project).forEach(([x, y], i) => {
    if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
  });
  if (close) ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (style) {
    ctx.strokeStyle = style;
    ctx.lineWidth = width;
    ctx.setLineDash(dash);
    ctx.stroke();
    ctx.setLineDash([]);
  }
}

function drawLabel(ctx, project, point, text, detail, offset, color, detailColor) {
  const [x, y] = project(point);
  const [dx, dy] = offset;
  const left = dx < 0;
  ctx.textAlign = left ? 'right' : 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.save();
  ctx.globalAlpha = 0.5;
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + dx * 0.72, y + dy);
  ctx.lineTo(x + dx, y + dy);
  ctx.stroke();
  ctx.restore();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, 2.6, 0, Math.PI * 2);
  ctx.fill();
  const tx = x + dx + (left ? -7 : 7);
  ctx.font = '600 13px system-ui, sans-serif';
  ctx.fillText(text, tx, y + dy - 4);
  ctx.fillStyle = detailColor;
  ctx.font = '11px ui-monospace, monospace';
  ctx.fillText(detail, tx, y + dy + 12);
}

function drawTriangle(ctx, source, src, dest, overlap) {
  const [[sx, sy], [su, sv], [sw, sz]] = src;
  const [[dx, dy], [du, dv], [dw, dz]] = dest;
  const ax = su - sx, ay = sv - sy;
  const bx = sw - sx, by = sz - sy;
  const det = ax * by - ay * bx;
  const a = ((du - dx) * by - (dw - dx) * ay) / det;
  const c = ((dw - dx) * ax - (du - dx) * bx) / det;
  const b = ((dv - dy) * by - (dz - dy) * ay) / det;
  const d = ((dz - dy) * ax - (dv - dy) * bx) / det;
  ctx.save();
  ctx.beginPath();
  const centerX = (dx + du + dw) / 3;
  const centerY = (dy + dv + dz) / 3;
  // Overlap adjacent clip edges by a fraction of a pixel to hide antialiasing seams.
  dest.forEach(([x, y], i) => {
    const length = Math.max(0.001, Math.hypot(x - centerX, y - centerY));
    const clipX = x + (x - centerX) * overlap / length;
    const clipY = y + (y - centerY) * overlap / length;
    if (i) ctx.lineTo(clipX, clipY); else ctx.moveTo(clipX, clipY);
  });
  ctx.closePath();
  ctx.clip();
  ctx.transform(a, b, c, d, dx - a * sx - c * sy, dy - b * sx - d * sy);
  ctx.drawImage(source, 0, 0);
  ctx.restore();
}

function drawScreenTexture(ctx, source, project, screenPoint, columns = 8, rows = 4, overlap = 0.65, region) {
  if (!source || source.readyState < 2) return;
  const width = source.videoWidth ?? source.width;
  const height = source.videoHeight ?? source.height;
  if (!width || !height) return;
  const inset = region ?? { x: 0, y: 0, width, height };
  // Small patches preserve perspective while drawing a video to the overview canvas.
  for (let x = 0; x < columns; x++) {
    for (let y = 0; y < rows; y++) {
      const corners = [[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1]].map(([u, v]) => [u / columns, v / rows]);
      const input = corners.map(([u, v]) => [inset.x + u * inset.width, inset.y + v * inset.height]);
      const output = corners.map(([u, v]) => project(screenPoint(u, v)));
      for (const indices of [[0, 1, 2], [0, 2, 3]]) {
        drawTriangle(ctx, source, indices.map(i => input[i]), indices.map(i => output[i]), overlap);
      }
    }
  }
}

export function cameraGeometry(capture, cut, shot) {
  const plane = recordingPlane(capture);
  const screenPoint = plane.point;
  const region = capture ? cameraFrame(capture, shot, cut) : null;
  const left = region ? region.x / capture.width : 0;
  const right = region ? left + region.width / capture.width : 1;
  const top = region ? region.y / capture.height : 0;
  const bottom = region ? top + region.height / capture.height : 1;
  const focusX = (left + right) / 2;
  const focusY = (top + bottom) / 2;
  const focal = screenPoint(focusX, focusY);
  focal[2] += 0.018;
  const yaw = shot.tiltY * Math.PI / 180;
  const pitch = shot.tiltX * Math.PI / 180;
  // The crop can hit an image edge as zoom changes. Keep the rig over its
  // authored target so a Z drag changes height even when the crop is clamped.
  const aim = capture ? screenPoint(shot.focusX + (shot.panX ?? 0), shot.focusY + (shot.panY ?? 0)) : focal;
  const nominalDistance = 1.78;
  const distance = 1.2 + 0.58 / shot.zoom;
  const camera = [
    aim[0] + nominalDistance * Math.sin(yaw) * Math.cos(pitch),
    aim[1] - nominalDistance * Math.sin(pitch),
    focal[2] + distance * Math.cos(yaw) * Math.cos(pitch),
  ];
  const frame = [[left, top], [right, top], [right, bottom], [left, bottom]].map(([u, v]) => screenPoint(u, v));
  return { camera, focal, frame, focusX, focusY, plane };
}

function drawDepthShadows(ctx, capture, project, plane, layers, depths) {
  ctx.save();
  for (const { target, bounds, image } of layers) {
    const shadow = elementShadow(depths.get(target) ?? 0);
    if (!shadow.opacity) continue;
    const mask = elementShadowMask(image, bounds, shadow.blur * capture.height);
    const left = mask.bounds.x + shadow.x * capture.height;
    const top = mask.bounds.y + shadow.y * capture.height;
    ctx.globalAlpha = shadow.opacity;
    drawScreenTexture(ctx, mask.image, project, (u, v) =>
      plane.point((left + u * mask.bounds.width) / capture.width, (top + v * mask.bounds.height) / capture.height), 3, 3, 0);
  }
  ctx.restore();
}

function drawDepthLayers(ctx, capture, project, plane, layers, depths) {
  const ordered = layers.filter(layer => depths.has(layer.target)).sort((a, b) => depths.get(a.target) - depths.get(b.target));
  for (const { target, bounds, image } of ordered) {
    drawScreenTexture(ctx, image, project, (u, v) => {
      const [x, y, z] = plane.point((bounds.x + u * bounds.width) / capture.width, (bounds.y + v * bounds.height) / capture.height);
      return [x, y, z + depths.get(target) * plane.length / 4];
    }, 3, 3);
  }
}

export function projectionStagePlane(cut, recording) {
  const film = frameSize(cut);
  const ratio = film.width / film.height;
  const width = Math.min(recording.width, recording.length * ratio);
  const length = width / ratio;
  return { width, length, point: (u, v) => recording.point(.5 + (u - .5) * width / recording.width,
    .5 + (v - .5) * length / recording.length) };
}

export function projectionStagePoint(surface, u, v, plane) {
  const size = { width: plane.width, height: plane.length };
  const [x, y, z] = projectionWorldPoint(surface, u, v, size);
  const position = plane.point(x / size.width, y / size.height);
  position[2] += z + .025;
  return position;
}

export const projectionStageOutline = Array.from({ length: 32 }, (_, index) => {
  const step = (index % 8) / 8;
  return [[step, 0], [1, step], [1 - step, 1], [0, 1 - step]][Math.floor(index / 8)];
});

function drawProjectionTextures(ctx, project, plane, entries, light) {
  const viewport = { width: ctx.canvas.width, height: ctx.canvas.height };
  const transform = ctx.getTransform();
  const aspect = plane.width / plane.length;
  // Convert normalized scene coordinates to the orbit camera's homogeneous clip space.
  // The linear basis also includes the viewport pan/zoom applied to the 2D stage.
  function clip(x, y, z) {
    const point = plane.point(x / aspect, y);
    point[2] += z * plane.length + .025;
    const [u, v] = project(point);
    const depth = project.depth(point);
    const px = transform.a * u + transform.c * v + transform.e;
    const py = transform.b * u + transform.d * v + transform.f;
    return [(2 * px / viewport.width - 1) * depth, (1 - 2 * py / viewport.height) * depth,
      ((100 + .025) * depth - 5) / (100 - .025), depth];
  }
  const origin = clip(0,0,0);
  const matrix = new Float32Array([clip(1,0,0),clip(0,1,0),clip(0,0,1)].flatMap(column =>
    column.map((value, i) => value - origin[i])).concat(origin));
  const size = { width: aspect * HEIGHT, height: HEIGHT };
  paintProjectionMeshes(ctx, entries, size, light, projectionWorldPoint, { viewport, matrix });
}

export function renderStage(ctx, source, capture, shot, time, project, geometry, theme, layers = [], depths, projections = [], projectionLight = defaultProjectionLight, projectionPlane = geometry.plane) {
  const line = drawLine.bind(null, ctx, project);
  const label = drawLabel.bind(null, ctx, project);
  const skin = ctx.createRadialGradient(528, 211, 20, 473, 261, 619);
  skin.addColorStop(0, theme.panel);
  skin.addColorStop(1, theme.canvas);
  ctx.clearRect(-WIDTH * 8, -HEIGHT * 8, WIDTH * 16, HEIGHT * 16);
  ctx.fillStyle = skin;
  ctx.fillRect(-WIDTH * 8, -HEIGHT * 8, WIDTH * 16, HEIGHT * 16);
  const { camera, focal, frame, focusX, focusY, plane } = geometry;
  const light = theme.scheme === 'light';
  const cameraColor = light ? '#9e481c' : '#ffab7b';
  const focusColor = light ? '#146847' : '#a3efd0';
  ctx.save();
  ctx.globalAlpha = 0.55;
  for (let i = -4; i <= 4; i += 0.4) {
    line([[i, -4, 0], [i, 4, 0]], theme.border);
    line([[-4, i, 0], [4, i, 0]], theme.border);
  }
  ctx.restore();
  line([[-4, 0, 0.002], [4, 0, 0.002]], light ? '#b343555c' : '#d3677b49');
  line([[0, -4, 0.002], [0, 4, 0.002]], light ? '#19743965' : '#85df9b64');

  const screen = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([u, v]) => plane.point(u, v));
  line(screen.map(([x, y]) => [x - 0.06, y - 0.08, 0.005]), null, { close: true, fill: light ? '#10182024' : '#02050bc9' });
  line(screen, null, { close: true, fill: theme.input });
  ctx.save();
  line(screen, null, { close: true });
  ctx.clip();
  drawScreenTexture(ctx, source, project, plane.point);
  if (layers.length) drawDepthShadows(ctx, capture, project, plane, layers, depths);
  ctx.restore();
  line(screen, theme.textMuted, { close: true, width: 1.4 });
  if (layers.length) drawDepthLayers(ctx, capture, project, plane, layers, depths);

  if (projections.length) drawProjectionTextures(ctx, project, projectionPlane, projections, projectionLight);

  if (capture) {
    line(frame.map(([x, y, z]) => [x, y, z + 0.009]), cameraColor, { close: true, width: 1.3, dash: [4, 4] });
    for (const corner of frame) {
      line([camera, corner], cameraColor + '91', { dash: [4, 4] });
    }
  }

  const ray = subtract(camera, focal);
  const lens = add(camera, scale(ray, -0.17));
  const lensCorners = frame.map(corner => add(camera, scale(subtract(corner, camera), 0.17)));
  line(lensCorners, cameraColor, { close: true, fill: cameraColor + '33', width: 1.4 });
  lensCorners.forEach(corner => line([camera, corner], cameraColor, { width: 1.4 }));
  line([lens, focal], focusColor, { dash: [2, 5] });

  const depth = shot.depthOfField ?? 0;
  const ringRadius = 0.44 - depth * 0.23;
  const ring = Array.from({ length: 41 }, (_, i) => {
    const angle = Math.PI * i / 20;
    return add(focal, [Math.cos(angle) * ringRadius, Math.sin(angle) * ringRadius, 0]);
  });
  line(ring, focusColor, { width: 1.3, dash: [2, 3] });

  const timecode = String(Math.floor(time / 60)).padStart(2, '0') + ':' + (time % 60).toFixed(2).padStart(5, '0');

  const focusLabel = depth > 0 ? Math.round(depth * 100) + '% depth of field' : 'Crop center';
  label(focal, focusLabel, Math.round(focusX * 100) + '% X / ' + Math.round(focusY * 100) + '% Y', [-76, 35], focusColor, theme.textMuted);
  label(screen[2], 'Recording plane', capture ? capture.width + ' × ' + capture.height + '  /  ' + timecode : 'No recording', [65, 16], theme.text, theme.textMuted);
}
