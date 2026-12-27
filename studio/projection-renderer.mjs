// SPDX-License-Identifier: MIT
import { paintProjectionMeshes } from './projection-gpu.mjs';
import { activeProjections, defaultProjectionLight, projectionFrameAt, projectionPose, projectionVideoId } from './projection-surfaces.mjs';

const unit = { x: 0, y: 0, width: 1, height: 1 };
const mix = (a, b, t) => a + (b - a) * t;
const captureCrop = (surface, capture) => {
  const top = surface.breakout ? 0 : (capture.trimTop ?? 0) / capture.height;
  return surface.source.crop ?? { ...unit, y: top, height: 1 - top };
};
const dimensions = image => ({ width: image?.videoWidth || image?.width || 0, height: image?.videoHeight || image?.height || 0 });

function imageRegion(image, crop, bounds) {
  const size = dimensions(image);
  if (!size.width || !size.height) return null;
  if (!bounds) return { x: crop.x * size.width, y: crop.y * size.height, width: crop.width * size.width, height: crop.height * size.height };
  const x = Math.max(bounds.x, crop.x);
  const y = Math.max(bounds.y, crop.y);
  const right = Math.min(bounds.x + bounds.width, crop.x + crop.width);
  const bottom = Math.min(bounds.y + bounds.height, crop.y + crop.height);
  if (right <= x || bottom <= y) return null;
  return { x: (x - bounds.x) * size.width / bounds.width, y: (y - bounds.y) * size.height / bounds.height,
    width: (right - x) * size.width / bounds.width, height: (bottom - y) * size.height / bounds.height };
}

function focalDepth(keys, entries, surfaces, frame, size) {
  if (!keys?.length) return;
  const after = keys.find(key => key.frame > frame) ?? keys.at(-1);
  const before = keys.findLast(key => key.frame <= frame) ?? keys[0];
  function depth(key) {
    const surface = entries.find(entry => entry.surface.id === key.surfaceId)?.surface ??
      projectionPose(surfaces.find(item => item.id === key.surfaceId), frame);
    return projectionWorldPoint(surface, 0.5, 0.5, size)[2] / size.height;
  }
  if (before === after) return depth(before);
  const t = (frame - before.frame) / (after.frame - before.frame);
  return mix(depth(before), depth(after), t * t * (3 - 2 * t));
}

export function projectScene(entries, cut, time, size, shot) {
  const tracked = entries.find(entry => entry.surface.followCamera)?.surface;
  const trackedCenter = tracked && projectionWorldPoint(tracked, 0.5, 0.5, size);
  const depth = focalDepth(cut.projectionCamera?.focusKeys, entries, cut.projectionSurfaces, projectionFrameAt(time), size) ??
    (trackedCenter && trackedCenter[2] / size.height);
  if (depth === undefined) return entries;
  const amount = cut.projectionCamera?.depthOfField ?? (cut.projectionCamera?.focusKeys.length ? 0.75 : shot.depthOfField ?? 0);
  const zoom = tracked ? Math.min(1.7, Math.max(0.7, shot.zoom)) : 1;
  const x = trackedCenter ? trackedCenter[0] / size.width : 0.5;
  const y = trackedCenter ? trackedCenter[1] / size.height : 0.5;
  return entries.map(({ surface, ...entry }) => ({ ...entry, surface: { ...surface,
    x: 0.5 + (surface.x - x) * zoom, y: 0.5 + (surface.y - y) * zoom,
    width: surface.width * zoom, height: surface.height * zoom,
    focusBlur: amount * Math.min(8, Math.abs(projectionWorldPoint(surface, 0.5, 0.5, size)[2] / size.height - depth) * 8),
  } }));
}

export function attachProjection(surface, parent, box, capture, size) {
  if (!parent || !box) return null;
  const crop = captureCrop(parent, capture);
  const u = ((box.x + box.width / 2) / capture.width - crop.x) / crop.width;
  const v = ((box.y + box.height / 2) / capture.height - crop.y) / crop.height;
  if (u < 0 || u > 1 || v < 0 || v > 1) return null;
  const [x, y, z] = projectionWorldPoint(parent, u, v, size);
  const [pitch, yaw, roll] = tangentRotation(parent, u, v, size);
  return { ...surface, x: x / size.width + surface.x - 0.5, y: y / size.height + surface.y - 0.5,
    z: z / size.height + surface.z, width: surface.width * parent.width, height: surface.height * parent.height,
    rotationX: pitch + surface.rotationX, rotationY: yaw + surface.rotationY,
    rotationZ: roll + surface.rotationZ };
}

