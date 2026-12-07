// SPDX-License-Identifier: MIT
import { useLayoutEffect, useState } from 'react';
import { captureForCut } from './composition.mjs';

import { filmDuration, placeVideo, trimVideo, videoPlacement, VIDEO_FPS } from './video-clips.mjs';

function applyEdit(cut, edit, forward) {
  const target = forward ? edit.after : edit.before;
  const previous = forward ? edit.before : edit.after;
  if (edit.type === 'video') return placeVideo(cut, previous, target);
  if (edit.type === 'title') {
    const titles = (cut.titles ?? []).filter(title => title.id !== previous?.id);
    if (target) titles.splice(edit.index, 0, target);
    return { ...cut, titles };
  }
  if (edit.type === 'text') {
    const next = { ...cut, ...target.settings };
    if (target.shots) next.shots = cut.shots.map(shot => ({ ...shot, ...target.shots[shot.beatId] }));
    return next;
  }
  const shots = [...cut.shots];
  const index = shots.findIndex(shot => shot.beatId === edit.beatId);
  if (edit.type === 'effect') {
    const shot = { ...shots[index] };
    const effects = (shot.effects ?? []).filter(e => e.id !== (edit.before ?? edit.after).id);
    if (target) effects.splice(edit.index, 0, target);
    if (effects.length) shot.effects = effects;
    else delete shot.effects;
    shots[index] = shot;
  } else if (edit.type === 'move') {
    const [shot] = shots.splice(index, 1);
    shots.splice(target, 0, shot);
  } else {
    const shot = { ...shots[index], durationSeconds: target.duration };
    if (target.duration === undefined) delete shot.durationSeconds;
    // Restore a transition shortened by the trim, preserving subsequent inspector edits.
    if (previous.transition !== target.transition && shot.transitionSeconds === previous.transition) {
      shot.transitionSeconds = target.transition;
    }
    const limit = target.duration ?? target.length;
    if (shot.transitionSeconds > limit) shot.transitionSeconds = limit;
    shots[index] = shot;
  }
  return { ...cut, shots };
}

