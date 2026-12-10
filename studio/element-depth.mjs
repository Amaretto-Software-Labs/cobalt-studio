// SPDX-License-Identifier: MIT
import { isDepthAnimation, MAX_DEPTH_TARGETS } from './element-animations.mjs';

export const ELEMENT_LIFT_HEIGHT = 180;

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
