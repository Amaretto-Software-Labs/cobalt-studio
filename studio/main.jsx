// SPDX-License-Identifier: MIT
import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { LoaderCircle } from 'lucide-react';
import { withCutEditorial } from './script-editorial.mjs';
import { Header } from './studio-header.jsx';
import { usePresentation } from './use-presentation.js';
import { useEditorHost } from './use-editor-host.js';
import { elementControls } from './element-selection.js';
import { surfaceControls } from './surface-controls.js';
import { SelectionInspector } from './selection-inspector.jsx';
import { resolveSelection, timelineSelection } from './timeline-selection.js';
import { projectActions } from './project-actions.js';
import { useConfirmation } from './confirmation-dialog.jsx';
import { ScriptDialog } from './script-dialog.jsx';
import { ScriptPanel } from './script-panel.jsx';
import { VIDEO_FPS, visibleVideos } from './video-clips.mjs';
import { SoundDialog } from './sound-editor.jsx';
import { AudioImport } from './audio-editor.jsx';
import './projection-editor.css';
import { SceneDialog } from './scene-dialog.jsx';
import { VideoImport } from './video-import.jsx';
import { snapTime } from './film-clock.mjs';
import { sampleBenchmark, motionText } from './motion-text.mjs';
import { placeTitle } from './text-track.jsx';
import { defaultTextStyle } from './text-layers.mjs';
import { Preview } from './preview.jsx';
import { hostCapability, useHostCapability } from './host.mjs';
import { parseStoryboard, useProject } from './project.js';
import { BeatList, Timeline } from './timeline.jsx';
import { usePanelLayout, Workbench } from './workbench.jsx';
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

