// SPDX-License-Identifier: MIT
import { useLayoutEffect, useRef, useState } from 'react';
import { snapTime } from './film-clock.mjs';
import { captureForCut } from './composition.mjs';

import { filmDuration, placeVideo, trimVideo, videoPlacement, VIDEO_FPS } from './video-clips.mjs';

function applyTimelineEdit(cut, edit) {
  const { after, before } = edit;
  if (edit.type === 'video') return placeVideo(cut, before, after);
  if (edit.type === 'title') {
    const titles = (cut.titles ?? []).filter(title => title.id !== before?.id);
    if (after) titles.splice(edit.index, 0, after);
    return { ...cut, titles };
  }
  const shots = [...cut.shots];
  const index = shots.findIndex(shot => shot.beatId === edit.beatId);
  if (edit.type === 'effect') {
    const shot = { ...shots[index] };
    const effects = (shot.effects ?? []).filter(effect => effect.id !== (before ?? after).id);
    if (after) effects.splice(edit.index, 0, after);
    if (effects.length) shot.effects = effects;
    else delete shot.effects;
    shots[index] = shot;
  } else if (edit.type === 'move') {
    const [shot] = shots.splice(index, 1);
    shots.splice(after, 0, shot);
  } else {
    shots[index] = { ...shots[index], durationSeconds: after.duration, transitionSeconds: after.transition };
  }
  return { ...cut, shots };
}

const emptyHistory = { entries: [], position: 0 };
const equal = (before, after) => JSON.stringify(before) === JSON.stringify(after);
const textField = 'textarea, input:not([type]), input[type="text"]';

function append(history, entry) {
  const { entries, position } = history;
  const previous = entries[position - 1];
  if (entry.group && previous?.group === entry.group && position === entries.length) {
    return equal(previous.before, entry.after)
      ? { entries: entries.slice(0, -1), position: position - 1 }
      : { entries: [...entries.slice(0, -1), { ...entry, before: previous.before }], position };
  }
  return { entries: [...entries.slice(0, position), entry], position: position + 1 };
}

