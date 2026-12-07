// SPDX-License-Identifier: MIT
import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Circle, FolderOpen, Download, Film, LoaderCircle, Save } from 'lucide-react';
import { sameRecording, withCutEditorial } from './script-editorial.mjs';
import { ScriptDialog } from './script-dialog.jsx';
import { ScriptPanel } from './script-panel.jsx';
import { captureForCut } from './composition.mjs';
import { videoPlacement, VIDEO_FPS } from './video-clips.mjs';
import { VideoImport, VideoInspector } from './video-editor.jsx';
import { placeTitle } from './text-track.jsx';
import { defaultTextStyle } from './text-layers.mjs';
import { SubtitleInspector, TitleInspector } from './text-inspector.jsx';
import { GalleryDialog } from './shader-gallery.jsx';
import { CutInspector, Inspector } from './inspector.jsx';
import { Preview } from './preview.jsx';
import { useTimelineHistory } from './use-timeline-history.js';
import { usePlayback } from './use-playback.js';
import { beatAt, parseStoryboard, useProject } from './project.js';
import { BeatList, Timeline } from './timeline.jsx';
import { usePanelLayout, Workbench } from './workbench.jsx';
import { ThemePicker } from './theme-picker.jsx';
import './styles.css';

const actionStatus = {
  record: 'Recording the demo…',
  save: 'Saving project…',
  export: 'Rendering the MP4…',
};

function Header({ children, busy, record, edit, save, saving, canSave, exportCut, download, capture, dirty }) {
  return (
    <header className="header">
      <div className="brand">
        <svg className="brand-mark" aria-hidden="true" width="32" height="32" viewBox="0 0 64 64" fill="none">
          <path d="M40 10H22C15.3726 10 10 15.3726 10 22V42C10 48.6274 15.3726 54 22 54H40L32 42H24C22.8954 42 22 41.1046 22 40V24C22 22.8954 22.8954 22 24 22H32L40 10Z" fill="currentColor"/>
          <path d="M41 21L56 32L41 43V21Z" fill="#1268E3"/>
        </svg>
        <span className="brand-name">Cobalt Studio</span>
      </div>
      {children}
      <div className="header-actions">
        <ThemePicker />
        <button type="button" className="button" aria-haspopup="dialog" onClick={edit} disabled={busy}><FolderOpen size={16} /> Load / save scripts</button>
        <button type="button" className="button record-button" onClick={record} disabled={busy}><Circle size={10} fill="currentColor" /> Record demo</button>
        <span className="header-divider" />
        <button type="button" className="button" onClick={save} disabled={busy || !canSave} aria-label="Save"
          title={canSave ? 'Save all project changes now' : 'Project changes autosave'}>
          <Save size={15} /> {saving ? 'Saving…' : canSave === false ? 'Saved' : 'Save'}{dirty && <span className="unsaved" aria-hidden="true" title="Unsaved changes" />}</button>
        {download && <a className="button outline" href={download} download><Download size={15} /> Download MP4</a>}
        <button type="button" className={'button ' + (download ? '' : 'primary')} onClick={exportCut} disabled={(busy && !saving) || !capture}><Film size={15} /> Export MP4</button>
      </div>
    </header>
  );
}

