// SPDX-License-Identifier: MIT
import { useEffect, useMemo, useState } from 'react';
import { captureForCut } from './cut-timing.mjs';
import { usePlayback } from './use-playback.js';
import { useTimelineHistory } from './use-timeline-history.js';
import { useElementUpdates } from './use-element-updates.js';

import { frameSelection, readFrameLink } from './film-navigation.mjs';
import { VIDEO_FPS } from './video-clips.mjs';

function useFrameLink(project, cut, editedCapture, playback, selectPresentation, select) {
  const read = () => globalThis.studioHost?.embedded ? null : readFrameLink(location.hash);
  const [pending, setPending] = useState(read);
  useEffect(() => {
    if (globalThis.studioHost?.embedded) return;
    const change = () => setPending(read());
    window.addEventListener('hashchange', change);
    return () => window.removeEventListener('hashchange', change);
  }, []);
  useEffect(() => {
    if (!project || !pending) return;
    if (!Object.hasOwn(project.cuts, pending.cut)) return setPending(null);
    if (cut?.id !== pending.cut) return selectPresentation(pending.cut);
    setPending(null);
    if (pending.frame >= Math.ceil(playback.duration * VIDEO_FPS - 1e-8)) return;
    const focus = frameSelection(editedCapture, cut, pending.frame);
    playback.pause();
    playback.setView('film');
    playback.seek(pending.frame / VIDEO_FPS);
    select(focus.kind, focus.id);
  }, [pending, project, cut]);
}

function useFilmPreview(cut, editedCapture) {
  const [draftTitle, previewTitle] = useState(null);
  const [draftEffect, previewEffect] = useState(null);
  const filmCut = useMemo(() => {
    if (!cut) return cut;
    if (draftTitle) return { ...cut, titles: cut.titles?.map(title => title.id === draftTitle.id ? draftTitle : title) };
    if (draftEffect) return { ...cut, shots: cut.shots.map(shot =>
      shot.effects?.some(e => e.id === draftEffect.id) ? { ...shot, effects: shot.effects.map(e => e.id === draftEffect.id ? draftEffect : e) } : shot) };
    return cut;
  }, [cut, draftEffect, draftTitle]);
  const playback = usePlayback(editedCapture, filmCut);
  return { playback, draftTitle, previewTitle, draftEffect, previewEffect };
}

export function usePresentation(state, scriptOpen) {
  const [selectedId, setSelectedId] = useState(null);
  const [selection, setSelection] = useState(() => new URLSearchParams(location.search).get('panel') === 'shaders'
    ? { kind: 'settings', id: 'shaders' } : { kind: 'shot' });
  function select(kind, id) {
    setSelection({ kind, id });
  }
  const { project, drafts, status } = state;
  const capture = project?.capture;
  const selected = project && (Object.hasOwn(project.cuts, selectedId) ? selectedId : Object.keys(project.cuts)[0]);
  const cut = drafts[selected]?.cut ?? project?.cuts[selected];
  const editedCapture = useMemo(() => captureForCut(capture, cut), [capture, cut]);
  const [elementSelection, setElementSelection] = useState(null);
  const preview = useFilmPreview(cut, editedCapture);
  const { playback, previewTitle, previewEffect } = preview;
  const busy = state.presentationBusy || Boolean(status.action);
  const editingLocked = state.presentationBusy || (busy && status.action !== 'save');
  const history = useTimelineHistory({ cut, updateCut: state.updateCut, capture, playback, busy: editingLocked || scriptOpen,
    scope: state.reloadCount + '/' + capture?.id, select });
  useElementUpdates(project, state.acceptElementEdit, history.recordEditorialEdit);
  const dirty = Boolean(drafts[selected]);
  const hasDrafts = Object.keys(drafts).length > 0;
  const unsaved = hasDrafts || state.scriptDirty;

  function selectPresentation(id) {
    playback.pause();
    setSelectedId(id);
    select('shot');
    setElementSelection(null);
    previewTitle(null);
    previewEffect(null);
  }


  useFrameLink(project, cut, editedCapture, playback, selectPresentation, select);
  return { selected, capture, cut, editedCapture, selection, select, selectPresentation, history, elementSelection,
    setElementSelection, busy, editingLocked, dirty, hasDrafts, unsaved, ...preview };
}
