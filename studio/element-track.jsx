// SPDX-License-Identifier: MIT
import React, { useRef, useState } from 'react';
import { elementAnimationTargets, isDepthAnimation } from './element-animations.mjs';
import { elementClipFrames } from './composition.mjs';
import { VIDEO_FPS } from './video-clips.mjs';
import { animationLabels } from './element-inspector.jsx';

function AnimationBar({ item, beat, frames, lane, scale, selected, select, edit, busy }) {
  const drag = useRef(null);
  const ignoreClick = useRef(false);
  const [draftStart, setDraftStart] = useState(null);
  const start = draftStart ?? item.startFrame;
  const { first, count: clipFrames } = frames;
  const label = elementAnimationTargets(item).map(id => beat.elements?.find(element => element.id === id)?.label || id).join(', ');
  const animation = animationLabels[item.preset];
  if (start >= clipFrames) return null;
  const duration = Math.min(item.durationFrames, clipFrames - start);

  function adjustedStart(offset) {
    return Math.max(0, Math.min(Math.max(0, clipFrames - item.durationFrames), item.startFrame + offset));
  }

  function retime(startFrame) {
    const durationFrames = Math.min(item.durationFrames, clipFrames - startFrame);
    const next = { ...item, startFrame, durationFrames };
    if (isDepthAnimation(item)) {
      next.liftFrames = Math.min(item.liftFrames, durationFrames);
      next.returnFrames = Math.min(item.returnFrames, durationFrames - next.liftFrames);
    }
    if (startFrame !== item.startFrame) edit(beat, item, next);
    select(beat, startFrame === item.startFrame ? item : next);
  }

  function begin(event) {
    if (busy || !event.isPrimary || event.button !== 0) return;
    ignoreClick.current = false;
    drag.current = { pointer: event.pointerId, x: event.clientX, width: event.currentTarget.parentElement.clientWidth };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function move(event) {
    const gesture = drag.current;
    if (!gesture || event.pointerId !== gesture.pointer) return;
    const dx = event.clientX - gesture.x;
    if (!ignoreClick.current && Math.abs(dx) < 3) return;
    ignoreClick.current = true;
    gesture.startFrame = adjustedStart(Math.round(dx / gesture.width * scale * VIDEO_FPS));
    setDraftStart(gesture.startFrame);
  }

  function end(event) {
    const gesture = drag.current;
    if (!gesture || event.pointerId !== gesture.pointer) return;
    drag.current = null;
    setDraftStart(null);
    if (busy || event.type !== 'pointerup' || gesture.startFrame === undefined) return;
    retime(gesture.startFrame);
  }

  return <button type="button" className="element-timing"
    aria-label={animation + ' on ' + label} aria-pressed={selected} aria-keyshortcuts="ArrowLeft ArrowRight"
    title={label + ' · ' + animation} disabled={busy}
    style={{ left: ((first + start) / VIDEO_FPS) / scale * 100 + '%',
      width: duration / VIDEO_FPS / scale * 100 + '%', top: lane * 22 }}
    onPointerDown={begin} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}
    onClick={event => { if (!event.detail || !ignoreClick.current) select(beat, item); }}
    onKeyDown={event => {
      if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
      event.preventDefault();
      const direction = event.key === 'ArrowLeft' ? -1 : 1;
      retime(adjustedStart(direction * (event.shiftKey ? VIDEO_FPS : 1)));
    }}>{label} · {animation}</button>;
}

export function ElementTrack({ presentation, cut, scale, position, elements, busy }) {
  const timeline = presentation.timeline;
  const animationsByBeat = new Map(cut.shots.map(shot => [shot.beatId, shot.elementAnimations ?? []]));
  const lanes = Math.max(1, ...timeline.map(beat => animationsByBeat.get(beat.id)?.length ?? 0));
  return <div className="element-track" style={{ minHeight: lanes * 22, '--playhead': position + '%' }}>
    {timeline.map((beat, index) => animationsByBeat.get(beat.id)?.map((item, lane) => <AnimationBar
      key={beat.id + '/' + item.id} item={item} beat={beat} frames={elementClipFrames(presentation, index)} lane={lane} scale={scale}
      selected={elements?.scope === cut.id + '/' + beat.id && elements.animationId === item.id} select={elements.selectAnimation}
      edit={elements.edit} busy={busy} />))}
    {!!timeline.length && <span className="playhead" aria-hidden="true" />}
  </div>;
}
