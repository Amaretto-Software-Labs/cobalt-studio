// SPDX-License-Identifier: MIT
export const MAX_ELEMENT_ANIMATIONS = 100;
export const ELEMENT_ANIMATION_PRESETS = Object.freeze(['fade-in', 'slide-up', 'pulse']);

export function isElementId(id) {
  return typeof id === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/.test(id);
}

export function validateElementAnimations(animations, elements) {
  if (animations === undefined) return;
  if (!Array.isArray(animations) || animations.length > MAX_ELEMENT_ANIMATIONS) {
    throw new Error('Provide at most 100 element animations per clip.');
  }
  const ids = new Set();
  const targets = elements === undefined ? null : new Set(elements.map(element => element.id));
  for (const animation of animations) {
    if (!animation || typeof animation !== 'object' || Array.isArray(animation) ||
        Object.keys(animation).some(key => !['id', 'target', 'preset', 'startFrame', 'durationFrames'].includes(key)) ||
        !isElementId(animation.id) || ids.has(animation.id) || !isElementId(animation.target) ||
        !ELEMENT_ANIMATION_PRESETS.includes(animation.preset) ||
        !Number.isSafeInteger(animation.startFrame) || animation.startFrame < 0 ||
        !Number.isSafeInteger(animation.durationFrames) || animation.durationFrames < 1 ||
        !Number.isSafeInteger(animation.startFrame + animation.durationFrames)) {
      throw new Error('Invalid element animation. Give it a unique ID, target, preset, nonnegative start frame and positive duration.');
    }
    if (targets && !targets.has(animation.target)) {
      throw new Error(`Element ${animation.target} was not captured in this clip. Discover the clip’s available elements before adding an animation.`);
    }
    ids.add(animation.id);
  }
}

export function validateElementAnimationTiming(animations, previous, clipId, durationFrames) {
  const existing = new Map((previous ?? []).map(animation => [animation.id, animation]));
  for (const { id, target, startFrame, durationFrames: length } of animations) {
    const prior = existing.get(id);
    if (prior?.target === target && prior.startFrame === startFrame && prior.durationFrames === length) continue;
    if (startFrame + length > durationFrames) {
      throw new Error(`Animation ${id} on clip ${clipId} ends at frame ${startFrame + length}. The clip has ${durationFrames} frames. Choose a start and duration that fit inside the clip.`);
    }
  }
}
