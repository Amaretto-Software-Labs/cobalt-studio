// SPDX-License-Identifier: MIT
export const MAX_SURFACES = 32;
export const MAX_SURFACE_KEYS = 120;

export const projectionDefaults = {
  x: 0.5, y: 0.5, z: 0, width: 0.55, height: 0.55,
  rotationX: 0, rotationY: 0, rotationZ: 0, pivotX: 0.5, pivotY: 0.5,
  surface: 'flat', curvature: 0.45, desktopFrame: false, breakout: false,
  castShadow: true, receiveShadow: true, followCamera: false, replaceOriginal: false,
};

export const defaultProjectionLight = { x: 0.25, y: 0.15, z: 1.5, intensity: 0.65 };
export const surfaceAxisLimits = {
  x: [-2, 3], y: [-2, 3], z: [-2, 2], width: [0.01, 3], height: [0.01, 3],
  rotationX: [-360, 360], rotationY: [-360, 360], rotationZ: [-360, 360],
};
const limits = {
  ...surfaceAxisLimits, pivotX: [0, 1], pivotY: [0, 1], curvature: [-1, 1],
};
export const projectionPoseKeys = Object.keys(limits);
const flags = ['desktopFrame', 'breakout', 'castShadow', 'receiveShadow', 'followCamera', 'replaceOriginal'];
const inRange = (value, min, max) => Number.isFinite(value) && value >= min && value <= max;
const validName = value => typeof value === 'string' && value.trim().length > 0 && value.length <= 120;
const FRAME_RATE = 24;

export function defaultProjectionSurface(id, startFrame = 0, durationFrames = FRAME_RATE * 3) {
  return { id, name: 'Projection surface', startFrame, durationFrames, source: { type: 'capture' }, ...projectionDefaults };
}

function validatePose(pose) {
  for (const [key, range] of Object.entries(limits)) {
    if (pose[key] !== undefined && !inRange(pose[key], ...range)) throw new Error(`Projection ${key} is out of range.`);
  }
}

function validateSource(source) {
  if (!['capture', 'crop', 'element', 'video'].includes(source?.type)) throw new Error('Choose a projection source.');
  if (source.type === 'element' && !validName(source.target)) throw new Error('Choose a named replay element.');
  if (source.type === 'video' && (Boolean(source.video) === Boolean(source.clipId) || (source.clipId && !validName(source.clipId)))) {
    throw new Error('Choose an imported video or a timeline clip for the projection.');
  }
  if (source.type === 'crop' || source.crop !== undefined) {
    const { x, y, width, height } = source.crop ?? {};
    if (!inRange(x, 0, 1) || !inRange(y, 0, 1) || !inRange(width, 0.001, 1) || !inRange(height, 0.001, 1) ||
        x + width > 1 + 1e-8 || y + height > 1 + 1e-8) throw new Error('Projection crop must fit inside the source.');
  }
}

function validCornerPin(corners) {
  if (!Array.isArray(corners) || corners.length !== 4 || corners.some(point =>
    !Array.isArray(point) || point.length !== 2 || point.some(value => !inRange(value, -2, 3)))) return false;
  const turns = corners.map(([x, y], i) => {
    const [a, b] = corners[(i + 1) % 4];
    const [c, d] = corners[(i + 2) % 4];
    return (a - x) * (d - b) - (b - y) * (c - a);
  });
  return turns.every(value => value > 1e-6) || turns.every(value => value < -1e-6);
}

function validateProjectionCamera(camera, surfaces) {
  if (camera === undefined) return;
  if (!camera || (camera.depthOfField !== undefined && !inRange(camera.depthOfField, 0, 1)) ||
      !Array.isArray(camera.focusKeys) || camera.focusKeys.length > MAX_SURFACE_KEYS) throw new Error('Invalid projection camera.');
  let last = -1;
  for (const key of camera.focusKeys) {
    const surface = surfaces?.find(surface => surface.id === key?.surfaceId);
    if (!Number.isSafeInteger(key?.frame) || key.frame <= last || !surface ||
        key.frame < surface.startFrame || key.frame >= surface.startFrame + surface.durationFrames) {
      throw new Error('Focus keys must be ordered and fall within the selected surface’s duration.');
    }
    last = key.frame;
  }
}

