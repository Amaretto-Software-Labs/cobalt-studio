// SPDX-License-Identifier: MIT
import { captureForCut, elementClipFrames, FPS } from './composition.mjs';
import { ELEMENT_ANIMATION_PRESETS } from './element-animations.mjs';

export function getElementCut(project, cutId) {
  const id = cutId ?? Object.keys(project.cuts)[0];
  if (!Object.hasOwn(project.cuts, id)) throw new Error('Unknown presentation: ' + id);
  return project.cuts[id];
}

export function requireEditableCapture(project) {
  if (!project.capture?.uiReplaySha256) throw new Error('Record an editable UI take to discover and animate named elements.');
  return project.capture;
}

export function discoverElements(project, { cut: cutId, clip, query } = {}) {
  const capture = requireEditableCapture(project);
  const cut = getElementCut(project, cutId);
  const presentation = captureForCut(capture, cut);
  const { timeline } = presentation;
  if (clip && !timeline.some(beat => beat.id === clip && !beat.video)) throw new Error('Unknown recorded clip: ' + clip);
  const search = query?.trim().toLowerCase();
  const clips = [];
  for (const [index, beat] of timeline.entries()) {
    if (beat.video || (clip && beat.id !== clip)) continue;
    const elements = (beat.elements ?? []).filter(({ id, label }) => !search ||
      id.toLowerCase().includes(search) || label.toLowerCase().includes(search));
    if (search && !elements.length) continue;
    const shot = cut.shots.find(shot => shot.beatId === beat.id);
    const { count, actionFrame } = elementClipFrames(presentation, index);
    clips.push({ id: beat.id, caption: shot.caption, durationFrames: count, actionFrame,
      elements, animations: shot.elementAnimations ?? [] });
  }
  return { captureId: capture.id, cut: cut.id, fps: FPS, presets: ELEMENT_ANIMATION_PRESETS, clips };
}

export function elementPromptCatalog({ clips }, instruction) {
  const tokens = value => value.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  const terms = new Set(typeof instruction === 'string' ? tokens(instruction) : []);
  const named = new Map();
  const scoped = clips.map(({ id, durationFrames, actionFrame, elements }) => ({ id, durationFrames, actionFrame,
    targets: elements.map(({ id, label, firstFrame, lastFrame }) => {
      const key = JSON.stringify([id, label]);
      if (!named.has(key)) {
        named.set(key, { name: [id, label], matches: new Set(tokens(`${id} ${label}`).filter(term => terms.has(term))).size });
      }
      return { key, firstFrame, lastFrame };
    }) }));
  const relevant = [...named.entries()].sort(([, left], [, right]) => right.matches - left.matches).slice(0, 256);
  const references = new Map(relevant.map(([key], index) => [key, index]));
  let truncated = false;
  const result = [];
  for (const { id, durationFrames, actionFrame, targets } of scoped) {
    const selected = targets.filter(target => references.has(target.key))
      .sort((left, right) => references.get(left.key) - references.get(right.key)).slice(0, 16);
    if (selected.length < targets.length) truncated = true;
    if (!selected.length) continue;
    result.push({ id, durationFrames, actionFrame, targets: selected.map(({ key, firstFrame, lastFrame }) => {
      const ref = references.get(key);
      return firstFrame === undefined || lastFrame === undefined ? [ref] : [ref, firstFrame, lastFrame];
    }) });
  }
  return { names: relevant.map(([, { name }]) => name), clips: result, truncated };
}