export function useTimelineHistory({ cut, updateCut, capture, playback, busy, scope, selectEffectId, selectVideoId, selectTitleId }) {
  const [cuts, setCuts] = useState({});
  useLayoutEffect(() => setCuts({}), [scope]);
  const history = cuts[cut?.id] ?? { entries: [], position: 0 };
  const canUndo = !busy && history.position > 0;
  const canRedo = !busy && history.position < history.entries.length;

  function apply(edit, forward, nextHistory) {
    const next = applyEdit(cut, edit, forward);
    const presentation = captureForCut(capture, next);
    const beat = presentation?.timeline.find(item => item.id === edit.beatId);
    const oldBeat = captureForCut(capture, cut)?.timeline.find(item => item.id === edit.beatId);
    playback.pause();
    if (edit.type === 'video') {
      const item = forward ? edit.after : edit.before;
      selectVideoId(item?.id);
      const targetTime = item?.lane ? item.startFrame / VIDEO_FPS : beat?.start ?? playback.time;
      playback.seek(targetTime, filmDuration(presentation, next));
      selectTitleId(null);
    } else if (edit.type === 'title') {
      const title = forward ? edit.after : edit.before;
      selectTitleId(title?.id);
      if (title && (playback.time < title.startFrame / VIDEO_FPS ||
          playback.time >= (title.startFrame + title.durationFrames) / VIDEO_FPS)) {
        playback.seek(title.startFrame / VIDEO_FPS, filmDuration(presentation, next));
      }
    } else if (edit.type === 'effect') {
      selectTitleId(null);
      const effect = forward ? edit.after : edit.before;
      selectEffectId(effect?.id);
      if (effect) {
        const length = beat.end - beat.start;
        if (playback.time < beat.start + effect.from * length || playback.time >= beat.start + effect.to * length) {
          playback.seek(beat.start + (effect.from + effect.to) / 2 * length);
        }
      }
    } else if (edit.type === 'move' || edit.type === 'resize') {
      playback.seek(beat.start + Math.max(0, Math.min(playback.time - oldBeat.start, (beat.end - beat.start) / 2)));
    }
    updateCut(next);
    setCuts(current => ({ ...current, [cut.id]: nextHistory }));
  }
  function commit({ beat, length, to }) {
    if (busy) return;
    const index = cut.shots.findIndex(shot => shot.beatId === beat.id);
    let edit;
    if (length !== undefined) {
      const currentLength = beat.end - beat.start;
      if (Math.abs(length - currentLength) < 1e-8) return;
      const shot = cut.shots[index];
      if (shot.video) {
        const previous = videoPlacement(cut, beat.id);
        editVideo(previous, { ...previous, video: trimVideo(shot.video, shot.video.inFrame, shot.video.inFrame + Math.round(length * VIDEO_FPS)) });
        return;
      }
      const before = { duration: shot.durationSeconds, length: currentLength, transition: shot.transitionSeconds };
      const after = { duration: length, transition: shot.transitionSeconds > length ? length : shot.transitionSeconds };
      edit = { type: 'resize', beatId: beat.id, before, after };
    } else {
      if (to === index) return;
      edit = { type: 'move', beatId: beat.id, before: index, after: to };
    }
    apply(edit, true, { entries: [...history.entries.slice(0, history.position), edit], position: history.position + 1 });
  }
  function editVideo(before, after) {
    if (busy || JSON.stringify(before) === JSON.stringify(after)) return;
    const edit = { type: 'video', beatId: (before ?? after).id, before, after };
    apply(edit, true, { entries: [...history.entries.slice(0, history.position), edit], position: history.position + 1 });
  }
  function editEffect(beat, before, after) {
    if (busy || JSON.stringify(before) === JSON.stringify(after)) return;
    const effects = cut.shots.find(shot => shot.beatId === beat.id).effects ?? [];
    const index = before ? effects.findIndex(e => e.id === before.id) : effects.length;
    if (index < 0) return;
    const edit = { type: 'effect', beatId: beat.id, index, before, after };
    apply(edit, true, { entries: [...history.entries.slice(0, history.position), edit], position: history.position + 1 });
  }
  function append(history, edit) {
    return { entries: [...history.entries.slice(0, history.position), edit], position: history.position + 1 };
  }
  function editTitle(before, after) {
    if (busy || JSON.stringify(before) === JSON.stringify(after)) return;
    const titles = cut.titles ?? [];
    const index = before ? titles.findIndex(title => title.id === before.id) : titles.length;
    if (index < 0) return;
    const edit = { type: 'title', before, after, index };
    apply(edit, true, append(history, edit));
  }
  function editText(before, after) {
    if (busy || JSON.stringify(before) === JSON.stringify(after)) return;
    const edit = { type: 'text', before, after };
    apply(edit, true, append(history, edit));
  }
  function recordEditorialEdit({ before, after }) {
    function fields(cut) {
      return {
        settings: { backgroundShader: cut.backgroundShader, titles: cut.titles, subtitles: cut.subtitles, captionStyle: cut.captionStyle, pictureStartFrame: cut.pictureStartFrame },
        shots: Object.fromEntries(cut.shots.map(shot => [shot.beatId, {
          caption: shot.caption, captionStyle: shot.captionStyle,
        }])),
      };
    }
    setCuts(current => {
      const next = { ...current };
      for (const [id, updated] of Object.entries(after)) {
        if (!before[id]) continue;
        const previous = fields(before[id]);
        const target = fields(updated);
        if (JSON.stringify(previous) === JSON.stringify(target)) continue;
        next[id] = append(current[id] ?? { entries: [], position: 0 }, { type: 'text', before: previous, after: target });
      }
      return next;
    });
  }
  function undo() {
    if (canUndo) apply(history.entries[history.position - 1], false, { ...history, position: history.position - 1 });
  }
  function redo() {
    if (canRedo) apply(history.entries[history.position], true, { ...history, position: history.position + 1 });
  }
  useLayoutEffect(() => {
    function keyboard(event) {
      if (event.defaultPrevented || event.isComposing || event.altKey || !(event.metaKey || event.ctrlKey) ||
          event.key.toLowerCase() !== 'z' || event.target.closest?.('dialog, textarea, select, [contenteditable], input:not([type="range"])')) return;
      if (event.shiftKey ? !canRedo : !canUndo) return;
      event.preventDefault();
      if (event.shiftKey) redo();
      else undo();
    }
    window.addEventListener('keydown', keyboard);
    return () => window.removeEventListener('keydown', keyboard);
  });
  return { commit, editEffect, editVideo, editTitle, editText, recordEditorialEdit, undo, redo, canUndo, canRedo };
}
