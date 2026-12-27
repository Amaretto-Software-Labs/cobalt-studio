// SPDX-License-Identifier: MIT
import { TimingField } from './clock-editor.jsx';
import { SoundDialog, MixControls } from './sound-editor.jsx';
import { soundText } from './sound-text.mjs';
import { hostFetch, useHostCapability } from './host.mjs';
import React, { useEffect, useRef, useState } from 'react';
import { Music, Trash2 } from 'lucide-react';
import { InspectorSection } from './inspector-section.jsx';
import { MediaFilePicker } from './media-file-picker.jsx';
import { Seconds } from './seconds-field.jsx';
import { clipFrames, VIDEO_FPS } from './video-clips.mjs';
import './media-import.css';

const audioExtensions = ['.wav', '.mp3', '.m4a', '.aac', '.flac', '.ogg', '.mp4', '.mov', '.webm'];
const audioTypes = ['audio/wav', 'audio/mpeg', 'audio/mp4', 'audio/aac', 'audio/flac', 'audio/ogg', 'video/mp4', 'video/quicktime', 'video/webm'];

export function AudioImport({ time, close, insert }) {
  const dialog = useRef(null), request = useRef(null);
  const [file, setFile] = useState(null);
  const [loading, setLoading] = useState(false), [error, setError] = useState('');
  const startFrame = Math.round(time * VIDEO_FPS);

  useEffect(() => {
    dialog.current.showModal();
    return () => request.current?.abort();
  }, []);

  function cancel() {
    request.current?.abort();
    dialog.current.close();
  }

  async function submit(event) {
    event.preventDefault();
    if (!file || loading) return;
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setError('');
    try {
      const response = await hostFetch('/api/audio', { method: 'POST', body: file, signal: controller.signal });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      insert({ id: crypto.randomUUID(), asset: result.asset, name: file.name.slice(0, 200), frames: result.frames,
        startFrame, inFrame: 0, outFrame: result.frames, volume: 1, fadeIn: 0, fadeOut: 0 });
      dialog.current.close();
    } catch (e) {
      if (!controller.signal.aborted) setError(e.message);
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }

  return <dialog className="script-dialog media-import" ref={dialog} onClose={close}
    onCancel={event => { event.preventDefault(); cancel(); }} aria-labelledby="audio-import-heading">
    <form onSubmit={submit}>
      <header className="media-import-heading"><h2 id="audio-import-heading">Add audio</h2></header>
      <div className="media-import-body">
        <MediaFilePicker file={file} kind="audio" disabled={loading} icon={Music}
          formats="Audio files or an MP4, MOV, or WebM recording" types={audioTypes} extensions={audioExtensions}
          select={selected => { setFile(selected); setError(''); }} fail={setError} />
        <p className="media-import-note">Starts at playhead · {Number((startFrame / VIDEO_FPS).toFixed(3))} s</p>
      </div>
      <footer className="media-import-footer">
        {error && <p className="media-import-error" role="alert">{error}</p>}
        <div className="dialog-actions">
          <button type="button" className="button" onClick={cancel}>Cancel</button>
          <button type="submit" className="button primary" disabled={!file || loading}>
            {loading ? 'Importing…' : 'Insert audio'}
          </button>
        </div>
      </footer>
    </form>
  </dialog>;
}

export function AudioInspector({ item, cut, playback, update, edit, busy }) {
  const [dialog,open] = useState(false);
  const allowEffects = useHostCapability('soundDesign');
  const length = clipFrames(item);
  const volume = Math.round(item.volume * 100);
  function change(patch) {
    edit({ ...item, ...patch });
    return true;
  }
  function trim(inFrame, outFrame) {
    const length = outFrame - inFrame;
    const fadeIn = Math.min(item.fadeIn, length);
    return change({ inFrame, outFrame, fadeIn, fadeOut: Math.min(item.fadeOut, length - fadeIn) });
  }

  return <aside className="inspector">
    <div className="panel-title"><h2><Music size={15} />Audio clip</h2></div>
    <fieldset className="inspector-fields" disabled={busy}>
      <InspectorSection title="Placement">
        <strong className="audio-clip-name">{item.name}</strong>
        {item.sound && allowEffects && <button className="button" type="button" onClick={() => { playback.pause(); open(true); }}>{soundText.edit}</button>}
        <TimingField clock={cut.clock} item={item} change={edit} sound />
        <Seconds label="Timeline start (s)" frames={item.startFrame} min={0} max={Number.MAX_SAFE_INTEGER - length}
          change={startFrame => change({ startFrame, anchor: undefined, sampleOffset: 0 })} />
      </InspectorSection>
      <InspectorSection title="Trim">
        <Seconds label="Source in (s)" frames={item.inFrame} min={0} max={item.outFrame - 1}
          change={inFrame => trim(inFrame, item.outFrame)} />
        <Seconds label="Source out (s)" frames={item.outFrame} min={item.inFrame + 1} max={item.frames}
          change={outFrame => trim(item.inFrame, outFrame)} />
      </InspectorSection>
      <InspectorSection title="Sound">
        <label className="clip-field">Volume
          <input type="range" min="0" max="100" step="1" value={volume} aria-valuetext={volume + '%'}
            onChange={event => change({ volume: Number(event.target.value) / 100 })} />
          <span aria-hidden="true">{volume}%</span>
        </label>
        <Seconds label="Fade in (s)" frames={item.fadeIn} min={0} max={length - item.fadeOut}
          change={fadeIn => change({ fadeIn })} />
        <Seconds label="Fade out (s)" frames={item.fadeOut} min={0} max={length - item.fadeIn}
          change={fadeOut => change({ fadeOut })} />
      </InspectorSection>
      <MixControls cut={cut} frames={Math.ceil(playback.duration*24-1e-8)} item={item} change={change} update={update} />
      {dialog && <SoundDialog item={item} cut={cut} time={playback.time} close={() => open(false)} insert={edit} />}
      <button type="button" className="button" onClick={() => edit(null)}><Trash2 size={14} />Remove clip</button>
    </fieldset>
  </aside>;
}