export function projectionInputs(cut, time, { source, capture, bounds, videos = [], videoSources, projectionLayers = [], projectionPlates = [], shot, size = { width: 1280, height: 720 } } = {}) {
  const active = activeProjections(cut, time);
  const entries = active.flatMap(surface => {
    const texture = surface.source;
    let image, region, alpha = 1;
    if (texture.type === 'video') {
      const id = texture.clipId ?? projectionVideoId(surface.id);
      alpha = videos.find(video => video.id === id)?.alpha ?? 0;
      image = videoSources?.get(id);
      region = imageRegion(image, texture.crop ?? unit);
    } else if (texture.type === 'element') {
      const layer = projectionLayers.find(layer => layer.target === texture.target);
      image = layer?.image;
      const crop = texture.crop ?? unit;
      const box = surface.breakout ? layer?.bounds : layer?.elementBounds ?? layer?.bounds;
      if (box) region = imageRegion(image, { x: box.x + box.width * crop.x, y: box.y + box.height * crop.y,
        width: box.width * crop.width, height: box.height * crop.height }, layer.bounds);
    } else if (capture) {
      const { x, y, width, height } = captureCrop(surface, capture);
      const crop = { x: x * capture.width, y: y * capture.height,
        width: width * capture.width, height: height * capture.height };
      const plate = projectionPlates.find(plate => plate.id === surface.id);
      image = plate?.image ?? source;
      region = imageRegion(image, crop, plate?.bounds ?? bounds ?? { x: 0, y: 0, width: capture.width, height: capture.height });
    }
    if (surface.parentSurfaceId && capture) {
      const parent = active.find(item => item.id === surface.parentSurfaceId);
      const box = projectionLayers.find(layer => layer.target === texture.target)?.elementBounds;
      surface = attachProjection(surface, parent, box, capture, size);
      if (!surface) return [];
    }
    return image && region && alpha > 0 ? [{ surface, image, region, alpha }] : [];
  });
  return shot ? projectScene(entries, cut, time, size, shot) : entries;
}

const radians = angle => angle * Math.PI / 180;
const rotate = (a, b, angle) => [a * Math.cos(angle) - b * Math.sin(angle), a * Math.sin(angle) + b * Math.cos(angle)];

const pinTransforms = new WeakMap();
function pin(corners, u, v) {
  if (!corners) return [u, v];
  let transform = pinTransforms.get(corners);
  if (!transform) {
    const [a, b, c, d] = corners;
    const ab = b.map((n, i) => n - c[i]);
    const ac = d.map((n, i) => n - c[i]);
    const harmonic = a.map((n, i) => n - b[i] + c[i] - d[i]);
    const determinant = ab[0] * ac[1] - ac[0] * ab[1];
    const g = (harmonic[0] * ac[1] - ac[0] * harmonic[1]) / determinant;
    const h = (ab[0] * harmonic[1] - harmonic[0] * ab[1]) / determinant;
    transform = { a, horizontal: b.map((n, i) => (1 + g) * n - a[i]), vertical: d.map((n, i) => (1 + h) * n - a[i]), g, h };
    pinTransforms.set(corners, transform);
  }
  const { a, horizontal, vertical, g, h } = transform;
  return a.map((n, i) => (n + horizontal[i] * u + vertical[i] * v) / Math.max(0.001, 1 + g * u + h * v));
}

function tangentRotation(surface, u, v, size) {
  const center = projectionWorldPoint(surface, u, v, size);
  const right = projectionWorldPoint(surface, u + 0.0001, v, size).map((value, i) => value - center[i]);
  const down = projectionWorldPoint(surface, u, v + 0.0001, size).map((value, i) => value - center[i]);
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const normalize = vector => vector.map(value => value / Math.hypot(...vector));
  const normal = normalize(cross(right, down));
  const downOrthogonal = cross(normal, normalize(right));
  return [Math.atan2(downOrthogonal[2], normal[2]), Math.atan2(-right[2], Math.hypot(right[0], right[1])),
    Math.atan2(right[1], right[0])].map(angle => angle * 180 / Math.PI);
}

export function projectionWorldPoint(surface, u, v, size) {
  const [px, py] = pin(surface.cornerPin, u, v);
  let x = (px - surface.pivotX) * surface.width * size.width;
  let y = (py - surface.pivotY) * surface.height * size.height;
  let z = 0;
  if (surface.surface === 'curved') {
    const angle = (px - surface.pivotX) * surface.curvature * Math.PI;
    const arc = surface.curvature * Math.PI;
    if (Math.abs(arc) > 1e-8) {
      const radius = surface.width * size.width / arc;
      x = Math.sin(angle) * radius;
      z = (1 - Math.cos(angle)) * radius;
    }
  } else if (surface.surface === 'wall-floor' && py > 0.5) {
    const hinge = (0.5 - surface.pivotY) * surface.height * size.height;
    const angle = surface.curvature * Math.PI / 2;
    const section = y - hinge;
    y = hinge + section * Math.cos(angle);
    z = section * Math.sin(angle);
  }
  [y, z] = rotate(y, z, radians(surface.rotationX));
  [z, x] = rotate(z, x, radians(surface.rotationY));
  [x, y] = rotate(x, y, radians(surface.rotationZ));
  return [(surface.x + (surface.pivotX - 0.5) * surface.width) * size.width + x,
    (surface.y + (surface.pivotY - 0.5) * surface.height) * size.height + y, surface.z * size.height + z];
}

function cameraPoint([x, y, z], { width, height }) {
  const distance = 3.5 * Math.max(width, height);
  const depth = Math.max(distance * 0.15, distance - z);
  const factor = distance / depth;
  return { x: width / 2 + (x - width / 2) * factor, y: height / 2 + (y - height / 2) * factor, z, depth };
}

export function projectionPoint(surface, u, v, size) {
  return cameraPoint(projectionWorldPoint(surface, u, v, size), size);
}

export function drawProjectionSurfaces(ctx, entries, size, light = defaultProjectionLight) {
  paintProjectionMeshes(ctx, entries, size, light, projectionWorldPoint);
}
