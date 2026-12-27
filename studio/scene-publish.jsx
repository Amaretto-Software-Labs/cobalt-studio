// SPDX-License-Identifier: MIT
import React, { useEffect, useRef, useState } from 'react';
import { Box, Check, LoaderCircle } from 'lucide-react';
import { hostFetch } from './host.mjs';
import { sceneText as t } from './scene-text.mjs';

export function sceneClips(cut) {
  return [
    ...cut.shots.map(s => ({ id:s.beatId, video:s.video })),
    ...(cut.videoLanes ?? []).flat(),
    ...(cut.projectionSurfaces ?? []).map(s => ({ id:'projection:' + s.id, video:s.source?.video })),
  ].filter(clip => clip.video?.scene);
}

async function request(op, body, signal, onSceneProgress) {
  const response = await hostFetch('/api/scenes/' + op, { signal, onSceneProgress, method:'POST',
    headers:{ 'Content-Type':'application/json' }, body:JSON.stringify(body) });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || t.failed);
  return result;
}

export function ScenePublish({ cut, change, profile, disabled, dirty, verify }) {
  const [results, setResults] = useState([]);
  const [seconds, limit] = useState(Math.min(120, profile.maxSeconds));
  const [device, choose] = useState('wasm');
  const [error, fail] = useState(''), [running, setRunning] = useState(null);
  const [progress, report] = useState(0), [attempt, retry] = useState(0);
  const active = useRef(null), latest = useRef(cut);
  latest.current = cut;
  const clips = sceneClips(cut);
  const key = JSON.stringify(cut);
  useEffect(() => () => active.current?.abort(), []);
  useEffect(() => {
    verify(null);
    setResults([]);
    if (dirty || running) return;
    const controller = new AbortController();
    request('status', { presentationId:cut.id }, controller.signal).then(data => {
      if (controller.signal.aborted) return;
      if (!Array.isArray(data) || !clips.every(c => data.some(v => v.clipId === c.id))) throw new Error(t.failed);
      setResults(data);
      if (data.every(v => v.ready)) verify(key);
    }).catch(e => { if (!controller.signal.aborted) fail(e.message); });
    return () => controller.abort();
  }, [key,dirty,running,attempt]);

  async function render(clip, result) {
    const controller = new AbortController();
    active.current = controller;
    setRunning(clip.id);
    report(null);
    fail('');
    try {
      const info = await request('render', { cut, presentationId:cut.id, clipId:clip.id, maxSeconds:seconds, device,
        jobId:result.jobId }, controller.signal, percent => report(percent));
      if (controller.signal.aborted) return;
      if (JSON.stringify(latest.current) !== key) throw new Error(t.changed);
      if (info.frames !== clip.video.frames || !info.approved || info.approved.build !== clip.video.scene.build)
        throw new Error(t.failed);
      const next = structuredClone(cut);
      sceneClips(next).find(c => c.id === clip.id).video.asset = info.asset;
      change(next);
    } catch (e) {
      if (!controller.signal.aborted || e.name !== 'AbortError' && e.message !== t.cancelled) fail(e.message);
    } finally {
      if (active.current === controller) {
        setRunning(null);
        active.current = null;
      }
    }
  }

  const pending = clips.some(c => !results.find(v => v.clipId === c.id)?.ready);
  return <section className="scene-publish" aria-label={t.publishHeading}>
    <strong><Box size={14} />{t.publishHeading}</strong>
    {pending && !running && <p>{dirty ? t.saveFirst : t.approval}</p>}
    {pending && !running && results.some(v => !v.ready && !v.jobId) &&
      <div className="scene-budget">
        {profile.farmNodes > 0 && <label>{t.device}<select value={device} onChange={e => choose(e.target.value)}>
          <option value="wasm">{t.cpu}</option><option value="farm">{t.farm(profile.farmNodes)}</option>
        </select></label>}
        <label>{t.seconds}<input type="number" min={1} max={profile.maxSeconds} step={1} value={seconds}
          onChange={e => limit(e.target.valueAsNumber || '')} /></label>
      </div>}
    {clips.map(clip => {
      const result = results.find(v => v.clipId === clip.id);
      const stale = profile.build !== clip.video.scene.build;
      const invalid = !Number.isInteger(seconds) || seconds < 1 || seconds > profile.maxSeconds;
      return <div key={clip.id}>
        <strong>{clip.video.name}</strong>
        <span>{t.frames(clip.video.frames)} · {t.samples(clip.video.scene.samples)}</span>
        {clip.id === running && progress === null ? <span role="status">{t.checking}</span> : clip.id === running ? <>
          <progress aria-label={t.rendering} value={progress} max={100} />
          <button type="button" className="button" onClick={() => active.current?.abort()}>
            <LoaderCircle className="spin" size={14} />{t.cancelRender(progress)}</button>
        </> : result?.ready ? <span><Check size={14} />{t.readyToPublish}</span> :
          stale && !result?.jobId ? <span>{t.rendererChanged}</span> :
            <button type="button" className="button" disabled={disabled || dirty || running !== null || !result ||
              (!result.jobId && invalid)} onClick={() => render(clip, result)}>
              {result?.jobId ? t.reuse : t.quote}
            </button>}
      </div>;
    })}
    {error && <><p className="operation-error" role="alert">{error}</p>
      <button type="button" className="button" onClick={() => { fail(''); retry(attempt + 1); }}>{t.refresh}</button></>}
  </section>;
}
