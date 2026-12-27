// SPDX-License-Identifier: MIT
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { hostFetch, useHostCapability } from './host.mjs';
import { defaultSound, soundKinds, soundWave } from './sound.mjs';
import { anchorAt, linkAnchor, nearestTick, PER_FRAME } from './film-clock.mjs';
import { TimingField } from './clock-editor.jsx';
import { soundText as t } from './sound-text.mjs';
import { inspectPlaybackMix } from './browser-mix.mjs';
import { buses, defaultMix } from './audio-mix.mjs';
import { InspectorSection } from './inspector-section.jsx';

export function SoundDialog({ cut, item, time, insert, close }) {
  const dialog = useRef(null), request = useRef(null);
  const inBrowser = useHostCapability('soundDesign')==='browser';
  const [effect,set] = useState(item?.sound ?? defaultSound);
  const [clip, edit] = useState(() => {
    const startFrame = Math.round(time * 24);
    if (item) return item;
    const c = { id:crypto.randomUUID(), startFrame, volume:.65, bus:'effects', fadeIn:0, fadeOut:0 };
    return cut.clock?.snap ? linkAnchor(c,cut.clock,{ tick:nearestTick(cut.clock,startFrame) },true) : c;
  });
  const [busy, lock] = useState(false), [error, fail] = useState('');
  const [source, url] = useState('');
  const bytes = useMemo(() => {
    try { return soundWave(effect); } catch { return null; }
  },[effect]);
  useEffect(() => {
    dialog.current.showModal();
    return () => request.current?.abort();
  },[]);
  useEffect(() => {
    if (!bytes) { url(''); return; }
    const value = URL.createObjectURL(new Blob([bytes],{ type:'audio/wav' }));
    url(value);
    return () => URL.revokeObjectURL(value);
  },[bytes]);
  const cancel = () => { request.current?.abort(); dialog.current.close(); };
  const change = patch => set({ ...effect,...patch });
  async function submit(e) {
    e.preventDefault();
    if (busy || !bytes) return;
    lock(true);
    fail('');
    request.current = new AbortController();
    const { signal } = request.current;
    try {
      const response = await hostFetch(inBrowser ? '/api/audio/effect' : '/api/audio',{ method:'POST', body:bytes, signal });
      const media = await response.json();
      if (!response.ok || media.frames !== effect.frames) throw new Error(media.error ?? t.failed);
      signal.throwIfAborted();
      const sameLength = item && effect.frames === item.frames;
      insert({ ...clip, ...media, name:t[effect.kind], sound:effect, inFrame:sameLength ? item.inFrame : 0,
        outFrame:sameLength ? item.outFrame : effect.frames, fadeIn:sameLength ? item.fadeIn : 0, fadeOut:sameLength ? item.fadeOut : 0 });
      dialog.current.close();
    } catch (e) { if (!signal.aborted) { fail(e.message); lock(false); } }
  }
  return <dialog ref={dialog} className="script-dialog media-import clock-dialog" aria-label={t.fx}
    onClose={close} onCancel={e => { e.preventDefault(); cancel(); }}>
    <form onSubmit={submit}>
      <header className="media-import-heading scene-row"><h2>{item ? t.edit : t.fx}</h2><span className="mono">{t.sampleRate}</span></header>
      <div className="media-import-body">
        <div className="clock-inputs">
          <label>{t.effect}<select aria-label={t.effect} value={effect.kind} onChange={e => {
            const kind = e.target.value;
            change({ kind, frames:[1,8,15][soundKinds.indexOf(kind)], attack:0, release:200 });
          }}>{soundKinds.map(k => <option value={k} key={k}>{t[k]}</option>)}</select></label>
          {['frames','seed'].map(k => <label key={k}>{k === 'frames' ? t.duration : t.seed}
            <input type="number" step={1} min={k === 'frames' ? 1 : 0} max={k === 'frames' ? 120 : 4294967295}
              required value={effect[k]} onChange={e => change({ [k]:Number(e.target.value) })} /></label>)}
        </div>
        <div className="clock-inputs">
          {['attack','release'].map(k => <label key={k}>{t[k]}<input type="number" min={0} required max={effect.frames*PER_FRAME}
            value={effect[k]} onChange={e => change({ [k]:Number(e.target.value) })} /></label>)}
          <TimingField clock={cut.clock} item={clip} sound change={edit} />
        </div>
        {clip.anchor && <label>{t.offset}<input aria-label={t.offset} type="number" min={-480000} max={480000}
          value={clip.anchor.offsetSamples ?? 0} onChange={e => {
            const anchor = { ...clip.anchor, offsetSamples:Number(e.target.value) };
            try { edit({ ...clip, anchor, ...anchorAt(cut.clock,anchor,true) }); fail(''); } catch (e) { fail(e.message); }
          }}/></label>}
        <label className="scene-slider">{t.pan}<input aria-label={t.pan} type="range" min={-1} max={1} step={.01}
          value={effect.pan} onChange={e => change({ pan:Number(e.target.value) })} /><output>{effect.pan}</output></label>
        <label className="scene-slider">{t.level}<input aria-label={t.level} type="range" min={0} max={1} step={.01}
          value={clip.volume} onChange={e => edit({ ...clip, volume:Number(e.target.value) })}/><output>{Math.round(clip.volume*100)}%</output></label>
        {source && <audio src={source} ref={player => { if (player) player.volume = clip.volume; }} aria-label={t.audition} controls />}
      </div>
      <footer className="media-import-footer">
        {(error || !bytes) && <span className="media-import-error" role="alert">{error || t.range}</span>}
        <div className="dialog-actions">
          <button type="button" className="button" onClick={cancel}>{t.cancel}</button>
          <button type="submit" className="button primary" disabled={!bytes || busy}>{busy ? t.busy : item ? t.save : t.add}</button>
        </div>
      </footer>
    </form>
  </dialog>;
}

