// SPDX-License-Identifier: MIT
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Circle, FileCode2, Folders, LoaderCircle, Redo2, RotateCw, Save, Undo2 } from 'lucide-react';
import { sameRecording, withCutEditorial } from './script-editorial.mjs';
import { useConfirmation } from './confirmation-dialog.jsx';
import { ScriptDialog } from './script-dialog.jsx';
import { ScriptPanel } from './script-panel.jsx';
import { elementAnimationTargets, isDepthAnimation, MAX_DEPTH_TARGETS } from './element-animations.mjs';
import { captureForCut, elementClipFrames } from './composition.mjs';
import { clipFrames, filmDuration, videoPlacement, VIDEO_FPS } from './video-clips.mjs';
import { AudioImport, AudioInspector } from './audio-editor.jsx';
import { ProjectionInspector, surfaceAxes } from './projection-inspector.jsx';
import { defaultProjectionSurface } from './projection-surfaces.mjs';
import './projection-editor.css';
import { VideoImport } from './video-import.jsx';
import { VideoInspector } from './video-editor.jsx';
import { placeTitle } from './text-track.jsx';
import { defaultTextStyle } from './text-layers.mjs';
import { SubtitleInspector, TitleInspector } from './text-inspector.jsx';
import { CutInspector, Inspector } from './inspector.jsx';
import { Preview } from './preview.jsx';
import { useElementUpdates } from './use-element-updates.js';
import { useTimelineHistory } from './use-timeline-history.js';
import { usePlayback } from './use-playback.js';
import { hostCapability, useHostCapability } from './host.mjs';
import { beatAt, parseStoryboard, useProject } from './project.js';
import { BeatList, Timeline } from './timeline.jsx';
import { usePanelLayout, Workbench } from './workbench.jsx';
import { ThemePicker } from './theme-picker.jsx';
import { ActionMenu } from './action-menu.jsx';
import { StudioStatusBar } from './status-bar.jsx';
import { Presentations } from './presentations.jsx';
import { EditorPanel, PublishPanel } from './publish-panel.jsx';
import './styles.css';
export { editHostedPresentations } from './host-presentations.mjs';
export { reuseHostedTake } from './host-reuse-take.mjs';

function scriptTitle(script, savedTitle) {
  try {
    const title = parseStoryboard(script).title;
    return typeof title === 'string' && title.trim() ? title : savedTitle;
  } catch {
    return savedTitle;
  }
}

function Header({ busy, record, edit, save, canSave, history, openProjects, accountMount }) {
  return (
    <header className="header">
      <div className="brand">
        <svg className="brand-mark" aria-hidden="true" width="32" height="32" viewBox="0 0 64 64" fill="none">
          <path d="M40 10H22C15.3726 10 10 15.3726 10 22V42C10 48.6274 15.3726 54 22 54H40L32 42H24C22.8954 42 22 41.1046 22 40V24C22 22.8954 22.8954 22 24 22H32L40 10Z" fill="currentColor"/>
          <path d="M41 21L56 32L41 43V21Z" fill="#1268E3"/>
        </svg>
        <span className="brand-name">Cobalt Studio</span>
      </div>
      <span className="header-divider" aria-hidden="true" />
      <div className="header-actions" role="group" aria-label="Project actions">
        <ActionMenu label="File" disabled={busy && !history && !openProjects} items={[
          ...(openProjects ? [{ label: 'Projects', icon: Folders, onSelect: openProjects, disabled: busy && Boolean(history) }] : []),
          { label: 'Edit script…', icon: FileCode2, onSelect: edit, disabled: busy },
          { label: 'Save now', icon: Save, onSelect: save, disabled: busy || !canSave },
        ]} />
        <div className="header-history">
          <button type="button" className="quiet-button" disabled={!history?.canUndo} onClick={history?.undo}
            aria-label="Undo edit" aria-keyshortcuts="Meta+Z Control+Z" title="Undo edit (⌘Z / Ctrl+Z)"><Undo2 size={15} /></button>
          <button type="button" className="quiet-button" disabled={!history?.canRedo} onClick={history?.redo}
            aria-label="Redo edit" aria-keyshortcuts="Meta+Shift+Z Control+Shift+Z Control+Y" title="Redo edit (⌘⇧Z / Ctrl+Shift+Z / Ctrl+Y)"><Redo2 size={15} /></button>
        </div>
        <span className="header-divider" aria-hidden="true" />
        <button type="button" className="button record-button" aria-label="Record demo" title="Record demo" onClick={record} disabled={busy}><Circle size={10} fill="currentColor" /><span>Record demo</span></button>
      </div>
      <div className="header-utilities">
        <ThemePicker />
        {accountMount && <div className="header-account" ref={accountMount} />}
      </div>
    </header>
  );
}