export function App() {
  const [confirm, confirmation] = useConfirmation();
  const state = useProject();
  const host = globalThis.studioHost;
  const externalAgent = useHostCapability('agentHandoff') && host?.externalAgent;
  const layout = usePanelLayout(hostCapability('localAgent') || Boolean(externalAgent));
  const allowSounds = useHostCapability('soundDesign');
  const allowScenes = useHostCapability('scenes');
  const [videoOpen, setVideoOpen] = useState(false);
  const [audioOpen, setAudioOpen] = useState(false);
  const [scriptOpen, setScriptOpen] = useState(false);
  const { project, drafts, status } = state;
  const projectTitle = project?.scriptDraft?.title ?? project?.storyboard.title;
  const titleInEditor = useMemo(() => scriptTitle(state.script, projectTitle), [state.script, projectTitle]);
  const { selected, capture, cut, editedCapture, selection, select, selectPresentation, history, elementSelection,
    setElementSelection, busy, editingLocked, dirty, hasDrafts, unsaved, playback, draftTitle, previewTitle,
    draftEffect, previewEffect } = usePresentation(state, scriptOpen);
  const recordingAvailable = useHostCapability('recording');
  const { accountMount, openProjects } = useEditorHost(host, unsaved, state.save);

  useEffect(() => {
    function keyboard(event) {
      const editable = event.target instanceof HTMLElement &&
        event.target.closest('button, input, textarea, select, a, [contenteditable]');
      if (event.code === 'Space' && !document.querySelector('dialog[open]') && !editable && !scriptOpen && !videoOpen && !audioOpen && !event.repeat && editedCapture) {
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
  const active = resolveSelection(cut, timeline, playback.time, selection);
  const { title, surface, audio, captionSelection, currentBeat, selectedClip, beatIndex, shot, effect } = active;
  const { openInspector, inspect, selectTitle, selectCaption, selectClip, selectAudio, selectBeat, selectEffect } =
    timelineSelection(layout, playback, timeline, select);
  const controls = surfaceControls({ cut, capture, editedCapture, timeline, playback, history, inspect,
    selectedClip, surface, title, audio, captionSelection, setVideoOpen });
  const { selectSurface, editSurface, editSurfacePose, attachVideoToSurface, createSurfaceFor, addSurface } = controls;
  const elements = elementControls({ cut, capture, editedCapture, currentBeat, beatIndex, shot, timeline,
    playback, editingLocked, history, elementSelection, setElementSelection, inspect, createSurfaceFor });
  const { record, recordDraft, managePresentation, reloadProject } = projectActions({ state, playback, history,
    confirm, recordingAvailable, host, setScriptOpen, hasDrafts, unsaved, editedCapture, selectPresentation });

  function updateShot(patch, group) {
    if (editingLocked || !shot) return;
    history.editShot(shot.beatId, patch, group);
  }

  function selectEditorTab(tab) {
    layout.change('inspector', { open: true, tab });
    if (tab === 'Publish') playback.setView('film');
  }
  function addTitle(graphic = false) {
    const item = placeTitle(cut.titles ?? [], { id: crypto.randomUUID(), text: graphic ? motionText.headline : 'Title',
      startFrame: snapTime(cut.clock, Math.round(playback.time * VIDEO_FPS)), durationFrames: VIDEO_FPS * (graphic ? 4 : 3), lane: 0,
      x: .5, y: .5, align: 'center', style: defaultTextStyle(),
      ...(graphic ? { graphic: sampleBenchmark(), style: { ...defaultTextStyle(), color: '#abdfff' } } : {}) });
    history.editTitle(undefined, item);
    openInspector();
    if (playback.view === 'stage') playback.setView('split');
  }
  const editEffect = (before, after, group) => history.editEffect(currentBeat, before, after, group);

  return (
    <div className="studio">
      <Header busy={busy} history={history} canSave={unsaved} openProjects={openProjects} accountMount={accountMount}
        edit={() => { playback.pause(); setScriptOpen(true); }} record={recordDraft} save={() => state.save()} />
      {confirmation}
      <Workbench layout={layout} busy={busy}
        timeline={<Timeline project={project} presentations={<Presentations cuts={project.cuts} selected={selected} select={selectPresentation} manage={managePresentation}
          disabled={editingLocked} busy={busy} error={status.error && ['save', 'presentations'].includes(status.operation) ? status.message : ''} />}
          addSound={allowSounds ? () => { playback.pause(); setAudioOpen('effect'); } : null}
          addAudio={() => { playback.pause(); setAudioOpen(true); }} selectedAudio={audio?.id} selectAudio={selectAudio}
          addSurface={addSurface} activeSurface={surface?.id} selectSurface={selectSurface} editSurface={editSurface}
          addTitle={addTitle} selectedTitle={title?.id} selectTitle={selectTitle} captionId={captionSelection?.beatId}
          selectCaption={selectCaption} addVideo={() => { playback.pause(); setVideoOpen(true); }}
          addScene={allowScenes ? () => { playback.pause(); setVideoOpen({ scene: true }); } : null}
          selectedVideo={title || captionSelection || audio || surface ? undefined : selectedClip?.id} selectVideo={selectClip}
          history={history} elements={elements} presentation={editedCapture} effectId={effect?.id} selectEffect={selectEffect}
          key={state.reloadCount + '/' + capture?.id} timeline={timeline} currentBeat={currentBeat}
          select={selectBeat} playback={playback} cut={cut} capture={capture} busy={editingLocked} />}
        beats={<ScriptPanel externalAgent={externalAgent} layout={layout} count={timeline.length || project.storyboard.clips.length} script={state.script} cutId={selected} cutDrafts={drafts} disabled={editingLocked}
          saving={status.action === 'save'} onWorking={state.setChatWorking} apply={(script, edited, baseStoryboard, cutEditorial) => {
            if (edited) playback.pause();
            return state.applyChat(script, edited, baseStoryboard, history.recordEditorialEdit, cutEditorial);
          }}
          beats={<BeatList capture={capture} timeline={timeline} currentBeat={currentBeat} select={selectBeat} storyboard={project.storyboard} />} />}
        inspector={<EditorPanel selected={layout.panels.inspector.tab} select={selectEditorTab}
          publish={<PublishPanel cut={cut} dirty={dirty} change={history.editCut} capture={editedCapture} disabled={editingLocked}
            exporting={status.action === 'export'} localExport={state.localExport} canExport={!editingLocked}
            download={dirty ? undefined : project.exports[selected]}
            exportCut={() => { playback.pause(); void state.exportCut(cut); }} />}
          inspector={<SelectionInspector selection={active} cut={cut} capture={capture} editedCapture={editedCapture}
            history={history} playback={playback} controls={controls} setVideoOpen={setVideoOpen} elements={elements}
            updateShot={updateShot} selectEffect={selectEffect} editEffect={editEffect} disabled={editingLocked} />} />}>
        <Preview recordingAvailable={recordingAvailable} openRecordingSetup={host?.openRecordingSetup}
          surfaceEditor={{ selected: surface?.id, select: selectSurface, edit: editSurfacePose }}
          elements={elements} openCutSettings={() => inspect('settings')} title={title ? draftTitle ?? title : null}
          editTitle={history.editTitle} previewTitle={previewTitle} effect={draftEffect && draftEffect.id === effect?.id ? draftEffect : effect}
          previewEffect={previewEffect} editEffect={next => editEffect(effect, next)} playback={playback}
          capture={editedCapture} cut={cut} shot={shot} updateShot={updateShot} busy={editingLocked} />
      </Workbench>
      <StudioStatusBar title={titleInEditor} cut={cut.title}
        beat={beatIndex + 1} beats={timeline.length} dirty={unsaved} status={status}
        progress={state.progress} reload={reloadProject} />
      {videoOpen?.scene && <SceneDialog key={selected + '/' + capture?.id} cut={cut} item={videoOpen.item}
        sourceFrame={visibleVideos(editedCapture, cut, playback.time).find(layer => layer.id === videoOpen.item?.id)?.frame}
        time={playback.time} close={() => setVideoOpen(false)} insert={(before, after) => {
          history.editVideo(before, after);
          openInspector();
          if (playback.view === 'stage') playback.setView('split');
        }} />}
      {videoOpen && !videoOpen.scene && <VideoImport key={selected + '/' + capture?.id} cut={cut} beatIndex={beatIndex} time={playback.time}
        surface={surface} initialPlacement={typeof videoOpen === 'string' ? videoOpen : undefined}
        attach={attachVideoToSurface}
        close={() => setVideoOpen(false)} insert={(before, after) => {
          history.editVideo(before, after);
          openInspector();
          if (playback.view === 'stage') playback.setView('split');
        }} />}
      {audioOpen === 'effect' && <SoundDialog cut={cut} time={playback.time} close={() => setAudioOpen(false)} insert={item => {
        history.editCut({ ...cut, audioClips:[...(cut.audioClips ?? []),item] });
        selectAudio(item);
      }} />}
      {audioOpen === true && <AudioImport key={selected + '/' + capture?.id} time={playback.time}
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
