// SPDX-License-Identifier: MIT
import { ELEMENT_LIFT_HEIGHT } from './element-depth.mjs';
import { WIDTH, HEIGHT, frameSize, clamp } from './film-settings.mjs';

export function cameraFrame(capture, shot, cut) {
  const zoom = Math.max(1, shot.zoom);
  const trimTop = capture.trimTop ?? 0;
  const availableHeight = capture.height - trimTop;
  const { width: filmWidth, height: filmHeight } = frameSize(cut);
  const aspect = filmWidth / filmHeight;
  const landscape = filmWidth === WIDTH && filmHeight === HEIGHT;
  const sourceWidth = landscape ? capture.width : Math.min(capture.width, availableHeight * aspect);
  const sourceHeight = landscape && cut.cameraStyle === 'angled' ? availableHeight : Math.min(availableHeight, sourceWidth / aspect);
  const width = sourceWidth / zoom;
  const height = sourceHeight / zoom;
  return {
    x: clamp(shot.focusX * capture.width - width / 2, 0, capture.width - width) + (shot.panX ?? 0) * capture.width,
    y: clamp(shot.focusY * capture.height - height / 2, trimTop, capture.height - height) + (shot.panY ?? 0) * capture.height,
    width,
    height,
  };
}

export function projector(shot, width, height, centerX, centerY, distance, thickness = 0) {
  const rotateX = shot.tiltX * Math.PI / 180;
  const rotateY = shot.tiltY * Math.PI / 180;
  const cosX = Math.cos(rotateX);
  const cosY = Math.cos(rotateY);
  const sinX = Math.sin(rotateX);
  const sinY = Math.sin(rotateY);
  return ([u, v]) => {
    const x = u * width / 2;
    const y = v * height / 2;
    const tiltedZ = y * sinX + thickness * cosX;
    const depth = 1 + (-x * sinY + tiltedZ * cosY) / distance;
    return {
      x: centerX + (x * cosY + tiltedZ * sinY) / depth,
      y: centerY + (y * cosX - thickness * sinX) / depth,
      depth,
    };
  };
}

export function filmProjection(capture, shot, cut) {
  const showcase = cut.cameraStyle === 'angled';
  const frame = cameraFrame(capture, shot, cut);
  const size = frameSize(cut);
  const aspect = frame.width / frame.height;
  const width = Math.min(size.width * (showcase ? 1050 : 1170) / WIDTH,
    size.height * (showcase ? 611 : 656) / HEIGHT * aspect) * Math.min(1, shot.zoom);
  const height = width / aspect;
  const cx = size.width / 2 + (showcase ? shot.tiltY * 1.25 * size.width / WIDTH : 0);
  const cy = size.height * (showcase ? 0.5 : 331 / HEIGHT);
  const distance = 1220 * Math.max(size.width, size.height) / WIDTH;
  const project = projector(shot, width, height, cx, cy, distance);
  function sourceToFilm(x, y, depth = 0) {
    const point = [2 * (x * capture.width - frame.x) / frame.width - 1,
      2 * (y * capture.height - frame.y) / frame.height - 1];
    if (!depth) return project(point);
    return projector(shot, width, height, cx, cy, distance, -depth * ELEMENT_LIFT_HEIGHT * distance / 1220)(point);
  }
  // Invert the projected source plane in homogeneous coordinates for Film pointer edits.
  const origin = project([-1, -1]), right = project([1, -1]), bottom = project([-1, 1]);
  function filmToSource(x, y) {
    const ox = (origin.x - x) * origin.depth, oy = (origin.y - y) * origin.depth;
    const ax = (right.x - x) * right.depth - ox, ay = (right.y - y) * right.depth - oy;
    const bx = (bottom.x - x) * bottom.depth - ox, by = (bottom.y - y) * bottom.depth - oy;
    const det = ax * by - ay * bx;
    return { x: (frame.x + frame.width * (oy * bx - ox * by) / det) / capture.width,
      y: (frame.y + frame.height * (ox * ay - oy * ax) / det) / capture.height };
  }
  return { frame, size, width, height, cx, cy, distance, project, sourceToFilm, filmToSource };
}
