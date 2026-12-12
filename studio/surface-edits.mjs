// SPDX-License-Identifier: MIT
import { MAX_SURFACE_KEYS } from './projection-surfaces.mjs';

export function changeSurface(cut, item, patch) {
  const next = patch && { ...item, ...patch };
  const supportsChildren = next && ['capture', 'crop'].includes(next.source.type);
  const surfaces = (cut.projectionSurfaces ?? []).filter(entry => entry.id !== item.id)
    .map(entry => {
      if (!supportsChildren && entry.parentSurfaceId === item.id) entry = { ...entry, parentSurfaceId: undefined };
      if (patch?.followCamera && entry.followCamera) entry = { ...entry, followCamera: false };
      return entry;
    });
  const index = cut.projectionSurfaces?.findIndex(entry => entry.id === item.id) ?? -1;
  if (next) surfaces.splice(index < 0 ? surfaces.length : index, 0, next);
  const timingChanged = next && (next.startFrame !== item.startFrame || next.durationFrames !== item.durationFrames);
  let projectionCamera = cut.projectionCamera;
  if (projectionCamera && (!next || timingChanged)) {
    const other = projectionCamera.focusKeys.filter(key => key.surfaceId !== item.id);
    const delta = next?.durationFrames === item.durationFrames ? next.startFrame - item.startFrame : 0;
    const moved = next ? projectionCamera.focusKeys.filter(key => key.surfaceId === item.id)
      .map(key => ({ ...key, frame: key.frame + delta }))
      .filter(key => key.frame >= next.startFrame && key.frame < next.startFrame + next.durationFrames) : [];
    const focusKeys = new Map([...moved, ...other].map(key => [key.frame, key]));
    projectionCamera = { ...projectionCamera, focusKeys: [...focusKeys.values()].sort((a, b) => a.frame - b.frame) };
  }
  const updated = { ...cut, projectionSurfaces: surfaces.length ? surfaces : undefined, projectionCamera };
  return { updated, next, timingChanged };
}

export function changeSurfaceKey(item, frame, patch) {
  const current = item.keyframes.find(key => key.frame === frame);
  if (!current && item.keyframes.length >= MAX_SURFACE_KEYS) return;
  const keyframes = [...item.keyframes.filter(item => item.frame !== frame), { ...current, ...patch, frame }]
    .sort((a, b) => a.frame - b.frame);
  return { keyframes };
}
