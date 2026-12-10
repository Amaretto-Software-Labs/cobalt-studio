// SPDX-License-Identifier: MIT
import { isDepthAnimation, MAX_DEPTH_TARGETS } from './element-animations.mjs';

export const ELEMENT_LIFT_HEIGHT = 180;
let shadowCanvas;

export function elementShadow(depth) {
  return { x: 0.1 * depth, y: 0.14 * depth, blur: 0.027 * depth, opacity: 0.50 * Math.sqrt(depth) };
}

export function elementShadowMask(image, bounds, blurInSourcePixels) {
  const scale = Math.min(2, 1024 / Math.max(bounds.width, bounds.height));
  const blur = blurInSourcePixels * scale;
  const padding = Math.ceil(3 * blur);
  const width = bounds.width * scale;
  const height = bounds.height * scale;
  shadowCanvas ??= document.createElement('canvas');
  shadowCanvas.width = Math.ceil(width + padding * 2);
  shadowCanvas.height = Math.ceil(height + padding * 2);
  const ctx = shadowCanvas.getContext('2d');
  ctx.filter = `blur(${blur}px)`;
  ctx.drawImage(image, padding, padding, width, height);
  ctx.filter = 'none';
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, shadowCanvas.width, shadowCanvas.height);
  return { image: shadowCanvas, bounds: {
    x: bounds.x - padding / scale, y: bounds.y - padding / scale,
    width: shadowCanvas.width / scale, height: shadowCanvas.height / scale,
  } };
}

const smooth = progress => progress * progress * (3 - 2 * progress);

export function elementDepths(animations = [], frame) {
  const depths = new Map();
  for (const animation of animations) {
    if (!isDepthAnimation(animation)) continue;
    const { preset, targets, startFrame, durationFrames, liftFrames, returnFrames, depth } = animation;
    const elapsed = frame - startFrame;
    if (elapsed < 0 || elapsed >= durationFrames) continue;
    const remaining = durationFrames - elapsed;
    const weight = elapsed < liftFrames ? smooth(elapsed / liftFrames)
      : remaining < returnFrames ? smooth(remaining / returnFrames) : 1;
    for (const [index, target] of targets.entries()) {
      const current = depth * weight * (preset === 'explode' ? (index + 1) / MAX_DEPTH_TARGETS : 1);
      if (current > 0) depths.set(target, Math.max(current, depths.get(target) ?? 0));
    }
  }
  return depths;
}
