// SPDX-License-Identifier: MIT
import React from 'react';
import { X, Plus } from 'lucide-react';
import { InspectorSection } from './inspector-section.jsx';
import { MotionPath } from './motion-path.jsx';
import { motionText as t } from './motion-text.mjs';
import { curves, titlePose, editKey } from './motion.mjs';
import './motion.css';

function Value({ name, value, min, max, step = 'any', change }) {
  return <input key={value} aria-label={name} type="number" defaultValue={value} min={min} max={max} step={step}
    onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}
    onBlur={e => {
      if (e.target.validity.valid && Number.isFinite(e.target.valueAsNumber)) change(e.target.valueAsNumber);
      else e.target.value = value;
    }} />;
}

export function BenchmarkFields({ title, change }) {
  const g = title.graphic;
  const set = patch => change({ graphic: { ...g, ...patch } });
  const update = (index, patch) => set({ rows: g.rows.map((r,i) => i === index ? { ...r, ...patch } : r) });
  const last = g.delay + Math.max(...g.rows.map(r => r.ms)) * g.slowdown * 24/1000;
  return <InspectorSection title={t.graphic} className="text-style-fields motion-fields">
    <label>{t.subtitle}<textarea rows={2} maxLength={240} value={g.subtitle} onChange={e => set({ subtitle: e.target.value })} /></label>
    <p>{t.marker}</p>
    <label>{t.note}<textarea rows={2} maxLength={240} value={g.note} onChange={e => set({ note: e.target.value })} /></label>
    <div className="motion-rows">
      <strong>{t.label}</strong><strong>{t.milliseconds}</strong><span />
      {g.rows.map((r,i) => <React.Fragment key={i}>
        <input aria-label={t.label + ' ' + (i+1)} type="text" maxLength={64} value={r.label} onChange={e => update(i,{ label:e.target.value })} />
        <Value name={t.milliseconds + ' ' + (i+1)} min={.0001} max={1e6} value={r.ms} change={ms => update(i,{ ms })} />
        <button type="button" className="quiet-button" aria-label={t.remove + ' ' + (i+1)} disabled={g.rows.length < 2}
          onClick={() => set({ rows: g.rows.filter((_,index) => i !== index) })}><X size={12}/></button>
      </React.Fragment>)}
    </div>
    <button className="button" type="button" disabled={g.rows.length >= 8}
      onClick={() => set({ rows: [...g.rows,{ label:t.run(g.rows.length + 1), ms:10 }] })}><Plus size={13} />{t.add}</button>
    <label>{t.slowdown}<Value name={t.slowdown} value={g.slowdown} min={.01} max={10000} change={slowdown => set({ slowdown })} /></label>
    <label>{t.delay}<Value name={t.delay} value={g.delay} min={0} max={1440} step={1} change={delay => set({ delay })} /></label>
    {last > title.durationFrames - 1 && <p role="status">{t.clipped}</p>}
    <label><input type="checkbox" checked={g.opaque} onChange={e => set({ opaque:e.target.checked })}/>{t.opaque}</label>
  </InspectorSection>;
}

export function MotionFields({ title, change, playback }) {
  const n = playback.frame - title.startFrame;
  const exists = title.keys?.find(k => k.frame === n);
  const pose = titlePose(title,n);
  const next = title.keys?.find(k => k.frame > n);
  const add = (patch,group) => change({ keys: editKey(title,n,patch).keys },group);
  const enabled = n >= 0 && n < title.durationFrames;
  return <InspectorSection title={t.timing} initialOpen={false} className="text-style-fields motion-fields">
    {!title.graphic && <label>{t.entrance}<select aria-label={t.entrance} value={title.style.entrance ?? 'fade'}
      onChange={e => change({ style: { ...title.style, entrance: e.target.value, entranceFrames: title.style.entranceFrames || 12 } })}>
      {['fade','reveal','stagger'].map(key => <option key={key} value={key}>{t[key]}</option>)}
    </select></label>}
    {!title.graphic && title.style.entrance === 'reveal' && <label>{t.soft}
      <input aria-label={t.soft} type="range" min={0} max={180} value={title.style.feather ?? 0}
        onChange={e => change({ style:{ ...title.style,feather:Number(e.target.value) } },'feather')}/>
      <output>{title.style.feather ?? 0}</output>
    </label>}
    <div className="motion-keys">{title.keys?.map(key =>
      <button className="button" type="button" key={key.frame} aria-label={t.jump(key.frame)} aria-pressed={key === exists}
        disabled={key.frame >= title.durationFrames}
        onClick={() => playback.seek((title.startFrame + key.frame)/24)}>{key.frame}</button>)}</div>
    <p>{enabled ? t.position(n) : t.outside}</p>
    {enabled && <button type="button" className="button" disabled={!exists && title.keys?.length >= 128}
      onClick={() => add(exists ? null : {})}>{exists ? t.drop : t.cue}</button>}
    {exists && <>
      {['x','y','opacity'].map(k => <label key={k}>{t[k]}<input aria-label={t[k]} type="range" min={0} max={1}
        step=".001" value={pose[k]} onChange={e => add({ [k]:Number(e.target.value) })} /></label>)}
      <label>{t.curve}<select aria-label={t.curve} value={exists.curve} onChange={e => add({ curve:e.target.value })}>
        {curves.map(key => <option key={key} value={key}>{t[key]}</option>)}
      </select></label>
      {next && exists.curve !== 'hold' && <MotionPath from={exists} to={next}
        change={path=>add({ path },exists.path && path ? 'path-'+n : undefined)} />}
    </>}
  </InspectorSection>;
}