function App() {
  const state = useProject();
  const layout = usePanelLayout();
  const [selected, setSelected] = useState('tutorial');
  const [shaderGallery, setShaderGallery] = useState(() => new URLSearchParams(location.search).get('panel') === 'shaders');
  const [cutSettings, setCutSettings] = useState(shaderGallery);
  const [videoOpen, setVideoOpen] = useState(false);
  const [videoId, setVideoId] = useState(null);
  const [scriptOpen, setScriptOpen] = useState(false);
  const { project, drafts, status } = state;
  const capture = project?.capture;
  const cut = drafts[selected]?.cut ?? project?.cuts[selected];
  const editedCapture = useMemo(() => captureForCut(capture, cut), [capture, cut]);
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
  const busy = Boolean(status.action);
  const editingLocked = busy && status.action !== 'save';
  const history = useTimelineHistory({ cut, updateCut: state.updateCut, capture, playback, busy: editingLocked || scriptOpen, selectVideoId: setVideoId,
    scope: state.reloadCount + '/' + capture?.id, selectEffectId: setEffectId, selectTitleId: id => {
      setTitleId(id);
      if (id) {
        setCutSettings(false);
        setCaptionSelection(null);
        setVideoId(null);
        setEffectId(null);
      }
    } });
  const mutating = busy && status.action !== 'project';
  const dirty = Boolean(drafts[selected]);
  const hasDrafts = Object.keys(drafts).length > 0;
  const unsaved = hasDrafts || state.scriptDirty;

  useEffect(() => {
    if (!unsaved && !mutating) return;
    function protectChanges(event) {
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener('beforeunload', protectChanges);
    return () => window.removeEventListener('beforeunload', protectChanges);
  }, [unsaved, mutating]);

  useEffect(() => {
    function keyboard(event) {
      const editable = event.target instanceof HTMLElement &&
        event.target.closest('button, input, textarea, select, a, [contenteditable]');
      if (event.code === 'Space' && !editable && !scriptOpen && !videoOpen && !event.repeat && editedCapture) {
        event.preventDefault();
        void playback.playPause();
      }
    }
    window.addEventListener('keydown', keyboard);
    return () => window.removeEventListener('keydown', keyboard);
  }, [editedCapture, videoOpen, scriptOpen, playback.playPause]);

  if (!project || !cut) {
    return (
      <div className="studio">
        <Header busy />
        <div className="startup" role={status.error ? 'alert' : 'status'}>
          {status.error ? <p>{status.message}</p> : <p><LoaderCircle className="spin" size={18} /> Loading the studio…</p>}
          {status.error && <button className="button primary" onClick={state.reload}>Retry</button>}
        </div>
      </div>
    );
  }

  const timeline = editedCapture?.timeline ?? [];
  const title = cut.titles?.find(item => item.id === titleId);
  const captionShot = cut.shots.find(item => item.beatId === captionSelection?.beatId);
  const currentBeat = beatAt(timeline, playback.time);
  const selectedVideo = videoPlacement(cut, videoId);
  const selectedClip = selectedVideo?.lane > 0 ? selectedVideo : (currentBeat?.video ? videoPlacement(cut, currentBeat.id) : null);
  const beatIndex = currentBeat ? timeline.indexOf(currentBeat) : -1;
  const shot = !currentBeat?.video && cut.shots.find(item => item.beatId === currentBeat?.id);
  function updateShot(patch) {
    if (editingLocked || !shot) return;
    state.updateCut({ ...cut, shots: cut.shots.map(item => item === shot ? { ...item, ...patch } : item) });
  }

  function openInspector() {
    if (!layout.panels.inspector.open) layout.change('inspector', { open: true });
  }
  function openCutSettings() {
    playback.pause();
    setTitleId(null);
    setVideoId(null);
    setEffectId(null);
    setCaptionSelection(null);
    setCutSettings(true);
    openInspector();
  }
  function changeBackgroundShader(backgroundShader) {
    history.editText({ settings: { backgroundShader: cut.backgroundShader } }, { settings: { backgroundShader } });
  }
  const galleryStyle = title?.style ?? captionShot?.captionStyle ?? cut.captionStyle ?? defaultTextStyle();
  function chooseShader(preset) {
    if (title) history.editTitle(title, { ...title, style: { ...title.style, preset } });
    else if (captionShot) updateSubtitleShot(captionShot, { captionStyle: { ...galleryStyle, preset } });
    else if (captionSelection) updateSubtitleCut({ ...cut, captionStyle: { ...galleryStyle, preset } });
    else changeBackgroundShader(preset === 'none' ? undefined : { speed: 1, intensity: 1, ...cut.backgroundShader, preset });
  }
  function selectTitle(item) {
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
    setCutSettings(false);
    const item = placeTitle(cut.titles ?? [], { id: crypto.randomUUID(), text: 'Title',
      startFrame: Math.round(playback.time * VIDEO_FPS), durationFrames: VIDEO_FPS * 3, lane: 0,
      x: .5, y: .5, align: 'center', style: defaultTextStyle() });
    history.editTitle(undefined, item);
    openInspector();
    if (playback.view === 'stage') playback.setView('split');
  }
  function selectCaption(beat) {
    setCutSettings(false);
    setCaptionSelection({ beatId: beat?.id });
    setTitleId(null);
    setVideoId(null);
    setEffectId(null);
    openInspector();
    playback.pause();
    if (beat && (playback.time < beat.start || playback.time >= beat.end)) playback.seek((beat.start + beat.end) / 2);
  }
  function updateSubtitleCut(next) {
    const { subtitles, captionStyle } = cut;
    history.editText({ settings: { subtitles, captionStyle } },
      { settings: { subtitles: next.subtitles, captionStyle: next.captionStyle } });
  }
  function updateSubtitleShot(shot, patch) {
    if (!shot) return;
    const before = Object.fromEntries(Object.keys(patch).map(key => [key, shot[key]]));
    history.editText({ shots: { [shot.beatId]: before } }, { shots: { [shot.beatId]: patch } });
  }
  function changePictureStart(pictureStartFrame) {
    history.editText({ settings: { pictureStartFrame: cut.pictureStartFrame } }, { settings: { pictureStartFrame } });
  }

  function selectClip(clip) {
    setCutSettings(false);
    setTitleId(null);
    setCaptionSelection(null);
    setVideoId(clip.id);
    setEffectId(null);
    if (!layout.panels.inspector.open) layout.change('inspector', { open: true });
    playback.pause();
    playback.seek(clip.lane ? clip.startFrame / VIDEO_FPS : timeline[clip.index].start);
  }

  function selectBeat(beat) {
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
    setCutSettings(false);
    setTitleId(null);
    setCaptionSelection(null);
    playback.pause();
    setVideoId(null);
    setEffectId(item?.id);
    if (!item) return;
    if (!layout.panels.inspector.open) layout.change('inspector', { open: true });
    const progress = (playback.time - beat.start) / (beat.end - beat.start);
    if (progress < item.from || progress >= item.to) playback.seek(beat.start + (item.from + item.to) / 2 * (beat.end - beat.start));
    if (item.rect && playback.view === 'stage') playback.setView('split');
  }
  const editEffect = (before, after) => history.editEffect(currentBeat, before, after);

  async function record(storyboard, reuseMatchingTake = false) {
    if (reuseMatchingTake && capture && sameRecording(project.storyboard, storyboard)) {
      playback.pause();
      if (!await state.save()) return false;
      return state.record(storyboard, { reuseCapture: true, onEditorialEdit: history.recordEditorialEdit });
    }
    const warning = hasDrafts
      ? 'Record a new take? This replaces the active capture and discards unsaved cut edits.'
      : 'Record a new take? This replaces the active capture and resets both cuts.';
    if (editedCapture && !window.confirm(warning)) return false;
    playback.pause();
    return state.record(storyboard);
  }

  function recordDraft() {
    try {
      void record(parseStoryboard(state.script));
    } catch {
      setScriptOpen(true);
    }
  }

  function reloadProject() {
    if (unsaved && !window.confirm('Reload the project and discard your unsaved edits?')) return;
    void state.reload();
  }

  return (
    <div className="studio">
      <Header busy={busy} capture={editedCapture} dirty={unsaved} canSave={unsaved} saving={status.action === 'save'}
        edit={() => { playback.pause(); setScriptOpen(true); }} record={recordDraft} save={() => state.save()}
        exportCut={() => { playback.pause(); void state.exportCut(cut); }}
        download={dirty ? undefined : project.exports[selected]}>
        <div className="cut-switcher" role="group" aria-label="Select cut">
          {['tutorial', 'showcase'].map(id => (
            <button key={id} type="button" className="cut-button"
              title={id === 'tutorial' ? 'Step-by-step walkthrough with captions and close-ups' : 'Product demo with angled shots and click highlights'}
              aria-pressed={selected === id} onClick={() => { setSelected(id); setCutSettings(false); setTitleId(null); setCaptionSelection(null); setEffectId(null); setVideoId(null); }}>
              {id === 'tutorial' ? 'Tutorial' : 'Showcase'}{drafts[id] && <span className="unsaved" aria-hidden="true" title="Unsaved changes" />}
            </button>
          ))}
        </div>
      </Header>
      {(status.message || (busy && !status.automatic)) && <div className="studio-feedback">
        <p className={'operation-status' + (status.error ? ' operation-error' : '')} role={status.error ? 'alert' : 'status'}>
          {busy && <LoaderCircle size={14} className="spin" />}
          {actionStatus[status.action] || status.message}
          {status.action === 'export' && <>
            <progress aria-label="Export progress" max="1" value={state.progress} />
            <span className="mono">{Math.round(state.progress * 100)}%</span>
          </>}
        </p>
        {status.conflict && <button type="button" className="button" onClick={reloadProject}>Reload project</button>}
      </div>}
      <Workbench layout={layout} busy={busy}
        timeline={<Timeline addTitle={addTitle} selectedTitle={title?.id} selectTitle={selectTitle} captionId={captionSelection?.beatId} selectCaption={selectCaption} addVideo={() => { playback.pause(); setVideoOpen(true); }} selectedVideo={title || captionSelection ? undefined : selectedClip?.id} selectVideo={selectClip} history={history} effectId={effect?.id} selectEffect={selectEffect} key={state.reloadCount + '/' + capture?.id} timeline={timeline} currentBeat={currentBeat} select={selectBeat} playback={playback} cut={cut} capture={capture} busy={editingLocked} />}
        beats={<ScriptPanel layout={layout} count={timeline.length || project.storyboard.beats.length} script={state.script} cutId={selected} cutDrafts={drafts} disabled={editingLocked}
          saving={status.action === 'save'} onWorking={state.setChatWorking} apply={(script, edited, baseStoryboard, cutEditorial) => {
            if (edited) playback.pause();
            return state.applyChat(script, edited, baseStoryboard, history.recordEditorialEdit, cutEditorial);
          }}
          beats={<BeatList timeline={timeline} currentBeat={currentBeat} select={selectBeat} storyboard={project.storyboard} />} />}
        inspector={(cutSettings || (!shot && !title && !captionSelection && !selectedClip)) ? <CutInspector
          cut={cut} capture={capture} updateCut={state.updateCut} changeBackgroundShader={changeBackgroundShader} updateSubtitleCut={updateSubtitleCut}
          changePictureStart={changePictureStart} disabled={editingLocked} /> : title ? <TitleInspector title={title} edit={history.editTitle} disabled={editingLocked} /> :
          captionSelection ? <SubtitleInspector cut={cut} shot={captionShot} updateCut={updateSubtitleCut}
            updateShot={patch => updateSubtitleShot(captionShot, patch)} disabled={editingLocked} /> :
          selectedClip ? <VideoInspector key={selectedClip.id} item={selectedClip} cut={cut} beatIndex={beatIndex} time={playback.time}
          edit={history.editVideo} busy={editingLocked} /> : <Inspector updateSubtitleCut={updateSubtitleCut}
            updateSubtitleShot={patch => patch.caption !== undefined ? updateShot(patch) : updateSubtitleShot(shot, patch)} effect={effect} effectTime={playback.time} selectEffect={item => selectEffect(currentBeat, item)} editEffect={editEffect} shot={shot} updateShot={updateShot} beat={currentBeat} cut={cut} capture={editedCapture} disabled={editingLocked} onFocus={playback.pauseAtDisplayedTime} />}>
        <Preview openCutSettings={openCutSettings} openShaders={() => {
          if (!title && !captionSelection) openCutSettings();
          else { playback.pause(); openInspector(); }
          setShaderGallery(true);
        }} title={title ? draftTitle ?? title : null} editTitle={history.editTitle} previewTitle={previewTitle} effect={draftEffect && draftEffect.id === effect?.id ? draftEffect : effect} previewEffect={previewEffect} editEffect={next => editEffect(effect, next)} layout={layout} playback={playback} capture={editedCapture} cut={cut} shot={shot} updateShot={updateShot} updateCut={state.updateCut} busy={editingLocked} />
      </Workbench>
      {shaderGallery && <GalleryDialog label={title ? 'Title style' : captionSelection ? 'Subtitle style' : 'Background shader'}
        background={!title && !captionSelection} selected={title || captionSelection ? galleryStyle.preset : cut.backgroundShader?.preset ?? 'none'}
        choose={chooseShader} dismiss={() => setShaderGallery(false)} />}
      {videoOpen && <VideoImport key={selected + '/' + capture?.id} cut={cut} beatIndex={beatIndex} time={playback.time}
        close={() => setVideoOpen(false)} insert={(before, after) => {
          setCutSettings(false);
          history.editVideo(before, after);
          if (!layout.panels.inspector.open) layout.change('inspector', { open: true });
          if (playback.view === 'stage') playback.setView('split');
        }} />}
      {scriptOpen && <ScriptDialog save={state.save} dirty={unsaved} restoreScript={state.restoreScript} script={state.script} setScript={state.setScript} storyboard={withCutEditorial(project.storyboard, Object.fromEntries(Object.entries(project.cuts)
          .map(([id, cut]) => [id, drafts[id]?.cut ?? cut])), project.storyboard, capture)}
        useCurrentScript={!state.scriptDirty && project.editorText === undefined && project.scriptDraft === undefined}
        close={() => setScriptOpen(false)} record={storyboard => record(storyboard, true)} status={status} />}
    </div>
  );
}

createRoot(document.getElementById('root')).render(<App />);
