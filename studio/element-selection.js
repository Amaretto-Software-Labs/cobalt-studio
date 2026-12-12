// SPDX-License-Identifier: MIT
import { elementAnimationTargets, isDepthAnimation, MAX_DEPTH_TARGETS } from './element-animations.mjs';
import { elementClipFrames } from './cut-timing.mjs';
import { VIDEO_FPS } from './video-clips.mjs';
import { hostCapability } from './host.mjs';
import { MAX_SURFACES } from './projection-surfaces.mjs';

export function elementControls({ cut, capture, editedCapture, currentBeat, beatIndex, shot, timeline,
  playback, editingLocked, history, elementSelection, setElementSelection, inspect, createSurfaceFor }) {
  if (!hostCapability('replayFrames') || !capture?.uiReplaySha256) return;
  const elementScope = cut.id + '/' + currentBeat?.id;
  const activeElementSelection = elementSelection?.scope === elementScope && elementSelection.captureId === capture?.id
    ? elementSelection : null;
  const frames = shot ? elementClipFrames(editedCapture, beatIndex) : null;
  const animations = shot?.elementAnimations ?? [];
  const targets = shot ? currentBeat.elements ?? [] : [];

  function selectElement(id, extend = false) {
    if (!shot || editingLocked) return;
    inspect('element');
    const selected = elementSelectionTargets;
    const selectOnly = selected.includes(id) && selected.length > 1 ? selected : [id];
    const next = extend
      ? (selected.includes(id) ? selected.filter(target => target !== id) : [...selected, id].slice(0, MAX_DEPTH_TARGETS))
      : selectOnly;
    setElementSelection({ scope: elementScope, captureId: capture?.id, target: next.includes(id) ? id : next.at(-1), targets: next,
      animationId: extend ? null : selected.includes(id) ? selectedAnimation?.id : undefined });
    if (frames.count && playback.frame < frames.first) playback.seek(frames.first / VIDEO_FPS);
  }

  function selectElementAnimation(beat, animation) {
    if (editingLocked) return;
    const index = timeline.indexOf(beat);
    if (index < 0) return;
    const { first, count } = elementClipFrames(editedCapture, index);
    inspect('element');
    const targets = elementAnimationTargets(animation);
    setElementSelection({ scope: cut.id + '/' + beat.id, captureId: capture?.id, target: targets[0], targets, animationId: animation.id });
    if (count) {
      const start = first + Math.min(count - 1, animation.startFrame);
      const end = first + Math.min(count, animation.startFrame + animation.durationFrames);
      const depth = isDepthAnimation(animation);
      if ((depth && activeElementSelection?.animationId !== animation.id) ||
          currentBeat !== beat || playback.frame < start || playback.frame >= end) {
        const holdEnd = end - (depth ? animation.returnFrames : 0);
        const holdStart = start + (depth ? animation.liftFrames : 0);
        const previewFrame = Math.max(start, Math.min(end - 1, holdStart + Math.max(0, Math.floor((holdEnd - holdStart - 1) / 2))));
        playback.seek(previewFrame / VIDEO_FPS);
      }
    }
    if (playback.view === 'stage' || (playback.view === 'film' && isDepthAnimation(animation))) playback.setView('split');
  }

  const selectedTargetAnimations = animations.filter(item => elementAnimationTargets(item).includes(activeElementSelection?.target));
  const selectedAnimation = animations.find(item => item.id === activeElementSelection?.animationId) ??
    (activeElementSelection?.targets.length === 1 && activeElementSelection.animationId !== null ? selectedTargetAnimations[0] : undefined);
  const elementSelectionTargets = isDepthAnimation(selectedAnimation)
    ? selectedAnimation.targets : activeElementSelection?.targets ?? [];
  const selectedElement = elementSelectionTargets.includes(activeElementSelection?.target)
    ? activeElementSelection.target : elementSelectionTargets[0];
  return {
    projectTarget: (cut.projectionSurfaces?.length ?? 0) < MAX_SURFACES ? target => {
      const first = frames.first + (target.firstFrame ?? 0);
      const last = frames.first + (target.lastFrame ?? frames.count - 1);
      const start = Math.max(first, Math.min(last, playback.frame));
      createSurfaceFor({ type: 'element', target: target.id }, target.label || target.id, start, last - start + 1);
    } : undefined,
    scope: elementScope, selectedId: selectedElement, animationId: selectedAnimation?.id,
    targets, animations, frames, beat: currentBeat, selection: elementSelectionTargets, animation: selectedAnimation, playheadFrame: playback.frame,
    select: selectElement, selectAnimation: selectElementAnimation, edit: history.editElementAnimation,
  };
}