export function MixControls({ cut, item, frames, change, update }) {
  const mix = cut.mix ?? defaultMix;
  const [result, report] = useState(null), [busy,lock] = useState(false);
  const meter = useHostCapability('soundDesign');
  const request = useRef(null);
  useEffect(() => {
    report(null); lock(false);
    return () => request.current?.abort();
  }, [cut,frames]);
  async function measure() {
    lock(true);
    request.current = new AbortController();
    const { signal } = request.current;
    try {
      const input = {audioClips:cut.audioClips, mix, frames};
      const data = meter==='browser' ? await inspectPlaybackMix(input,signal,hostFetch) :
        await (await hostFetch('/api/audio/report',{ method:'POST',headers:{ 'Content-Type':'application/json' },
          body:JSON.stringify(input), signal })).json();
      if (!signal.aborted) report(data);
    } catch (e) { if (!signal.aborted) report({error:e.message}); }
    finally { if (!signal.aborted) lock(false); }
  }
  return <InspectorSection title={t.mix} initialOpen={false}>
    <label className="clock-link">{t.bus}<select aria-label={t.bus} value={item.bus ?? 'main'} onChange={e => change({ bus:e.target.value })}>
      {buses.map(k => <option key={k} value={k}>{t[k]}</option>)}</select></label>
    {[...buses,'duck','attackFrames','releaseFrames'].map(k => {
      const frames = k.endsWith('Frames');
      return <label key={k} className="clip-field">{t[k]}
        <input aria-label={t[k]} type="range" min={frames ? 1 : 0} max={frames ? 120 : 1} step={frames ? 1 : .01} value={mix[k]}
          onChange={e => update({ ...cut, mix: { ...mix,[k]:Number(e.target.value) } })} />
        <output>{frames ? mix[k] : Math.round(mix[k]*100)+'%'}</output></label>;
    })}
    {meter && <button type="button" className="button" disabled={busy} onClick={measure}>{busy ? t.measuring : t.meter}</button>}
    {result && meter==='browser' && !result.error && <small>{t.estimate}</small>}
    {result && <output aria-label={t.meterLabel}>{result.error || t.reading(result)}</output>}
    {result?.clipping && <span role="alert" className="media-import-error">{t.clipping}</span>}
  </InspectorSection>;
}