export function App() {
  const [confirm, confirmation] = useConfirmation();
  const state = useProject();
  const host = globalThis.studioHost;
  const externalAgent = useHostCapability('agentHandoff') && host?.externalAgent;
  const layout = usePanelLayout(hostCapability('localAgent') || Boolean(externalAgent));
  const [selectedId, setSelectedId] = useState(null);
  const [cutSettings, setCutSettings] = useState(() => new URLSearchParams(location.search).get('panel') === 'shaders' ? 'shaders' : false);
  const [videoOpen, setVideoOpen] = useState(false);
  const [surfaceId, setSurfaceId] = useState(null);
  const [videoId, setVideoId] = useState(null);
  const [audioOpen, setAudioOpen] = useState(false);
  const [audioId, setAudioId] = useState(null);
  const [scriptOpen, setScriptOpen] = useState(false);
  const { project, drafts, status } = state;
  const projectTitle = project?.scriptDraft?.title ?? project?.storyboard.title;
  const titleInEditor = useMemo(() => scriptTitle(state.script, projectTitle), [state.script, projectTitle]);
  const capture = project?.capture;
  const selected = project && (Object.hasOwn(project.cuts, selectedId) ? selectedId : Object.keys(project.cuts)[0]);
  const cut = drafts[selected]?.cut ?? project?.cuts[selected];
  const editedCapture = useMemo(() => captureForCut(capture, cut), [capture, cut]);
  const [elementSelection, setElementSelection] = useState(null);
  const [effectId, setEffectId] = useState(null);
  const [titleId, setTitleId] = useState(null);
  const [captionSelection, setCaptionSelection] = useState(null);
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
  const busy = state.presentationBusy || Boolean(status.action);
  const editingLocked = state.presentationBusy || (busy && status.action !== 'save');
  const history = useTimelineHistory({ cut, updateCut: state.updateCut, capture, playback, busy: editingLocked || scriptOpen,
    selectVideoId: id => {
      setVideoId(id);
      if (id) { setAudioId(null); setSurfaceId(null); }
    },
    scope: state.reloadCount + '/' + capture?.id, selectEffectId: id => {
      setEffectId(id);
      if (id) { setAudioId(null); setSurfaceId(null); }
    }, selectTitleId: id => {
      setTitleId(id);
      if (id) {
        setSurfaceId(null);
        setCutSettings(false);
        setCaptionSelection(null);
        setVideoId(null);
        setEffectId(null);
        setAudioId(null);
      }
    } });
  useElementUpdates(project, state.acceptElementEdit, history.recordEditorialEdit);
  const dirty = Boolean(drafts[selected]);
  const hasDrafts = Object.keys(drafts).length > 0;
  const unsaved = hasDrafts || state.scriptDirty;
  const recordingAvailable = useHostCapability('recording');
  const saveBeforeLeaving = useRef(null);
  const beforeLeave = useCallback(() => saveBeforeLeaving.current(), []);
  useLayoutEffect(() => {
    saveBeforeLeaving.current = () => unsaved ? state.save() : Promise.resolve(true);
  });
  useLayoutEffect(() => {
    if (typeof host?.setBeforeLeave !== 'function') return;
    host.setBeforeLeave(beforeLeave);
    return () => { host.setBeforeLeave(null); };
  }, [host, beforeLeave]);

  const setAccountMount = useCallback(element => { host.setAccountMount(element); }, [host]);
  const accountMount = typeof host?.setAccountMount === 'function' ? setAccountMount : undefined;
  const openProjects = typeof host?.openProjects === 'function'
    ? () => host.openProjects({ beforeSwitch: beforeLeave })
    : undefined;

  useEffect(() => {
    function keyboard(event) {
      const editable = event.target instanceof HTMLElement &&
        event.target.closest('button, input, textarea, select, a, [contenteditable]');
      if (event.code === 'Space' && !editable && !scriptOpen && !videoOpen && !audioOpen && !event.repeat && editedCapture) {
        event.preventDefault();
        void playback.playPause();
      }
    }
    window.addEventListener('keydown', keyboard);
    return () => window.removeEventListener('keydown', keyboard);
  }, [editedCapture, videoOpen, audioOpen, scriptOpen, playback.playPause]);

  if (!project || !cut) {
    return (
      <div className="studio">
        <Header busy openProjects={openProjects} accountMount={accountMount} />
        <div className="startup" role={status.error ? 'alert' : 'status'}>
          {status.error ? <p>{status.message}</p> : <p><LoaderCircle className="spin" size={18} /> Loading the studio…</p>}
          {status.error && <button className="button primary" onClick={state.reload}>Retry</button>}
        </div>
        <StudioStatusBar />
      </div>
    );
  }

  const timeline = editedCapture?.timeline ?? [];
  const title = cut.titles?.find(item => item.id === titleId);
  const surface = cut.projectionSurfaces?.find(item => item.id === surfaceId);
  const sourceVideos = [...cut.shots.flatMap(shot => shot.video ? [{ id: shot.beatId, video: shot.video }] : []),
    ...(cut.videoLanes ?? []).flat()];
  const surfaceTargets = [...new Map((capture?.timeline ?? []).flatMap(beat => beat.elements ?? [])
    .filter(item => item.width > 0 && item.height > 0).map(item => [item.id, item])).values()];
  const audio = cut.audioClips?.find(item => item.id === audioId);
  const captionShot = cut.shots.find(item => item.beatId === captionSelection?.beatId);
  const currentBeat = beatAt(timeline, playback.time);
  const selectedVideo = videoPlacement(cut, videoId);
  const selectedClip = selectedVideo?.lane > 0 ? selectedVideo : (currentBeat?.video ? videoPlacement(cut, currentBeat.id) : null);
  const beatIndex = currentBeat ? timeline.indexOf(currentBeat) : -1;
  const shot = !currentBeat?.video && cut.shots.find(item => item.beatId === currentBeat?.id);
  function updateShot(patch, group) {
    if (editingLocked || !shot) return;
    history.editShot(shot.beatId, patch, group);
  }

  const elementScope = cut.id + '/' + currentBeat?.id;
  const activeElementSelection = elementSelection?.scope === elementScope && elementSelection.captureId === capture?.id
    ? elementSelection : null;
  const frames = shot ? elementClipFrames(editedCapture, beatIndex) : null;
  const animations = shot?.elementAnimations ?? [];
  const targets = shot ? currentBeat.elements ?? [] : [];

  function showElementInspector() {
    setSurfaceId(null);
    setAudioId(null);
    setCaptionSelection(null);
    setCutSettings(false);
    setTitleId(null);
    setEffectId(null);
    setVideoId(null);
    playback.pause();
    openInspector();
  }

  function selectElement(id, extend = false) {
    if (!shot || editingLocked) return;
    showElementInspector();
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
    showElementInspector();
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
  const elements = hostCapability('replayFrames') && capture?.uiReplaySha256 ? {
    projectTarget: (cut.projectionSurfaces?.length ?? 0) < 32 ? target => {
      const first = frames.first + (target.firstFrame ?? 0);
      const last = frames.first + (target.lastFrame ?? frames.count - 1);
      const start = Math.max(first, Math.min(last, playback.frame));
      createSurfaceFor({ type: 'element', target: target.id }, target.label || target.id, start, last - start + 1);
    } : undefined,
    scope: elementScope, selectedId: selectedElement, animationId: selectedAnimation?.id,
    targets, animations, frames, beat: currentBeat, selection: elementSelectionTargets, animation: selectedAnimation, playheadFrame: playback.frame,
    select: selectElement, selectAnimation: selectElementAnimation, edit: history.editElementAnimation,
  } : undefined;

  function openInspector() {
    if (!layout.panels.inspector.open || layout.panels.inspector.tab !== 'Inspector') layout.change('inspector', { open: true, tab: 'Inspector' });
  }
  function selectSurface(item, seekToSurface = true) {
    showElementInspector();
    setSurfaceId(item.id);
    if (seekToSurface && (playback.frame < item.startFrame || playback.frame >= item.startFrame + item.durationFrames)) {
      playback.seek(item.startFrame / VIDEO_FPS);
    }
    if (playback.view === 'film') playback.setView('split');
  }
  function editSurface(item, patch, group) {
    const next = patch && { ...item, ...patch };
    const supportsChildren = next && ['capture', 'crop'].includes(next.source.type);
    const surfaces = (cut.projectionSurfaces ?? []).filter(entry => entry.id !== item.id)
      .map(entry => {
        if (!supportsChildren && entry.parentSurfaceId === item.id) entry = { ...entry, parentSurfaceId: undefined };
        if (patch?.followCamera && entry.followCamera) entry = { ...entry, followCamera: false };
        return entry;
      });
    const index = cut.projectionSurfaces?.findIndex(entry => entry.id === item.id) ?? -1;
    if (next) surfaces.splice(index < 0 ? surfaces.length : index, 0, next);
    const timingChanged = next && (next.startFrame !== item.startFrame || next.durationFrames !== item.durationFrames);
    let projectionCamera = cut.projectionCamera;
    if (projectionCamera && (!next || timingChanged)) {
      const other = projectionCamera.focusKeys.filter(key => key.surfaceId !== item.id);
      const delta = next?.durationFrames === item.durationFrames ? next.startFrame - item.startFrame : 0;
      const moved = next ? projectionCamera.focusKeys.filter(key => key.surfaceId === item.id)
        .map(key => ({ ...key, frame: key.frame + delta }))
        .filter(key => key.frame >= next.startFrame && key.frame < next.startFrame + next.durationFrames) : [];
      const focusKeys = new Map([...moved, ...other].map(key => [key.frame, key]));
      projectionCamera = { ...projectionCamera, focusKeys: [...focusKeys.values()].sort((a, b) => a.frame - b.frame) };
    }
    const updated = { ...cut, projectionSurfaces: surfaces.length ? surfaces : undefined, projectionCamera };
    history.editCut(updated, group);
    if (timingChanged && (playback.frame < next.startFrame || playback.frame >= next.startFrame + next.durationFrames)) {
      playback.seek(next.startFrame / VIDEO_FPS, filmDuration(editedCapture, updated));
    }
    return true;
  }
  function editSurfacePose(item, patch, group) {
    const frame = playback.frame - item.startFrame;
    const animated = Object.keys(patch).every(key => surfaceAxes.some(([axis]) => axis === key));
    if (animated && item.keyframes?.length && frame >= 0 && frame < item.durationFrames) {
      const current = item.keyframes.find(key => key.frame === frame);
      if (!current && item.keyframes.length >= 120) return;
      const keyframes = [...item.keyframes.filter(item => item.frame !== frame), { ...current, ...patch, frame }]
        .sort((a, b) => a.frame - b.frame);
      editSurface(item, { keyframes }, group);
    } else editSurface(item, patch, group);
  }
  function attachVideoToSurface(video, target) {
    const source = { type: 'video', video };
    if (target) {
      editSurface(target, { source, parentSurfaceId: undefined, replaceOriginal: false });
      return;
    }
    const start = Math.max(0, playback.frame);
    const item = defaultProjectionSurface(crypto.randomUUID(), start, clipFrames(video));
    item.name = video.name.slice(0, 120);
    item.source = source;
    editSurface(item, {});
    selectSurface(item, false);
  }
  function createSurfaceFor(source, name, startFrame, durationFrames, replaceOriginal = false) {
    if ((cut.projectionSurfaces?.length ?? 0) >= 32) return;
    const item = { ...defaultProjectionSurface(crypto.randomUUID(), startFrame, durationFrames), source, name, replaceOriginal };
    editSurface(item, {});
    selectSurface(item);
  }
  function projectVideo(clip) {
    const beat = timeline.find(item => item.id === clip.id);
    const start = clip.startFrame ?? Math.ceil((beat?.start ?? 0) * VIDEO_FPS - 1e-8);
    createSurfaceFor({ type: 'video', clipId: clip.id }, clip.video.name.slice(0,120), start, clipFrames(clip.video), true);
  }
  function addSurface() {
    if (selectedClip && !surface && !title && !audio && !captionSelection) return projectVideo(selectedClip);
    if (!capture) {
      playback.pause();
      setVideoOpen('new-surface');
      return;
    }
    const last = Math.max(0, Math.round(playback.duration * VIDEO_FPS) - 1);
    const start = Math.min(last, playback.frame);
    const item = defaultProjectionSurface(crypto.randomUUID(), start, Math.min(3 * VIDEO_FPS, last - start + 1));
    editSurface(item, {}, undefined);
    selectSurface(item);
  }
  function selectEditorTab(tab) {
    layout.change('inspector', { open: true, tab });
    if (tab === 'Publish') playback.setView('film');
  }
  function openCutSettings() {
    setSurfaceId(null);
    setAudioId(null);
    playback.pause();
    setTitleId(null);
    setVideoId(null);
    setEffectId(null);
    setCaptionSelection(null);
    setCutSettings(true);
    openInspector();
  }
  function changeBackgroundShader(backgroundShader) {
    history.editCut({ ...cut, backgroundShader });
  }
  function selectTitle(item) {
    setSurfaceId(null);
    setAudioId(null);
    setCutSettings(false);
    setTitleId(item.id);
    setCaptionSelection(null);
    setVideoId(null);
    setEffectId(null);
    openInspector();
    playback.pause();
    if (playback.time < item.startFrame / VIDEO_FPS ||
        playback.time >= (item.startFrame + item.durationFrames) / VIDEO_FPS) playback.seek(item.startFrame / VIDEO_FPS);
    if (playback.view === 'stage') playback.setView('split');
  }
  function addTitle() {
    setSurfaceId(null);
    setCutSettings(false);
    const item = placeTitle(cut.titles ?? [], { id: crypto.randomUUID(), text: 'Title',
      startFrame: Math.round(playback.time * VIDEO_FPS), durationFrames: VIDEO_FPS * 3, lane: 0,
      x: .5, y: .5, align: 'center', style: defaultTextStyle() });
    history.editTitle(undefined, item);
    openInspector();
    if (playback.view === 'stage') playback.setView('split');
  }
  function selectCaption(beat) {
    setSurfaceId(null);
    setAudioId(null);
    setCutSettings(false);
    setCaptionSelection({ beatId: beat?.id });
    setTitleId(null);
    setVideoId(null);
    setEffectId(null);
    openInspector();
    playback.pause();
    if (beat && (playback.time < beat.start || playback.time >= beat.end)) playback.seek((beat.start + beat.end) / 2);
  }
  const updateSubtitleCut = history.editCut;
  function updateSubtitleShot(shot, patch, group) {
    if (!shot) return;
    history.editShot(shot.beatId, patch, group);
  }
  function changePictureStart(pictureStartFrame) {
    history.editCut({ ...cut, pictureStartFrame });
  }

  function selectClip(clip) {
    setSurfaceId(null);
    setAudioId(null);
    setCutSettings(false);
    setTitleId(null);
    setCaptionSelection(null);
    setVideoId(clip.id);
    setEffectId(null);
    openInspector();
    playback.pause();
    playback.seek(clip.lane ? clip.startFrame / VIDEO_FPS : timeline[clip.index].start);
  }

  function selectAudio(item) {
    setSurfaceId(null);
    setCutSettings(false);
    setTitleId(null);
    setCaptionSelection(null);
    setVideoId(null);
    setEffectId(null);
    setAudioId(item.id);
    openInspector();
    playback.pause();
    const start = item.startFrame / VIDEO_FPS;
    if (playback.time < start || playback.time >= (item.startFrame + clipFrames(item)) / VIDEO_FPS) playback.seek(start);
    if (playback.view === 'stage') playback.setView('split');
  }

  function editAudio(next) {
    const audioClips = next
      ? cut.audioClips.map(item => item.id === audio.id ? next : item)
      : cut.audioClips.filter(item => item.id !== audio.id);
    history.editCut({ ...cut, audioClips: audioClips.length ? audioClips : undefined });
  }

  function selectBeat(beat) {
    setSurfaceId(null);
    setAudioId(null);
    setCutSettings(false);
    setTitleId(null);
    setCaptionSelection(null);
    setEffectId(null);
    setVideoId(beat.video ? beat.id : null);
    playback.pause();
    playback.seek(beat.start + (beat.end - beat.start) * .55);
  }

  const effect = !title && !captionSelection ? shot?.effects?.find(item => item.id === effectId) : undefined;
  function selectEffect(beat, item) {
    setSurfaceId(null);
    setAudioId(null);
    setCutSettings(false);
    setTitleId(null);
    setCaptionSelection(null);
    playback.pause();
    setVideoId(null);
    setEffectId(item?.id);
    if (!item) return;
    openInspector();
    const progress = (playback.time - beat.start) / (beat.end - beat.start);
    if (progress < item.from || progress >= item.to) playback.seek(beat.start + (item.from + item.to) / 2 * (beat.end - beat.start));
    if (item.rect && playback.view === 'stage') playback.setView('split');
  }
  const editEffect = (before, after, group) => history.editEffect(currentBeat, before, after, group);

  async function record(storyboard, reuseMatchingTake = false) {
    if (reuseMatchingTake && capture && sameRecording(project.storyboard, storyboard)) {
      playback.pause();
      if (!await state.save()) return false;
      return state.record(storyboard, { reuseCapture: true, onEditorialEdit: history.recordEditorialEdit });
    }
    if (!recordingAvailable) {
      host?.openRecordingSetup?.();
      return false;
    }
    if (editedCapture && !await confirm({
      title: 'Record a new take?',
      message: hasDrafts
        ? 'This replaces the active capture and discards unsaved cut edits.'
        : 'This replaces the active capture and resets the presentations.',
      confirmLabel: 'Record new take',
      icon: Circle,
    })) return false;
    playback.pause();
    return state.record(storyboard);
  }

  function recordDraft() {
    if (!recordingAvailable) return host?.openRecordingSetup?.();
    try {
      void record(parseStoryboard(state.script));
    } catch {
      setScriptOpen(true);
    }
  }

  function selectPresentation(id) {
    setSurfaceId(null);
    playback.pause();
    setSelectedId(id);
    setCutSettings(false);
    setTitleId(null);
    setCaptionSelection(null);
    setEffectId(null);
    setVideoId(null);
    setAudioId(null);
    previewTitle(null);
    previewEffect(null);
  }

  async function managePresentation(action, id, title) {
    playback.pause();
    const next = await state.managePresentation(action, id, title);
    if (next) selectPresentation(next);
    return next;
  }

  async function reloadProject() {
    if (unsaved && !await confirm({
      title: 'Reload the project?',
      message: 'Your unsaved edits will be discarded.',
      confirmLabel: 'Reload project',
      icon: RotateCw,
    })) return;
    void state.reload();
  }

  return (
    <div className="studio">
      <Header busy={busy} history={history} canSave={unsaved} openProjects={openProjects} accountMount={accountMount}
        edit={() => { playback.pause(); setScriptOpen(true); }} record={recordDraft} save={() => state.save()} />
      {confirmation}
      <Workbench layout={layout} busy={busy}
        timeline={<Timeline presentations={<Presentations cuts={project.cuts} selected={selected} select={selectPresentation} manage={managePresentation}
          disabled={editingLocked} busy={busy} error={status.error && ['save', 'presentations'].includes(status.operation) ? status.message : ''} />}
          addAudio={() => { playback.pause(); setAudioOpen(true); }} selectedAudio={audio?.id} selectAudio={selectAudio}
          addSurface={addSurface} activeSurface={surface?.id} selectSurface={selectSurface} editSurface={editSurface} addTitle={addTitle} selectedTitle={title?.id} selectTitle={selectTitle} captionId={captionSelection?.beatId} selectCaption={selectCaption} addVideo={() => { playback.pause(); setVideoOpen(true); }} selectedVideo={title || captionSelection || audio || surface ? undefined : selectedClip?.id} selectVideo={selectClip} history={history} elements={elements} presentation={editedCapture} effectId={effect?.id} selectEffect={selectEffect} key={state.reloadCount + '/' + capture?.id} timeline={timeline} currentBeat={currentBeat} select={selectBeat} playback={playback} cut={cut} capture={capture} busy={editingLocked} />}
        beats={<ScriptPanel externalAgent={externalAgent} layout={layout} count={timeline.length || project.storyboard.clips.length} script={state.script} cutId={selected} cutDrafts={drafts} disabled={editingLocked}
          saving={status.action === 'save'} onWorking={state.setChatWorking} apply={(script, edited, baseStoryboard, cutEditorial) => {
            if (edited) playback.pause();
            return state.applyChat(script, edited, baseStoryboard, history.recordEditorialEdit, cutEditorial);
          }}
          beats={<BeatList capture={capture} timeline={timeline} currentBeat={currentBeat} select={selectBeat} storyboard={project.storyboard} />} />}
        inspector={<EditorPanel selected={layout.panels.inspector.tab} select={selectEditorTab}
          publish={<PublishPanel cut={cut} change={history.editCut} capture={editedCapture} disabled={editingLocked}
            exporting={status.action === 'export'} canExport={!editingLocked}
            download={dirty ? undefined : project.exports[selected]}
            exportCut={() => { playback.pause(); void state.exportCut(cut); }} />}
          inspector={(cutSettings || (!shot && !title && !captionSelection && !selectedClip && !audio && !surface)) ? <CutInspector openBackgroundGallery={cutSettings === 'shaders'}
          cut={cut} capture={capture} updateCut={history.editCut} changeBackgroundShader={changeBackgroundShader} updateSubtitleCut={updateSubtitleCut}
          changePictureStart={changePictureStart} disabled={editingLocked} /> : surface ?
          <ProjectionInspector focusCamera={shot ? pose => history.editCut({ ...cut,
            projectionSurfaces: cut.projectionSurfaces.map(item => ({ ...item, followCamera: item.id === surface.id })),
            shots: cut.shots.map(item => item.beatId === shot.beatId ? { ...item, focusX: Math.max(0, Math.min(1, pose.x)),
              focusY: Math.max(0, Math.min(1, pose.y)), panX: 0, panY: 0 } : item),
          }) : undefined} key={surface.id} surface={surface} cut={cut} capture={capture} targetOptions={surfaceTargets}
            frame={playback.frame} change={patch => editSurface(surface, patch)}
            sourceVideos={sourceVideos} changeCamera={projectionCamera => history.editCut({ ...cut, projectionCamera })} changeLight={projectionLight => history.editCut({ ...cut, projectionLight })} changePose={editSurfacePose}
            importVideo={() => setVideoOpen('surface')} seek={frame => playback.seek(frame / VIDEO_FPS)} disabled={editingLocked} /> : title ? <TitleInspector title={title} edit={history.editTitle} disabled={editingLocked} /> :
          captionSelection ? <SubtitleInspector cut={cut} shot={captionShot} updateCut={updateSubtitleCut}
            updateShot={(patch, group) => updateSubtitleShot(captionShot, patch, group)} disabled={editingLocked} /> :
          audio ? <AudioInspector key={audio.id} item={audio} edit={editAudio} busy={editingLocked} /> :
          selectedClip ? <VideoInspector key={selectedClip.id} item={selectedClip} cut={cut} beatIndex={beatIndex} time={playback.time}
          projectOnSurface={(cut.projectionSurfaces?.length ?? 0) < 32 ? () => projectVideo(selectedClip) : undefined}
          edit={history.editVideo} busy={editingLocked} /> : <Inspector elements={elements} updateSubtitleCut={updateSubtitleCut}
            updateSubtitleShot={(patch, group) => updateSubtitleShot(shot, patch, group)} effect={effect} effectTime={playback.time} selectEffect={item => selectEffect(currentBeat, item)} editEffect={editEffect} shot={shot} updateShot={updateShot} beat={currentBeat} cut={cut} capture={editedCapture} disabled={editingLocked} onFocus={playback.pauseAtDisplayedTime} />} />}>
        <Preview recordingAvailable={recordingAvailable} openRecordingSetup={host?.openRecordingSetup} surfaceEditor={{ selected: surface?.id, select: selectSurface, edit: editSurfacePose }} elements={elements} openCutSettings={openCutSettings} title={title ? draftTitle ?? title : null} editTitle={history.editTitle} previewTitle={previewTitle} effect={draftEffect && draftEffect.id === effect?.id ? draftEffect : effect} previewEffect={previewEffect} editEffect={next => editEffect(effect, next)} playback={playback} capture={editedCapture} cut={cut} shot={shot} updateShot={updateShot} busy={editingLocked} />
      </Workbench>
      <StudioStatusBar title={titleInEditor} cut={cut.title}
        beat={beatIndex + 1} beats={timeline.length} dirty={unsaved} status={status}
        progress={state.progress} reload={reloadProject} />
      {videoOpen && <VideoImport key={selected + '/' + capture?.id} cut={cut} beatIndex={beatIndex} time={playback.time}
        surface={surface} initialPlacement={typeof videoOpen === 'string' ? videoOpen : undefined}
        attach={attachVideoToSurface}
        close={() => setVideoOpen(false)} insert={(before, after) => {
          setSurfaceId(null);
          setCutSettings(false);
          setCaptionSelection(null);
          setEffectId(null);
          history.editVideo(before, after);
          openInspector();
          if (playback.view === 'stage') playback.setView('split');
        }} />}
      {audioOpen && <AudioImport key={selected + '/' + capture?.id} time={playback.time}
        close={() => setAudioOpen(false)} insert={item => {
          history.editCut({ ...cut, audioClips: [...(cut.audioClips ?? []), item] });
          selectAudio(item);
        }} />}
      {scriptOpen && <ScriptDialog dirty={unsaved} restoreScript={state.restoreScript} script={state.script} setScript={state.setScript} storyboard={withCutEditorial(project.storyboard, Object.fromEntries(Object.entries(project.cuts)
          .map(([id, cut]) => [id, drafts[id]?.cut ?? cut])), project.storyboard, capture)}
        useCurrentScript={!state.scriptDirty && project.editorText === undefined && project.scriptDraft === undefined}
        close={() => setScriptOpen(false)} record={storyboard => record(storyboard, true)} status={status} />}
    </div>
  );
}

export function mountStudio(element) {
  const root = createRoot(element);
  root.render(<App />);
  return () => root.unmount();
}

if (!globalThis.studioHost?.embedded) mountStudio(document.getElementById('root'));
