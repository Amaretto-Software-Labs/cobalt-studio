// SPDX-License-Identifier: MIT
import React, { useRef, useState } from 'react';
import { Type } from 'lucide-react';
import { VIDEO_FPS } from './video-clips.mjs';

export const titleLanes = titles => [...new Set([0, ...titles.map(title => title.lane)])].sort((a, b) => b - a);
const endFrame = title => title.startFrame + title.durationFrames;

export function placeTitle(titles, title) {
  function fits(lane) {
    return titles.every(other => other.id === title.id || other.lane !== lane ||
      endFrame(other) <= title.startFrame || endFrame(title) <= other.startFrame);
  }
  if (fits(title.lane)) return title;
  let lane = 0;
  while (!fits(lane)) lane++;
  return { ...title, lane };
}

function shiftTitle(title, mode, delta) {
  if (mode === 'move') return { ...title, startFrame: Math.max(0, title.startFrame + delta) };
  if (mode === 'end') return { ...title, durationFrames: Math.max(1, title.durationFrames + delta) };
  const startFrame = Math.max(0, Math.min(endFrame(title) - 1, title.startFrame + delta));
  return { ...title, startFrame, durationFrames: endFrame(title) - startFrame };
}

function TitleClip({ title, titles, scale, selected, select, edit, busy }) {
  const grip = useRef(null);
  const [draft, setDraft] = useState(null);
  const shown = draft ?? title;
  const name = title.text.trim() || 'Title';

  function begin(event, mode) {
    if (busy || !event.isPrimary || event.button !== 0) return;
    const node = event.currentTarget;
    select(title);
    grip.current = { pointer: event.pointerId, x: event.clientX, mode, width: node.closest('.title-track').clientWidth };
    node.setPointerCapture(event.pointerId);
  }
  function move(event) {
    const gesture = grip.current;
    if (gesture?.pointer !== event.pointerId) return;
    const frames = Math.round((event.clientX - gesture.x) / gesture.width * scale * VIDEO_FPS);
    gesture.next = shiftTitle(title, gesture.mode, frames);
    setDraft(gesture.next);
  }
  function finish(event) {
    const gesture = grip.current;
    if (gesture?.pointer !== event.pointerId) return;
    grip.current = null;
    setDraft(null);
    if (!busy && gesture.next && event.type === 'pointerup') edit(title, placeTitle(titles, gesture.next));
  }
  function keys(event, mode) {
    const direction = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!direction) return;
    event.preventDefault();
    edit(title, placeTitle(titles, shiftTitle(title, mode, direction * (event.shiftKey ? 10 : 1))));
  }

  return <div className={'title-clip' + (selected ? ' selected' : '')} style={{
    left: shown.startFrame / VIDEO_FPS / scale * 100 + '%',
    width: shown.durationFrames / VIDEO_FPS / scale * 100 + '%',
  }}>
    {['move', 'start', 'end'].map(mode => <button key={mode} type="button" className={'title-grip ' + mode}
      aria-label={mode === 'move' ? 'Select title: ' + name : 'Trim title ' + mode + ': ' + name}
      aria-keyshortcuts="ArrowLeft ArrowRight" aria-pressed={mode === 'move' ? selected : undefined}
      title={mode === 'move' ? name : 'Trim title ' + mode} disabled={busy}
      onClick={event => { if (!event.detail) select(title); }} onKeyDown={event => keys(event, mode)}
      onPointerDown={event => begin(event, mode)} onPointerMove={move}
      onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish}>
      {mode === 'move' && name}
    </button>)}
  </div>;
}

export function TitleTracks({ titles, scale, position, selected, select, edit, busy }) {
  return titleLanes(titles).map(lane => <React.Fragment key={lane}>
    <span className="timeline-label"><Type size={13} aria-hidden="true" />{lane ? 'Titles ' + (lane + 1) : 'Titles'}</span>
    <div className="title-track" style={{ '--playhead': position + '%' }}>
      {titles.filter(title => title.lane === lane).map(title => <TitleClip key={title.id} title={title}
        titles={titles} scale={scale} selected={selected === title.id} select={select} edit={edit} busy={busy} />)}
      <span className="playhead" aria-hidden="true" />
    </div>
  </React.Fragment>);
}
