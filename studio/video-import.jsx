// SPDX-License-Identifier: MIT
import { MAX_SURFACES } from './projection-surfaces.mjs';
import { hostFetch } from './host.mjs';
import React, { useEffect, useRef, useState } from 'react';
import { FileVideo } from 'lucide-react';
import { MediaFilePicker } from './media-file-picker.jsx';
import { fitsLane, VIDEO_FPS } from './video-clips.mjs';
import './media-import.css';

const videoTypes = ['video/mp4', 'video/quicktime', 'video/webm'];
const videoExtensions = ['.mp4', '.mov', '.webm'];

function PlacementOption({ value, place, change, children }) {
  return <label className="video-placement-option">
    <input type="radio" name="video-placement" checked={place === value} onChange={() => change(value)} />
    {children}
  </label>;
}

export function VideoImport({ cut, beatIndex, time, close, insert, surface, initialPlacement = 'after', attach }) {
  const dialog = useRef(null), request = useRef(null);
  const [file, setFile] = useState(null), [place, setPlace] = useState(initialPlacement);
  const [loading, setLoading] = useState(false), [error, setError] = useState('');
  const lanes = cut.videoLanes ?? [];
  const surfacePlacement = place === 'surface' || place === 'new-surface';
  const option = { place, change: value => { setPlace(value); setError(''); } };
  const playheadFrame = Math.round(time * VIDEO_FPS);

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
      const response = await hostFetch('/api/videos', { method: 'POST', body: file, signal: controller.signal });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      const video = { asset: result.asset, frames: result.frames, name: file.name.slice(0, 200),
        inFrame: 0, outFrame: result.frames, fadeIn: 0, fadeOut: 0 };
      if (surfacePlacement) {
        attach(video, place === 'surface' ? surface : null);
        dialog.current.close();
        return;
      }
      const clip = { id: crypto.randomUUID(), video };
      if (typeof place === 'number') {
        Object.assign(clip, { lane: place, startFrame: playheadFrame });
        if (!fitsLane(lanes[place - 1] ?? [], clip)) {
          throw new Error('This clip overlaps footage on the selected lane. Choose another lane.');
        }
      } else {
        Object.assign(clip, { lane: 0, index: Math.max(0, beatIndex + (place === 'after' ? 1 : 0)) });
      }
      insert(null, clip);
      dialog.current.close();
    } catch (e) {
      if (!controller.signal.aborted) setError(e.message);
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }

  return <dialog className="script-dialog media-import" ref={dialog} onClose={close}
    onCancel={event => { event.preventDefault(); cancel(); }} aria-labelledby="media-import-heading">
    <form onSubmit={submit}>
      <header className="media-import-heading"><h2 id="media-import-heading">Add video</h2></header>
      <div className="media-import-body">
        <MediaFilePicker file={file} kind="video" disabled={loading} icon={FileVideo}
          formats="MP4, MOV, or WebM" types={videoTypes} extensions={videoExtensions}
          select={selected => { setFile(selected); setError(''); }} fail={setError} />

        <fieldset className="video-placement" disabled={loading}>
          <legend>Placement</legend>
          <div className="video-placement-group" role="group" aria-label="Projection surface">
            {surface && <PlacementOption value="surface" {...option}>Selected surface: {surface.name || 'Projection surface'}</PlacementOption>}
            {(cut.projectionSurfaces?.length ?? 0) < MAX_SURFACES && <PlacementOption value="new-surface" {...option}>New projection surface</PlacementOption>}
          </div>
          <div className="video-placement-group" role="group" aria-labelledby="video-clips-lane">
            <div className="video-placement-heading">
              <strong id="video-clips-lane">Clips</strong>
              {beatIndex >= 0 && <span>Selected clip {beatIndex + 1}</span>}
            </div>
            {beatIndex >= 0 ? <div className="video-placement-options">
              <PlacementOption value="before" {...option}>Before selected clip</PlacementOption>
              <PlacementOption value="after" {...option}>After selected clip</PlacementOption>
            </div> : <PlacementOption value="after" {...option}>Start of timeline</PlacementOption>}
          </div>
          <div className="video-placement-group" role="group" aria-labelledby="video-overlay-lane">
            <div className="video-placement-heading">
              <strong id="video-overlay-lane">Video overlay</strong>
              <span>At playhead · {Number((playheadFrame / VIDEO_FPS).toFixed(3))} s</span>
            </div>
            <div className="video-placement-options">
              {lanes.map((_, i) => <PlacementOption key={i} value={i + 1} {...option}>Video {i + 1}</PlacementOption>)}
              <PlacementOption value={lanes.length + 1} {...option}>New video lane</PlacementOption>
            </div>
          </div>
        </fieldset>
        <p className="media-import-note">Video imports at 24 fps. Import embedded audio separately.</p>
      </div>
      <footer className="media-import-footer">
        {error && <p className="media-import-error" role="alert">{error}</p>}
        <div className="dialog-actions">
          <button type="button" className="button" onClick={cancel}>Cancel</button>
          <button type="submit" className="button primary" disabled={!file || loading}>
            {loading ? 'Importing…' : surfacePlacement ? 'Attach video' : 'Insert video'}
          </button>
        </div>
      </footer>
    </form>
  </dialog>;
}
