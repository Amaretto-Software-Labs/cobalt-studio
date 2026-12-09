// SPDX-License-Identifier: MIT
import { MIN_CAMERA_ZOOM, MAX_CAMERA_ZOOM } from './composition.mjs';

export const defaultView = { yaw: 0, pitch: 0, panX: 0, panY: 0, zoom: 1.35 };

export const initialAzimuth = Math.atan2(4.1, 6.7);

export const stageViews = {
  Perspective: defaultView,
  Front: { ...defaultView, yaw: -initialAzimuth, pitch: -0.28 },
  Side: { ...defaultView, yaw: Math.PI / 2 - initialAzimuth, pitch: -0.28 },
  Overhead: { ...defaultView, yaw: -initialAzimuth, pitch: 1.18 },
};

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

// Deltas are fractions of the viewport, so a drag works at any display size.
export function moveView(view, mode, dx, dy) {
  if (mode === 'pan') {
    return { ...view, panX: clamp(view.panX + dx * 1000, -500, 500), panY: clamp(view.panY + dy * 562, -281, 281) };
  }
  return { ...view, yaw: view.yaw - dx * Math.PI * 2, pitch: clamp(view.pitch + dy * Math.PI, -0.28, 1.18) };
}

export function moveCamera(shot, mode, dx, dy) {
  if (mode === 'pan') {
    return { focusX: clamp(shot.focusX + dx, 0, 1), focusY: clamp(shot.focusY + dy, 0, 1) };
  }
  return { tiltX: clamp(shot.tiltX + dy * 110, -55, 55), tiltY: clamp(shot.tiltY + dx * 110, -55, 55) };
}

export function zoomBy(current, factor, camera) {
  return clamp(current * factor, camera ? MIN_CAMERA_ZOOM : 0.5, camera ? MAX_CAMERA_ZOOM : 2.5);
}
