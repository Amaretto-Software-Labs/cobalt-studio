// SPDX-License-Identifier: MIT
import { ClipThumbnail } from './clip-thumbnail.jsx';
import React, { useRef, useState } from 'react';
import { FPS } from './composition.mjs';

export function BeatTrack({ timeline, currentBeat, select, playback, cut, commit, capture, scale, busy }) {
  const track = useRef(null);
  const drag = useRef(null);
  const ignoreClick = useRef(false);
  const [preview, setPreview] = useState(null);

  const maxLength = beat => beat.video ? (beat.video.frames - beat.video.inFrame) / FPS : capture.duration + 30;
  function editLength(beat, length) {
    const seconds = Math.max(1 / FPS, Math.min(maxLength(beat), Math.round(length * FPS) / FPS));
    return { beat, length: seconds };
  }
  function begin(event, beat, resizing) {
    if (busy || !event.isPrimary || event.button !== 0) return;
    ignoreClick.current = false;
    const rect = track.current.getBoundingClientRect();
    drag.current = { cut, beat, resizing, x: event.clientX, rect, pointer: event.pointerId };
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function move(event) {
    const gesture = drag.current;
    if (!gesture || event.pointerId !== gesture.pointer) return;
    const dx = event.clientX - gesture.x;
    if (!gesture.edit && Math.abs(dx) < 3) return;
    playback.pause();
    ignoreClick.current = true;
    const { beat, rect } = gesture;
    if (gesture.resizing) {
      gesture.edit = editLength(beat, beat.end - beat.start + dx / rect.width * scale);
    } else {
      const other = timeline.filter(item => item.id !== beat.id);
      const pointerTime = (event.clientX - rect.left) / rect.width * scale;
      const to = other.filter(item => {
        const middle = (item.start + item.end) / 2;
        return dx > 0 ? pointerTime >= middle : pointerTime > middle;
      }).length;
      gesture.edit = { beat, to, marker: other[to]?.start ?? timeline.at(-1).end };
    }
    setPreview(gesture.edit);
  }
  function end(event) {
    const gesture = drag.current;
    if (!gesture || event.pointerId !== gesture.pointer) return;
    drag.current = null;
    setPreview(null);
    if (event.type === 'pointerup' && gesture.edit && gesture.cut === cut && !busy) commit(gesture.edit);
  }
  function keys(event, beat, index, resizing) {
    if (!['ArrowLeft', 'ArrowRight'].includes(event.key) || busy || (!resizing && !event.altKey)) return;
    event.preventDefault();
    playback.pause();
    const delta = event.key === 'ArrowLeft' ? -1 : 1;
    commit(resizing ? editLength(beat, beat.end - beat.start + delta * (event.shiftKey ? 1 : 1 / FPS))
      : { beat, to: Math.max(0, Math.min(timeline.length - 1, index + delta)) });
  }
  const pointerEvents = { onPointerMove: move, onPointerUp: end, onPointerCancel: end, onLostPointerCapture: end };
  return <div ref={track} className="clips" style={{ '--playhead': playback.time / scale * 100 + '%' }}>
    {timeline.map((beat, index) => {
      const length = beat.end - beat.start;
      const resizing = preview?.beat.id === beat.id && preview.length !== undefined;
      const shownLength = resizing ? preview.length : length;
      return <div key={beat.id} className={'clip-group' + (resizing ? ' resizing' : '')}
        style={{ left: beat.start / scale * 100 + '%', width: shownLength / scale * 100 + '%' }}>
        <button type="button" className={'clip' + (beat.id === currentBeat?.id ? ' active' : '')}
          title={beat.caption + ' · Drag to reorder'} aria-label={'Jump to clip ' + (index + 1)}
          aria-keyshortcuts="Alt+ArrowLeft Alt+ArrowRight" onPointerDown={e => begin(e, beat, false)} {...pointerEvents}
          onKeyDown={e => keys(e, beat, index, false)} onClick={e => { if (!e.detail || !ignoreClick.current) select(beat); }}>
          <ClipThumbnail capture={capture} beat={beat} />
          <span className="mono">{String(index + 1).padStart(2, '0')}</span><span>{beat.caption}</span>
        </button>
        <div className="beat-edge" role="slider" aria-label={'Duration of clip ' + (index + 1)}
          aria-valuemin={1 / FPS} aria-valuemax={maxLength(beat)} aria-valuenow={shownLength}
          aria-valuetext={shownLength.toFixed(2) + ' seconds'} aria-disabled={busy} tabIndex={busy ? -1 : 0}
          title={'Drag to change duration · ' + length.toFixed(2) + ' s'}
          onPointerDown={e => begin(e, beat, true)} {...pointerEvents} onKeyDown={e => keys(e, beat, index, true)} />
      </div>;
    })}
    {preview?.marker !== undefined && <span className="drop-mark" style={{ left: preview.marker / scale * 100 + '%' }} />}
    {preview?.length !== undefined && <output className="duration-tip"
      style={{ left: Math.min(93, (preview.beat.start + preview.length) / scale * 100) + '%' }}>{preview.length.toFixed(2)} s</output>}
    {!timeline.length && <span className="unrecorded-clip">No take</span>}
    {!!timeline.length && <span className="playhead" aria-hidden="true" />}
  </div>;
}
