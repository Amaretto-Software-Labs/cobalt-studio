// SPDX-License-Identifier: MIT
import React, { useEffect, useRef, useState } from 'react';
import { Timer, X } from 'lucide-react';
import { validateTitles } from './text-layers.mjs';
import { anchorAt, defaultClock, divisions, linkAnchor, nearestTick, retime, TICKS } from './film-clock.mjs';
import { timingText as t } from './timing-text.mjs';
import './clock.css';

export function TimingField({ item, clock, sound = false, change }) {
  if (!clock) return null;
  const anchor = item.anchor;
  const selected = anchor?.cue ?? (anchor ? ':grid' : '');
  function update(value) {
    const point = !value ? null : value === ':grid' ? { tick: nearestTick(clock,item.startFrame) } : { cue:value };
    change(linkAnchor(item,clock,point,sound));
  }
  return <label className="clock-link">{t.timing}
    <select aria-label={t.timing} value={selected} onChange={event => update(event.target.value)}>
      <option value="">{t.free}</option>
      <option value=":grid">{selected === ':grid' ? t.beat(anchor.tick/TICKS+1) : t.grid}</option>
      {clock.cues.map(c => <option value={c.id} key={c.id}>{c.name}</option>)}
    </select>
  </label>;
}

export function ClockEdit({ cut, playback, history, busy }) {
  const ref = useRef(null);
  const [clock,set] = useState(cut.clock ?? defaultClock), [name, rename] = useState('');
  const [beat, anchor] = useState(true), [error, fail] = useState('');
  useEffect(() => { if (!ref.current?.open) set(cut.clock ?? defaultClock); }, [cut.clock]);
  const change = patch => { fail(''); set({ ...clock, ...patch }); };
  const add = () => {
    const point = beat ? { tick:nearestTick(clock,playback.frame) } : { frame:playback.frame };
    change({ cues:[...clock.cues, { id:crypto.randomUUID(), name:name.trim(), ...point }] });
    rename('');
  };
  const close = () => ref.current.close();
  function save(e) {
    e.preventDefault();
    try {
      const next = retime(cut,clock);
      validateTitles(next.titles);
      history.editCut(next);
      close();
    } catch (e) { fail(e.message); }
  }
  return <>
    <button className="quiet-button" type="button" aria-label={t.open} title={t.open} disabled={busy}
      onClick={() => { playback.pause(); set(cut.clock ?? defaultClock); fail(''); ref.current.showModal(); }}>
      <Timer size={15}/></button>
    <dialog ref={ref} className="script-dialog media-import clock-dialog" aria-label={t.title}>
      <form onSubmit={save}>
        <header className="media-import-heading"><h2>{t.title}</h2></header>
        <div className="media-import-body">
          <div className="clock-inputs">
            <label>{t.bpm}<input type="number" step=".001" min={1} max={480} required value={clock.milliBpm/1000}
              onChange={e => change({ milliBpm: Math.round(Number(e.target.value)*1000) })} /></label>
            <label>{t.origin}<input type="number" step={1} min={0} required value={clock.originFrame}
              onChange={e => change({ originFrame: Math.max(0,Math.round(Number(e.target.value))) })} /></label>
            <label>{t.division}<select value={clock.subdivision} onChange={e => change({ subdivision:Number(e.target.value) })}>
              {divisions.map(d => <option key={d}>{d}</option>)}</select></label>
          </div>
          <label><input type="checkbox" checked={clock.snap} onChange={e => change({ snap:e.target.checked })} /> {t.snap}</label>
          <strong>{t.cueList}</strong>
          <div className="clock-new">
            <input type="text" maxLength={64} aria-label={t.cue} placeholder={t.cue} value={name} onChange={e => rename(e.target.value)} />
            <label><input type="checkbox" checked={beat} onChange={e => anchor(e.target.checked)} /> {t.lock}</label>
            <button type="button" className="button" onClick={add} disabled={!name.trim() || clock.cues.length >= 256 || !clock.milliBpm}>{t.add}</button>
          </div>
          {!clock.cues.length && <p>{t.noCues}</p>}
          {clock.cues.map(c => <div key={c.id} className="clock-cue">
            <strong>{c.name}</strong>
            <span className="mono">{c.tick !== undefined ? t.beat(1+c.tick/TICKS) : t.free}</span>
            <button type="button" className="button" disabled={clock.milliBpm < 1000 || clock.milliBpm > 480000}
              onClick={() => playback.seek(anchorAt(clock,{ cue:c.id }).startFrame/24)}>
              {t.frame(clock.milliBpm >= 1000 && clock.milliBpm <= 480000 ? anchorAt(clock,{ cue:c.id }).startFrame : '…')}</button>
            <button type="button" className="quiet-button" aria-label={t.remove+' '+c.name}
              onClick={() => change({ cues:clock.cues.filter(v => v.id !== c.id) })}><X size={14} /></button>
          </div>)}
        </div>
        <footer className="media-import-footer">
          {error && <span role="alert" className="media-import-error">{error}</span>}
          <div className="dialog-actions">
            <button type="button" className="button" onClick={close}>{t.cancel}</button>
            <button type="submit" className="button primary">{t.apply}</button>
          </div>
        </footer>
      </form>
    </dialog>
  </>;
}

export function CueMarkers({ clock, scale, seek }) {
  if (!clock) return null;
  return <div className="clock-markers" aria-label={t.timeline}>
    {clock.cues.map(c => {
      const frame = anchorAt(clock,{ cue:c.id }).startFrame;
      if (frame > scale*24) return null;
      return <button key={c.id} type="button" title={c.name + ' · ' + t.frame(frame)} aria-label={t.jump+c.name}
        style={{ left: frame/(24*scale)*100+'%' }} onClick={() => seek(frame/24)} />;
    })}
  </div>;
}