export function validateProjectionSurfaces(surfaces, light, camera) {
  if (light !== undefined && (!light || !inRange(light.x, -3, 4) || !inRange(light.y, -3, 4) ||
      !inRange(light.z, 0.05, 5) || !inRange(light.intensity, 0, 1))) throw new Error('Invalid projection light.');
  if (surfaces === undefined) {
    validateProjectionCamera(camera, []);
    return;
  }
  if (!Array.isArray(surfaces) || surfaces.length > MAX_SURFACES) throw new Error('A cut can have up to 32 projection surfaces.');
  const ids = new Set();
  for (const surface of surfaces) {
    if (!validName(surface?.id) || ids.has(surface.id) || !validName(surface.name) ||
      !Number.isSafeInteger(surface.startFrame) || surface.startFrame < 0 ||
      !Number.isSafeInteger(surface.durationFrames) || surface.durationFrames < 1 ||
      !Number.isSafeInteger(surface.startFrame + surface.durationFrames)) throw new Error('Invalid projection name, ID, or timing.');
    ids.add(surface.id);
    validateSource(surface.source);
    validatePose(surface);
    if ((surface.surface !== undefined && !['flat', 'curved', 'wall-floor'].includes(surface.surface)) ||
        flags.some(key => surface[key] !== undefined && typeof surface[key] !== 'boolean')) throw new Error('Invalid projection surface settings.');
    if (surface.cornerPin !== undefined && !validCornerPin(surface.cornerPin)) {
      throw new Error('Projection corner pin needs four ordered corners forming a convex quadrilateral.');
    }
    if (surface.keyframes === undefined) continue;
    if (!Array.isArray(surface.keyframes) || surface.keyframes.length > MAX_SURFACE_KEYS) throw new Error('A projection can have up to 120 keyframes.');
    let last = -1;
    for (const point of surface.keyframes) {
      if (!Number.isSafeInteger(point?.frame) || point.frame <= last || point.frame >= surface.durationFrames) {
        throw new Error('Projection keyframes must be ordered and fall within the surface duration.');
      }
      last = point.frame;
      validatePose(point);
    }
  }
  validateProjectionCamera(camera, surfaces);
  for (const surface of surfaces) {
    if (surface.parentSurfaceId === undefined) continue;
    const parent = surfaces.find(item => item.id === surface.parentSurfaceId);
    if (surface.source.type !== 'element' || !surface.breakout || !['capture', 'crop'].includes(parent?.source.type)) {
      throw new Error('A breakout can attach to a capture or crop surface.');
    }
  }
}

export function projectionPose(surface, frame) {
  const pose = { ...projectionDefaults, ...surface };
  const local = frame - surface.startFrame;
  for (const key of projectionPoseKeys) {
    let previousFrame = 0;
    let previousValue = pose[key];
    for (const point of surface.keyframes ?? []) {
      if (point[key] === undefined) continue;
      if (point.frame > local) {
        const fraction = Math.max(0, (local - previousFrame) / (point.frame - previousFrame));
        previousValue += (point[key] - previousValue) * fraction;
        break;
      }
      previousFrame = point.frame;
      previousValue = point[key];
    }
    pose[key] = previousValue;
  }
  return pose;
}

export function activeProjections(cut, time) {
  const frame = projectionFrameAt(time);
  return (cut?.projectionSurfaces ?? []).filter(({ startFrame, durationFrames }) => frame >= startFrame && frame < startFrame + durationFrames)
    .map(surface => projectionPose(surface, frame));
}

export const projectionFrameAt = time => Math.floor(time * FRAME_RATE + 1e-7);

export const projectionVideoId = id => `projection:${id}`;
