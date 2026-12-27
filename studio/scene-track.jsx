// SPDX-License-Identifier: MIT
import React from 'react';
import { curves } from './motion.mjs';
import { motionText } from './motion-text.mjs';
import { keyScene, poseLimits, tracks } from './scene-motion.mjs';
import { sceneText as t } from './scene-text.mjs';

export function SceneTrack({ scene, track, frame, setFrame, change }) {
  const keys=(track==='camera' ? scene.camera.keys : scene.modelKeys) ?? [];
  const key=keys.find(k=>k.frame===frame);
  function edit(patch) { change(keyScene(scene,track,frame,patch)); }
  return <details className="scene-keys">
    <summary>{t[track+'Motion']}<span className="mono">{t.keyCount(keys.length)}</span></summary>
    <div className="scene-stack">
      <div className="motion-keys">{keys.map(k=><button type="button" className="button" key={k.frame}
        aria-label={t.jump(track,k.frame)} aria-pressed={k===key} disabled={k.frame>=scene.sourceFrames}
        onClick={()=>setFrame(k.frame)}>{k.frame}</button>)}</div>
      <div className="scene-row"><span>{t.atFrame(frame)}</span>
        <button type="button" className="button" disabled={!key && keys.length>=128}
          onClick={()=>edit(key?null:{})}>{key?motionText.drop:motionText.cue}</button></div>
      {key && <>
        {tracks[track].map(name=>{
          const [min,max,step]=poseLimits[name];
          return <label key={name} className="scene-slider">{t.axis[name]}<input aria-label={t.axis[name]} type="range"
            min={min} max={max} step={step} value={key[name]} onChange={event=>edit({[name]:Number(event.target.value)})}/>
            <output className="mono">{Number(key[name].toFixed(2))}</output></label>;
        })}
        <label>{motionText.curve}<select value={key.curve} onChange={event=>edit({curve:event.target.value})}>
          {curves.map(name=><option key={name} value={name}>{motionText[name]}</option>)}
        </select></label>
      </>}
      {keys.some(k=>k.frame>=scene.sourceFrames) && <p>{t.inactiveKeys}</p>}
      {keys.length>0 && <button type="button" className="button" onClick={()=>change(track==='camera' ?
        {camera:{...scene.camera,keys:[]}} : {modelKeys:[]})}>{t.clear}</button>}
    </div>
  </details>;
}
