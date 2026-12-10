// SPDX-License-Identifier: MIT
export const MAX_ELEMENT_ANIMATIONS = 100;
export const MAX_DEPTH_TARGETS = 6;
export const FLAT_ELEMENT_PRESETS = Object.freeze(['fade-in', 'slide-up', 'pulse']);
export const DEPTH_ELEMENT_PRESETS = Object.freeze(['lift', 'explode']);
export const ELEMENT_ANIMATION_PRESETS = Object.freeze([...FLAT_ELEMENT_PRESETS, ...DEPTH_ELEMENT_PRESETS]);

const commonFields = ['id', 'preset', 'startFrame', 'durationFrames'];
const flatFields = new Set([...commonFields, 'target']);
const depthFields = new Set([...commonFields, 'targets', 'depth', 'liftFrames', 'returnFrames']);

export function isElementId(id) {
  return typeof id === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/.test(id);
}

export function isDepthAnimation(animation) {
  return DEPTH_ELEMENT_PRESETS.includes(animation?.preset);
}

export function elementAnimationTargets(animation) {
  return isDepthAnimation(animation) ? animation.targets : [animation.target];
}

function validFrame(frame) {
  return Number.isSafeInteger(frame) && frame >= 0;
}

function validateDepthAnimation({ preset, targets, depth, liftFrames, returnFrames, durationFrames }) {
  const minimum = preset === 'explode' ? 2 : 1;
  if (!Array.isArray(targets) || targets.length < minimum || targets.length > MAX_DEPTH_TARGETS ||
      !targets.every(isElementId) || new Set(targets).size !== targets.length) {
    throw new Error(`${preset === 'explode' ? 'Explode' : 'Lift'} requires ${minimum} to ${MAX_DEPTH_TARGETS} distinct captured element IDs in order.`);
  }
  if (!Number.isFinite(depth) || depth < 0 || depth > 1) {
    throw new Error('Element animation depth must be between 0 and 1.');
  }
  if (!validFrame(liftFrames) || !validFrame(returnFrames) || liftFrames + returnFrames > durationFrames) {
    throw new Error('Lift and return frames must be nonnegative and fit inside the animation duration.');
  }
}

export function validateElementAnimations(animations, elements) {
  if (animations === undefined) return;
  if (!Array.isArray(animations) || animations.length > MAX_ELEMENT_ANIMATIONS) {
    throw new Error('Provide at most 100 element animations per clip.');
  }
  const ids = new Set();
  const captured = elements === undefined ? null : new Set(elements.map(element => element.id));
  for (const animation of animations) {
    const depth = isDepthAnimation(animation);
    const fields = depth ? depthFields : flatFields;
    if (!animation || typeof animation !== 'object' || Array.isArray(animation) ||
        Object.keys(animation).some(key => !fields.has(key)) ||
        !isElementId(animation.id) || ids.has(animation.id) ||
        !ELEMENT_ANIMATION_PRESETS.includes(animation.preset) ||
        !validFrame(animation.startFrame) || !validFrame(animation.durationFrames) || animation.durationFrames < 1 ||
        !Number.isSafeInteger(animation.startFrame + animation.durationFrames)) {
      throw new Error('Invalid element animation. Give it a unique ID, preset, nonnegative start frame and positive duration.');
    }
    if (depth) validateDepthAnimation(animation);
    else if (!isElementId(animation.target)) throw new Error('Give the element animation a captured target ID.');
    for (const target of elementAnimationTargets(animation)) {
      if (captured && !captured.has(target)) {
        throw new Error(`Element ${target} was not captured in this clip. Discover the clip’s available elements before adding an animation.`);
      }
    }
    ids.add(animation.id);
  }
}

export function validateElementAnimationTiming(animations, previous, clipId, durationFrames) {
  const existing = new Map((previous ?? []).map(animation => [animation.id, animation]));
  for (const animation of animations) {
    const { id, startFrame, durationFrames: length } = animation;
    const prior = existing.get(id);
    if (prior?.startFrame === startFrame && prior.durationFrames === length) {
      const currentTargets = elementAnimationTargets(animation);
      const oldTargets = elementAnimationTargets(prior);
      if (currentTargets.length === oldTargets.length && currentTargets.every((target, index) => target === oldTargets[index])) continue;
    }
    if (startFrame + length > durationFrames) {
      throw new Error(`Animation ${id} on clip ${clipId} ends at frame ${startFrame + length}. The clip has ${durationFrames} frames. Choose a start and duration that fit inside the clip.`);
    }
  }
}
