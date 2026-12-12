// SPDX-License-Identifier: MIT
import { ASPECT_RATIOS, validatePublishSettings } from './presentations.mjs';
import { VIDEO_FPS } from './video-clips.mjs';

export const WIDTH = 1280;
export const HEIGHT = 720;
export function frameSize(cut) {
  const ratio = cut.aspectRatio === undefined ? '16:9' : cut.aspectRatio;
  if (!ASPECT_RATIOS.includes(ratio)) throw new Error('Choose a supported aspect ratio.');
  const [horizontal, vertical] = ratio.split(':').map(Number);
  const unit = HEIGHT / Math.min(horizontal, vertical);
  return { width: unit * horizontal, height: unit * vertical };
}

export function outputSize(cut) {
  validatePublishSettings(cut);
  const { width, height } = frameSize(cut);
  const scale = (cut.outputHeight ?? HEIGHT) / HEIGHT;
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}
export const FPS = VIDEO_FPS;
export const MIN_CAMERA_ZOOM = 0.65;
export const MAX_CAMERA_ZOOM = 16;

export const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
export const lerp = (from, to, amount) => from + (to - from) * amount;
export const ease = t => t * t * (3 - 2 * t);
