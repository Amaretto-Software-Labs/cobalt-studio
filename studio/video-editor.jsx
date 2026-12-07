// SPDX-License-Identifier: MIT
import React, { useEffect, useRef, useState } from 'react';
import { SelectMenu } from './select-menu.jsx';
import { InspectorSection } from './inspector-section.jsx';
import { Film, Trash2 } from 'lucide-react';
import { clipFrames, fitsLane, trimVideo, VIDEO_FPS } from './video-clips.mjs';

export function VideoImport({ cut, beatIndex, time, close, insert }) {
  const dialog = useRef(null), request = useRef(null);
  const [file, setFile] = useState(null), [place, setPlace] = useState('after');
  const [loading, setLoading] = useState(false), [error, setError] = useState('');
  useEffect(() => { dialog.current.showModal(); return () => request.current?.abort(); }, []);
  async function submit(event) {
    event.preventDefault();
    if (!file || loading) return;
    const controller = new AbortController();
    request.current = controller;
    setLoading(true); setError('');
    try {
      const response = await fetch('/api/videos', { method: 'POST', body: file, signal: controller.signal });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      const video = { asset: result.asset, frames: result.frames, name: file.name.slice(0, 200),
        inFrame: 0, outFrame: result.frames, fadeIn: 0, fadeOut: 0 };
      const clip = { id: crypto.randomUUID(), video };
      if (place === 'after' || place === 'before') {
        Object.assign(clip, { lane: 0, index: Math.max(0, beatIndex + (place === 'after' ? 1 : 0)) });
      } else {
        const lane = Number(place);
        Object.assign(clip, { lane, startFrame: Math.round(time * VIDEO_FPS) });
        if (!fitsLane(cut.videoLanes?.[lane - 1] ?? [], clip)) throw new Error('That lane already has footage here. Choose a new lane.');
      }
      insert(null, clip);
      close();
    } catch (e) { if (!controller.signal.aborted) setError(e.message); }
    finally { if (!controller.signal.aborted) setLoading(false); }
  }
  return <dialog className="script-dialog video-import" ref={dialog} onClose={close} aria-label="Add video">
    <form onSubmit={submit}><h2>Add video</h2>
      <label>Video file<input type="file" accept=".mp4,.mov,.webm,video/mp4,video/quicktime,video/webm" disabled={loading}
        onChange={e => setFile(e.target.files[0])} /></label>
      <div className="select-field">Placement
        <SelectMenu label="Placement" value={place} disabled={loading} options={[
          { value: 'after', label: 'Picture · after selected beat' },
          { value: 'before', label: 'Picture · before selected beat' },
          ...(cut.videoLanes ?? []).map((_, i) => ({ value: i + 1, label: 'Video ' + (i + 1) + ' · at playhead' })),
          { value: (cut.videoLanes?.length ?? 0) + 1, label: 'New video lane · at playhead' },
        ]} onChange={value => { setPlace(value); setError(''); }} />
      </div>
      <p className="timing-note">Studio imports the picture at 24 fps. Film playback and MP4 export are silent.</p>
      {error && <p role="alert">{error}</p>}
      <div className="dialog-actions"><button type="button" className="button" onClick={close}>Cancel</button>
        <button type="submit" className="button primary" disabled={!file || loading}>{loading ? 'Importing…' : 'Insert video'}</button></div>
    </form></dialog>;
}

function Seconds({ label, frames, change, min, max }) {
  const seconds = Number((frames / VIDEO_FPS).toFixed(3));
  const [text, setText] = useState(String(seconds));
  useEffect(() => setText(String(seconds)), [seconds]);
  function commit() {
    const value = Number(text);
    if (text.trim() && Number.isFinite(value)) {
      const next = Math.max(min, Math.min(max, Math.round(value * VIDEO_FPS)));
      const accepted = next === frames || change(next);
      setText(accepted ? String(Number((next / VIDEO_FPS).toFixed(3))) : String(seconds));
    } else setText(String(seconds));
  }
  return <label className="clip-field">{label}<input type="number" step="any" value={text}
    onChange={e => setText(e.target.value)} onBlur={commit} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} /></label>;
}

export function VideoInspector({ item, cut, beatIndex, time, edit, busy }) {
  const { video } = item, length = clipFrames(video);
  const [error, setError] = useState('');
  function change(patch) {
    const next = { ...item, ...patch };
    if (next.lane && !fitsLane(cut.videoLanes?.[next.lane - 1] ?? [], next)) {
      setError('This placement overlaps another clip on the same lane.');
      return false;
    }
    setError('');
    edit(item, next);
    return true;
  }
  return <aside className="inspector"><div className="panel-title"><h2><Film size={15} />Video clip</h2></div>
    <fieldset className="inspector-fields" disabled={busy}><InspectorSection title="Placement">
      <strong>{video.name}</strong>
      <div className="clip-field">Lane
        <SelectMenu label="Lane" value={item.lane} disabled={busy} options={[
          { value: 0, label: 'Picture' },
          ...(cut.videoLanes ?? []).map((_, i) => ({ value: i + 1, label: 'Video ' + (i + 1) })),
          { value: (cut.videoLanes?.length ?? 0) + 1, label: 'New video lane' },
        ]} onChange={lane => change(lane
          ? { lane, startFrame: item.startFrame ?? Math.round(time * VIDEO_FPS) }
          : { lane, index: Math.max(0, beatIndex) })} />
      </div>
      {item.lane > 0 && <Seconds label="Timeline start (s)" frames={item.startFrame} min={0} max={Number.MAX_SAFE_INTEGER}
        change={startFrame => change({ startFrame })} />}
    </InspectorSection><InspectorSection title="Trim">
      <Seconds label="Source in (s)" frames={video.inFrame} min={0} max={video.outFrame - 1}
        change={frame => change({ video: trimVideo(video, frame, video.outFrame) })} />
      <Seconds label="Source out (s)" frames={video.outFrame} min={video.inFrame + 1} max={video.frames}
        change={frame => change({ video: trimVideo(video, video.inFrame, frame) })} />
    </InspectorSection><InspectorSection title="Transitions">
      <Seconds label="Fade in (s)" frames={video.fadeIn} min={0} max={length - video.fadeOut} change={fadeIn => change({video:{...video, fadeIn}})} />
      <Seconds label="Fade out (s)" frames={video.fadeOut} min={0} max={length - video.fadeIn} change={fadeOut => change({video:{...video, fadeOut}})} />
    </InspectorSection>
      {error && <p role="alert">{error}</p>}
      <button type="button" className="button" onClick={() => edit(item, null)}><Trash2 size={14} />Remove clip</button>
    </fieldset></aside>;
}
