// SPDX-License-Identifier: MIT
import { curves, motion } from './motion.mjs';

export const poseLimits = {
  yawDegrees:[-360,360,1],zoom:[.25,4,.01], x:[-8,8,.01], y:[-8,8,.01], z:[-8,8,.01],scale:[.25,4,.01],
};
export const modelDefaults = { x:0,y:0,z:0,yawDegrees:0,scale:1 };
export const tracks = { camera:['yawDegrees','zoom'],model:Object.keys(modelDefaults) };

export function validateSceneKeys(keys,track) {
  if (keys===undefined) return;
  if (!Array.isArray(keys) || keys.length>128) throw new Error('Provide at most 128 scene keys.');
  const fields = tracks[track];
  let last=-1;
  for (const k of keys) {
    if (!k || !Number.isInteger(k.frame) || k.frame<=last || k.frame>=1440 || !curves.includes(k.curve) ||
        Object.keys(k).some(f=>!['frame','curve',...fields].includes(f)) || fields.some(f=>{
          const [lo,hi]=poseLimits[f];
          return !Number.isFinite(k[f]) || k[f]<lo || k[f]>hi;
        })) throw new Error('Use increasing source frames and valid scene controls.');
    last=k.frame;
  }
}

export function keyValues(keys,track) {
  return keys?.map(k=>[k.frame,k.curve,...tracks[track].map(name=>k[name])]) ?? [];
}

export function scenePose(scene,track,frame) {
  const {camera}=scene, keys=track==='camera'?camera.keys:scene.modelKeys;
  if (!keys?.length) {
    if (track==='model') return { ...modelDefaults };
    const t = frame/Math.max(1,scene.sourceFrames-1);
    return {yawDegrees:camera.yawDegrees+(camera.endYawDegrees-camera.yawDegrees)*t,zoom:camera.zoom};
  }
  const i=keys.findIndex(k=>k.frame>=frame);
  const a=keys[i<0?keys.length-1:Math.max(i-1,0)], b=i<0?a:keys[i];
  const t=a===b?0:(frame-a.frame)/(b.frame-a.frame);
  return Object.fromEntries(tracks[track].map(field=>{
    const [lo,hi]=poseLimits[field];
    const value=t<=0?a[field]:t>=1?b[field]:motion.key(a[field],b[field],t,curves.indexOf(a.curve));
    return [field,Math.min(hi,Math.max(lo,value))];
  }));
}

export function keyScene(scene,track,frame,patch) {
  let keys=track==='camera'?scene.camera.keys:scene.modelKeys;
  if (track==='camera' && !keys?.length && patch) {
    const end=scene.sourceFrames-1;
    keys=(end?[0,end]:[0]).map(frame=>({frame,curve:'linear',...scenePose(scene,track,frame)}));
  }
  const prior=keys?.find(k=>k.frame===frame);
  const next=(keys ?? []).filter(k=>k.frame!==frame);
  if (patch) next.push({frame,curve:'smooth',...scenePose(scene,track,frame),...prior,...patch});
  next.sort((a,b)=>a.frame-b.frame);
  validateSceneKeys(next,track);
  return track==='camera' ? {camera:{...scene.camera,keys:next}} : {modelKeys:next};
}
