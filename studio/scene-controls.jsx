// SPDX-License-Identifier: MIT
import React, { useState } from 'react';
import { sceneDefaults, sceneQualities, MAX_SCENE_FRAMES } from './scene-clip.mjs';
import { sceneText as t } from './scene-text.mjs';

function Slider({ label, min, max, step = 1, value, unit, set }) {
  return <label className="scene-slider">{label}
    <input aria-label={label} type="range" min={min} max={max} step={step} value={value}
      onChange={e => set(Number(e.target.value))} />
    <output className="mono">{value}{unit}</output>
  </label>;
}

export function CameraControls({ scene, change, compare, comparison }) {
  const [name, setName] = useState('');
  const { camera, variants = [] } = scene;
  const adjust = field => value => change({ camera: { ...camera, [field]: value } });
  function keep() {
    change({ variants: [...variants, { name: name.trim(), camera }] });
    setName('');
  }
  function drop(view) {
    if (comparison === view) compare(null);
    change({ variants: variants.filter(v => v !== view) });
  }
  return <div className="scene-stack">
    <div className="scene-row"><strong>{t.camera}</strong>
      <button type="button" className="quiet-button" onClick={() => change({ camera: sceneDefaults.camera })}>{t.reset}</button></div>
    {camera.keys?.length ? <p>{t.keyed}</p> : <>
    <Slider label={t.yaw} unit="°" min={-360} max={360} value={camera.yawDegrees} set={adjust('yawDegrees')} />
    <Slider label={t.endYaw} unit="°" min={-360} max={360} value={camera.endYawDegrees} set={adjust('endYawDegrees')} />
    <Slider label={t.zoom} unit="×" min={.25} max={4} step={.01} value={camera.zoom} set={adjust('zoom')} /></>}
    <div className="scene-row">
      <input type="text" aria-label={t.variant} placeholder={t.variant} maxLength={60} value={name} onChange={e => setName(e.target.value)} />
      <button type="button" className="button" onClick={keep}
        disabled={variants.length >= 8 || !name.trim() || variants.some(v => v.name === name.trim())}>{t.keep}</button>
    </div>
    {variants.map(v => <div key={v.name} className="scene-row">
      <button type="button" className="quiet-button view-name" title={t.recall} onClick={() => change({ camera: v.camera })}>{v.name}</button>
      <button type="button" className="quiet-button" onClick={() => compare(comparison === v ? null : v)}>
        {comparison === v ? t.back : t.compare}</button>
      <button type="button" className="quiet-button" aria-label={t.remove + ' ' + v.name} onClick={() => drop(v)}>×</button>
    </div>)}
  </div>;
}

export function SceneControls({ model, scene, change, animate, trim, setTrim, item, cut, lane, setLane }) {
  const pond = scene.environment === 'pond';
  const animation = model.animations.find(clip => clip.index === scene.animation);
  const maxFrames = Math.min(MAX_SCENE_FRAMES, animation?.frames ?? MAX_SCENE_FRAMES);
  return <div className="scene-stack">
    <label>{t.animation}<select aria-label={t.animation} value={scene.animation} onChange={e => animate(Number(e.target.value))}>
      <option value="-1">{t.still}</option>
      {model.animations.map(a => <option key={a.index} value={a.index}>{a.name} · {t.frames(a.frames)}</option>)}
    </select></label>
    <label>{t.duration}<input type="number" min={1} max={maxFrames} value={scene.sourceFrames}
      onChange={e => animate(scene.animation, Math.max(1, Math.min(maxFrames, Math.round(Number(e.target.value)))))} /></label>
    <small>{t.fullSource(scene.sourceFrames)}</small>
    {(model.environments?.length > 1) && <label>{t.environment}<select aria-label={t.environment} value={scene.environment}
      onChange={e => change({ environment: e.target.value, shutterFrames: e.target.value === 'pond' ? 0 : .5 })}>
      {model.environments.map(k => <option key={k} value={k} disabled={k==='pond' && !!scene.modelKeys?.length}>{t[k]}</option>)}
    </select></label>}
    <div className="scene-row">{['inFrame','outFrame'].map((key,i) => <label key={key}>{i ? t.end : t.start}
      <input type="number" min={i ? trim.inFrame + 1 : 0} max={i ? scene.sourceFrames : trim.outFrame - 1}
        value={trim[key]} onChange={e => setTrim({ ...trim, [key]: Number(e.target.value) })} /></label>)}</div>
    {!item && <label>{t.lane}<select aria-label={t.lane} value={lane} onChange={e => setLane(Number(e.target.value))}>
      {(cut.videoLanes ?? []).map((_,i) => <option key={i} value={i + 1}>{t.laneNumber(i + 1)}</option>)}
      <option value={(cut.videoLanes?.length ?? 0) + 1}>{t.newLane}</option>
    </select></label>}
    <label>{t.quality}<select aria-label={t.quality} value={scene.samples} onChange={e => change({ samples: Number(e.target.value) })}>
      {sceneQualities.map(n => <option key={n} value={n}>{t.samples(n)}</option>)}
    </select></label>
    <label>{t.seed}<input type="number" min={0} max={65535} step="1" value={scene.seed ?? 0}
      onChange={e=>change({seed:Math.min(65535,Math.max(0,Math.round(Number(e.target.value))))})}/></label>
    {pond ? <p>{t.staticShutter}</p> : <Slider label={t.shutter} min={0} max={1} step={.05}
      value={scene.shutterFrames} set={shutterFrames => change({ shutterFrames })} />}
  </div>;
}
