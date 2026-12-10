// SPDX-License-Identifier: MIT
import React, { useRef, useState } from 'react';
import { PanelsTopLeft } from 'lucide-react';
import { VIDEO_FPS } from './video-clips.mjs';

const endFrame = surface => surface.startFrame + surface.durationFrames;

export function projectionLanes(surfaces) {
  const lanes = [];
  for (const surface of [...surfaces].sort((a, b) => a.startFrame - b.startFrame)) {
    const lane = lanes.find(lane => endFrame(lane.at(-1)) <= surface.startFrame);
    if (lane) lane.push(surface);
    else lanes.push([surface]);
  }
  return lanes;
}

function timing(surface, mode, delta) {
  let { startFrame, durationFrames, keyframes } = surface;
  const end = endFrame(surface);
  if (mode === 'move') startFrame = Math.max(0, startFrame + delta);
  if (mode === 'end') durationFrames = Math.max(1, durationFrames + delta);
  if (mode === 'start') {
    startFrame = Math.max(0, Math.min(end - 1, startFrame + delta));
    durationFrames = end - startFrame;
    keyframes = keyframes?.map(item => ({ ...item, frame: item.frame + surface.startFrame - startFrame }));
  }
  return { startFrame, durationFrames, keyframes: keyframes?.filter(item => item.frame >= 0 && item.frame < durationFrames) };
}

function SurfaceClip({ surface, trackScale, selected, select, edit, busy }) {
  const drag = useRef(null);
  const [draft, setDraft] = useState(null);
  const shown = draft ?? surface;
  return <div className={'title-clip projection-clip' + (selected ? ' selected' : '')} style={{
    left: shown.startFrame / VIDEO_FPS / trackScale * 100 + '%',
    width: shown.durationFrames / VIDEO_FPS / trackScale * 100 + '%',
  }}>
    {['move', 'start', 'end'].map(mode => <button key={mode} type="button" className={'title-grip ' + mode}
      aria-label={mode === 'move' ? 'Select surface: ' + surface.name : 'Trim surface ' + mode + ': ' + surface.name}
      aria-keyshortcuts="ArrowLeft ArrowRight" aria-pressed={mode === 'move' ? selected : undefined}
      title={mode === 'move' ? surface.name : 'Trim surface ' + mode} disabled={busy}
      onClick={event => { if (!event.detail) select(surface); }}
      onPointerDown={event => {
        if (!event.isPrimary || event.button !== 0) return;
        select(surface);
        drag.current = { pointer: event.pointerId, x: event.clientX, width: event.currentTarget.closest('.projection-track').clientWidth };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={event => {
        const gesture = drag.current;
        if (gesture?.pointer !== event.pointerId) return;
        const delta = Math.round((event.clientX - gesture.x) / gesture.width * trackScale * VIDEO_FPS);
        gesture.next = delta ? timing(surface, mode, delta) : null;
        setDraft(gesture.next);
      }}
      onPointerUp={event => {
        const gesture = drag.current;
        if (gesture?.pointer === event.pointerId && gesture.next) edit(surface, gesture.next);
      }}
      onLostPointerCapture={() => { drag.current = null; setDraft(null); }}
      onKeyDown={event => {
        const direction = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
        if (!direction) return;
        event.preventDefault();
        edit(surface, timing(surface, mode, direction * (event.shiftKey ? 10 : 1)));
      }}>
      {mode === 'move' && surface.name}
    </button>)}
  </div>;
}

export function ProjectionTracks({ lanes, scale, position, selected, select, edit, busy }) {
  return lanes.map((lane, index) => <React.Fragment key={index}>
    <span className="timeline-label"><PanelsTopLeft size={13} aria-hidden="true" />{index ? 'Surfaces ' + (index + 1) : 'Surfaces'}</span>
    <div className="title-track projection-track" style={{ '--playhead': position + '%' }}>
      {lane.map(item => <SurfaceClip key={item.id} surface={item} trackScale={scale}
        selected={item.id === selected} select={select} edit={edit} busy={busy} />)}
      <span className="playhead" aria-hidden="true" />
    </div>
  </React.Fragment>);
}
