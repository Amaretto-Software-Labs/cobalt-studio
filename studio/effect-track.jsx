// SPDX-License-Identifier: MIT
import React, { useRef, useState } from 'react';
import { FPS } from './composition.mjs';
import { effectNames } from './effects.mjs';

function EffectBar({ effect, beat, index, lane, scale, selected, select, commit, busy }) {
  const grip = useRef(null);
  const [trim, setTrim] = useState(null);
  const length = beat.end - beat.start;
  const shown = trim ?? effect;
  function adjust(edge, value) {
    const step = Math.min(1, 1 / (length * FPS));
    const snapped = Math.round(value / step) * step;
    return edge === 'from'
      ? { ...effect, from: Math.max(0, Math.min(effect.to - step, snapped)) }
      : { ...effect, to: Math.min(1, Math.max(effect.from + step, value >= 1 ? 1 : snapped)) };
  }
  function begin(e, edge) {
    if (busy || e.button !== 0 || !e.isPrimary) return;
    select(beat, effect);
    const track = e.currentTarget.parentElement.parentElement;
    grip.current = { edge, pointer: e.pointerId, x: e.clientX, width: track.clientWidth };
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function move(e) {
    const g = grip.current;
    if (!g || g.pointer !== e.pointerId) return;
    g.result = adjust(g.edge, effect[g.edge] + (e.clientX - g.x) / g.width * scale / length);
    setTrim(g.result);
  }
  function end(e) {
    const g = grip.current;
    if (!g || g.pointer !== e.pointerId) return;
    grip.current = null;
    setTrim(null);
    if (!busy && e.type === 'pointerup' && g.result) commit(beat, effect, g.result);
  }
  function key(e, edge) {
    if (busy || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    e.preventDefault();
    const delta = (e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 1 : 1 / FPS);
    commit(beat, effect, adjust(edge, effect[edge] + delta / length));
  }
  const name = effectNames[effect.type];
  return <div className={'effect-bar' + (selected ? ' selected' : '')} style={{
    top: lane * 22, left: (beat.start + shown.from * length) / scale * 100 + '%',
    width: (shown.to - shown.from) * length / scale * 100 + '%' }}>
    <button className="effect-body" type="button" aria-label={name + ' on beat ' + (index + 1)}
      aria-pressed={selected} disabled={busy} onClick={() => select(beat, effect)}>{name}</button>
    {['from', 'to'].map(edge => <span key={edge} className={'effect-edge ' + edge} tabIndex={busy ? -1 : 0} role="slider"
      aria-label={name + (edge === 'from' ? ' start' : ' end') + ' on beat ' + (index + 1)}
      aria-valuemin={0} aria-valuemax={length} aria-valuenow={shown[edge] * length} aria-disabled={busy}
      aria-valuetext={(shown[edge] * length).toFixed(2) + ' seconds'} title={(shown[edge] * length).toFixed(2) + ' s'}
      onPointerDown={e => begin(e, edge)} onPointerMove={move} onPointerUp={end} onPointerCancel={end}
      onLostPointerCapture={end} onKeyDown={e => key(e, edge)} />)}
    {trim && <output className="duration-tip">{(trim[grip.current.edge] * length).toFixed(2)} s</output>}
  </div>;
}

export function EffectTrack({ timeline, cut, scale, selectedId, select, commit, busy, position }) {
  const lanes = Math.max(1, ...cut.shots.map(s => s.effects?.length ?? 0));
  return <div className="effect-track" style={{ minHeight: lanes * 22, '--playhead': position + '%' }}>
    {timeline.map((beat, i) => cut.shots[i]?.effects?.map((effect, lane) => <EffectBar key={beat.id + '/' + effect.id}
      effect={effect} beat={beat} index={i} lane={lane} scale={scale} selected={effect.id === selectedId}
      select={select} commit={commit} busy={busy} />))}
    {!!timeline.length && <span className="playhead" aria-hidden="true" />}
  </div>;
}