export function useTimelineHistory({ cut, updateCut, capture, playback, busy, scope, select }) {
  const histories = useRef({ scope, cuts: {} });
  const [, refresh] = useState(0);
  const latestCut = useRef(cut);
  const inputGroup = useRef(null);
  const focused = useRef(null);
  const range = useRef(null);
  useLayoutEffect(() => {
    latestCut.current = cut;
    if (histories.current.scope !== scope) {
      histories.current = { scope, cuts: {} };
      focused.current = null;
      range.current = null;
    }
  }, [scope, cut]);
  const history = histories.current.scope === scope ? histories.current.cuts[cut?.id] ?? emptyHistory : emptyHistory;
  const canUndo = !busy && history.position > 0;
  const canRedo = !busy && history.position < history.entries.length;

  function setHistory(id, next) {
    histories.current.cuts[id] = next;
    refresh(count => count + 1);
  }

  function apply(next, edit, forward) {
    const cut = latestCut.current;
    const presentation = captureForCut(capture, next);
    const beat = presentation?.timeline.find(item => item.id === edit.beatId);
    playback.pause();
    if (edit.type === 'video') {
      const item = forward ? edit.after : edit.before;
      select(item ? 'video' : 'shot', item?.id);
      const targetTime = item?.lane ? item.startFrame / VIDEO_FPS : beat?.start ?? playback.time;
      playback.seek(targetTime, filmDuration(presentation, next));
    } else if (edit.type === 'title') {
      const title = forward ? edit.after : edit.before;
      select(title ? 'title' : 'shot', title?.id);
      if (title && (playback.time < title.startFrame / VIDEO_FPS ||
          playback.time >= (title.startFrame + title.durationFrames) / VIDEO_FPS)) {
        playback.seek(title.startFrame / VIDEO_FPS, filmDuration(presentation, next));
      }
    } else if (edit.type === 'effect') {
      const effect = forward ? edit.after : edit.before;
      select(effect ? 'effect' : 'shot', effect?.id);
      if (effect && beat) {
        const length = beat.end - beat.start;
        if (playback.time < beat.start + effect.from * length || playback.time >= beat.start + effect.to * length) {
          playback.seek(beat.start + (effect.from + effect.to) / 2 * length);
        }
      }
    } else if ((edit.type === 'move' || edit.type === 'resize') && beat) {
      const oldBeat = captureForCut(capture, cut)?.timeline.find(item => item.id === edit.beatId);
      playback.seek(beat.start + Math.max(0, Math.min(playback.time - (oldBeat?.start ?? beat.start), (beat.end - beat.start) / 2)));
    } else if (edit.type === 'shot' && beat && (playback.time < beat.start || playback.time >= beat.end)) {
      playback.seek((beat.start + beat.end) / 2);
    }
    latestCut.current = next;
    updateCut(next);
  }

  // Store the cut as edited, including fields the server returns on the next save.
  function record(next, edit, group = inputGroup.current) {
    const before = latestCut.current;
    if (busy || !before || next.id !== before.id || equal(before, next)) return;
    apply(next, edit, true);
    setHistory(next.id, append(histories.current.cuts[next.id] ?? emptyHistory, { before, after: next, edit, group }));
  }

  function editCut(next, group) {
    record(next, { type: 'cut' }, group);
  }

  function editShot(beatId, patch, group) {
    const cut = latestCut.current;
    if (!cut) return;
    record({ ...cut, shots: cut.shots.map(shot => shot.beatId === beatId ? { ...shot, ...patch } : shot) },
      { type: 'shot', beatId }, group);
  }

  function recordEdit(edit, group) {
    record(applyTimelineEdit(latestCut.current, edit), edit, group);
  }
  function commit({ beat, length, to }) {
    if (busy) return;
    const cut = latestCut.current;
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
      const after = { duration: length, transition: shot.transitionSeconds > length ? length : shot.transitionSeconds };
      edit = { type: 'resize', beatId: beat.id, after };
    } else {
      if (to === index) return;
      edit = { type: 'move', beatId: beat.id, after: to };
    }
    recordEdit(edit);
  }
  function editVideo(before, after) {
    if (busy || equal(before, after)) return;
    const edit = { type: 'video', beatId: (before ?? after).id, before, after };
    recordEdit(edit);
  }
  function editEffect(beat, before, after, group) {
    if (busy || !beat || equal(before, after)) return;
    const effects = latestCut.current.shots.find(shot => shot.beatId === beat.id)?.effects ?? [];
    const index = before ? effects.findIndex(e => e.id === before.id) : effects.length;
    if (index < 0) return;
    const edit = { type: 'effect', beatId: beat.id, index, before, after };
    recordEdit(edit, group);
  }
  function editTitle(before, after, group) {
    if (busy || equal(before, after)) return;
    if (before && after && before.startFrame !== after.startFrame && equal(before.anchor, after.anchor)) {
      const { anchor, ...free } = after;
      const startFrame = snapTime(latestCut.current.clock, free.startFrame);
      const others = latestCut.current.titles ?? [];
      after = { ...free, startFrame };
      if (others.some(t => t.id !== after.id && t.lane === after.lane && t.startFrame < startFrame + after.durationFrames &&
          t.startFrame + t.durationFrames > startFrame)) after = free;
    }
    const titles = latestCut.current.titles ?? [];
    const index = before ? titles.findIndex(title => title.id === before.id) : titles.length;
    if (index < 0) return;
    const edit = { type: 'title', before, after, index };
    recordEdit(edit, group);
  }
  function editElementAnimation(beat, before, after, group) {
    const shot = latestCut.current?.shots.find(item => item.beatId === beat.id);
    if (!shot) return;
    const animations = [...(shot.elementAnimations ?? [])];
    if (before) {
      const index = animations.findIndex(item => item.id === before.id);
      if (index < 0) return;
      animations.splice(index, 1, ...(after ? [after] : []));
    } else {
      animations.push(after);
    }
    const { elementAnimations, ...rest } = shot;
    const updated = animations.length ? { ...rest, elementAnimations: animations } : rest;
    record({ ...latestCut.current, shots: latestCut.current.shots.map(item => item === shot ? updated : item) },
      { type: 'shot', beatId: beat.id }, group);
  }

  function recordEditorialEdit({ before, after }) {
    if (histories.current.scope !== scope) return;
    for (const [id, updated] of Object.entries(after)) {
      if (!before[id] || equal(before[id], updated)) continue;
      setHistory(id, append(histories.current.cuts[id] ?? emptyHistory, {
        before: before[id], after: updated, edit: { type: 'cut' },
      }));
    }
  }

  function step(forward) {
    if (busy || histories.current.scope !== scope) return false;
    const id = latestCut.current?.id;
    const current = histories.current.cuts[id] ?? emptyHistory;
    const entry = current.entries[current.position - (forward ? 0 : 1)];
    if (!entry) return false;
    focused.current = null;
    range.current = null;
    apply(forward ? entry.after : entry.before, entry.edit, forward);
    setHistory(id, { ...current, position: current.position + (forward ? 1 : -1) });
    return true;
  }

  useLayoutEffect(() => {
    function startRange(event) {
      range.current = event.target.matches?.('.inspector input[type="range"]') && event.button === 0
        ? { target: event.target, pointerId: event.pointerId, group: Symbol() } : null;
    }
    function endRange(event) {
      if (range.current?.pointerId === event.pointerId) range.current = null;
    }
    function clearFocus() {
      focused.current = null;
    }
    function groupInput(event) {
      const field = event.target;
      if (!field.closest?.('.inspector')) return;
      if (field.matches(textField)) {
        if (focused.current?.target !== field) focused.current = { target: field, group: Symbol() };
        inputGroup.current = focused.current.group;
      } else if (range.current?.target === field) {
        inputGroup.current = range.current.group;
      }
    }
    function clearInput() {
      inputGroup.current = null;
    }
    document.addEventListener('pointerdown', startRange, true);
    document.addEventListener('pointerup', endRange);
    document.addEventListener('pointercancel', endRange);
    document.addEventListener('focusout', clearFocus, true);
    // React handles the input between document capture and window bubbling.
    document.addEventListener('input', groupInput, true);
    window.addEventListener('input', clearInput);
    return () => {
      document.removeEventListener('pointerdown', startRange, true);
      document.removeEventListener('pointerup', endRange);
      document.removeEventListener('pointercancel', endRange);
      document.removeEventListener('focusout', clearFocus, true);
      document.removeEventListener('input', groupInput, true);
      window.removeEventListener('input', clearInput);
    };
  }, []);

  useLayoutEffect(() => {
    function keyboard(event) {
      if (event.defaultPrevented || event.isComposing || event.altKey || !(event.metaKey || event.ctrlKey) ||
          event.target.closest?.('dialog, [contenteditable]')) return;
      const key = event.key.toLowerCase();
      if (key !== 'z' && (key !== 'y' || !event.ctrlKey || event.shiftKey)) return;
      const field = event.target.closest?.('textarea, select, input:not([type="range"])');
      if (field && !(field.matches(textField) && field.closest('.inspector'))) return;
      if (step(key === 'y' || event.shiftKey) || field) event.preventDefault();
    }
    window.addEventListener('keydown', keyboard);
    return () => window.removeEventListener('keydown', keyboard);
  });
  return { commit, editCut, editShot, editEffect, editVideo, editTitle, editElementAnimation, recordEditorialEdit,
    undo: () => { step(false); }, redo: () => { step(true); }, canUndo, canRedo };
}
