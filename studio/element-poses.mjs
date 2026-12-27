// SPDX-License-Identifier: MIT
import { isDepthAnimation } from './element-animations.mjs';

export function elementPoses(animations = [], frame) {
  const poses = new Map();
  for (const animation of animations) {
    if (isDepthAnimation(animation)) continue;
    const { target, preset, startFrame, durationFrames } = animation;
    const elapsed = frame - startFrame;
    if (elapsed < 0 || elapsed >= durationFrames) continue;
    const progress = elapsed / durationFrames;
    const eased = progress * progress * (3 - 2 * progress);
    const pose = poses.get(target) ?? { target };
    if (preset === 'fade-in' || preset === 'slide-up') pose.opacity = (pose.opacity ?? 1) * eased;
    const transform = preset === 'slide-up' ? `translateY(${(1 - eased) * 24}px)`
      : preset === 'pulse' ? `scale(${1 + 0.1 * Math.sin(Math.PI * progress) ** 2})` : '';
    if (transform) pose.transform = [pose.transform, transform].filter(Boolean).join(' ');
    poses.set(target, pose);
  }
  return [...poses.values()];
}
