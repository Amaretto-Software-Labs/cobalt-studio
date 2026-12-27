// SPDX-License-Identifier: MIT
import { renderVideos, filmDuration } from './video-clips.mjs';
import { FPS } from './film-settings.mjs';

export const filmFrames = (capture,cut) => Math.ceil(filmDuration(capture,cut)*FPS - 1e-8);
export function filmSources(capture,cut,frame) {
  const sources = renderVideos(capture,cut,frame/FPS).map(({ id,frame,video }) =>
    ({ id, frame, kind:video.scene ? 'scene' : 'video',asset:video.scene?.asset ?? video.asset }));
  const beat = capture?.timeline.find(b => b.start <= frame/FPS && frame/FPS < b.end);
  if (beat && !beat.video) sources.unshift({ id:beat.id,kind:'take',frame:frame-Math.ceil(beat.start*FPS-1e-8) });
  for (const t of cut.titles ?? []) {
    if (frame >= t.startFrame && frame < t.startFrame+t.durationFrames)
      sources.push({id:t.id,kind:t.graphic ? 'graphic' : 'title',frame:frame-t.startFrame});
  }
  return sources;
}

export function declaredCuts(capture,cut) {
  const cuts = new Set([0]);
  for (const beat of capture?.timeline ?? []) {
    cuts.add(Math.ceil(beat.start*FPS-1e-8));
    cuts.add(Math.ceil(beat.end*FPS-1e-8));
  }
  for (const {startFrame,video} of (cut.videoLanes ?? []).flat()) {
    cuts.add(startFrame); cuts.add(startFrame+video.outFrame-video.inFrame);
  }
  for (const clip of [...(cut.titles ?? []),...(cut.projectionSurfaces ?? [])]) {
    cuts.add(clip.startFrame); cuts.add(clip.startFrame+clip.durationFrames);
  }
  return cuts;
}

export function frameStrip(center,total,radius = 2) {
  return Array.from({length:radius*2+1},(_,i) => center+i-radius).filter(f => f>=0 && f<total);
}

export function verificationFrames(capture,cut) {
  const total = filmFrames(capture,cut), result = new Set();
  const near = center => {
    for (const f of frameStrip(center,total,1)) result.add(f);
  };
  const sceneKeys = (video,start) => {
    const scene = video?.scene;
    if (!scene) return;
    near(start+Math.floor((video.outFrame-video.inFrame)/2));
    for (const k of [...(scene.camera.keys ?? []),...(scene.modelKeys ?? [])]) {
      if (k.frame >= video.inFrame && k.frame < video.outFrame) near(start+k.frame-video.inFrame);
    }
  };
  for (const boundary of declaredCuts(capture,cut)) near(boundary);
  for (const t of cut.titles ?? []) {
    const within = n => { if (n<t.durationFrames) near(t.startFrame+n); };
    for (const [i,k] of (t.keys ?? []).entries()) {
      within(k.frame);
      const next = t.keys[i+1];
      if (next && (k.path || k.curve==='spring')) {
        for (const part of [.25,.5,.75]) within(k.frame+Math.round((next.frame-k.frame)*part));
      }
    }
    if (t.graphic) for (const {ms} of t.graphic.rows)
      within(t.graphic.delay+Math.ceil(ms*t.graphic.slowdown*FPS/1000));
    if (t.style?.entranceFrames) within(t.style.entranceFrames-1);
    within(Math.floor(t.durationFrames/2));
  }
  for (const shot of cut.shots) {
    const beat = capture.timeline.find(b => b.id===shot.beatId);
    if (!beat) continue;
    const start = Math.ceil(beat.start*FPS-1e-8);
    sceneKeys(shot.video,start);
    for (const a of shot.elementAnimations ?? []) {
      const first = start+a.startFrame;
      near(first);
      near(first+Math.floor(a.durationFrames/2));
      near(first+a.durationFrames-1);
    }
  }
  for (const clip of (cut.videoLanes ?? []).flat()) sceneKeys(clip.video,clip.startFrame);
  for (const surface of cut.projectionSurfaces ?? []) {
    sceneKeys(surface.source.video,surface.startFrame);
    for (const k of surface.keyframes ?? []) near(surface.startFrame+k.frame);
  }
  for (const k of cut.projectionCamera?.focusKeys ?? []) near(k.frame);
  return [...result].sort((a,b)=>a-b);
}

// Keep probes adjacent so a one-frame flash remains distinguishable from a jump.
// Stratify long presentations across the whole cut, always preserving requested frames.
export function reviewSamples(requested,additional,limit=240) {
  const chosen = new Set(requested);
  if (additional.length + chosen.size <= limit) {
    for (const f of additional) chosen.add(f);
  } else {
    const count = Math.floor((limit-chosen.size)/3);
    for (let i=0; i<count; i++) {
      const start = Math.round(i*(additional.length-3)/Math.max(1,count-1));
      for (const f of additional.slice(start,start+3)) chosen.add(f);
    }
    for (const f of additional) {
      if (chosen.size >= limit) break;
      chosen.add(f);
    }
  }
  return [...chosen].sort((a,b)=>a-b);
}

export function inspectChanges(samples,cuts) {
  const warnings = [];
  const delta = (a,b) => a.light.reduce((sum,n,i)=>sum+Math.abs(n-b.light[i]),0)/a.light.length;
  const report = (rule,subject,start,evidence) => warnings.push({rule,subject,start,end:start+1,worst:start,severity:'warning',evidence});
  for (const [i,f] of samples.entries()) {
    for (const layer of f.contrast) if (layer.ratio < 2)
      report('low-contrast',layer.subject,f.frame,{luminanceRatio:layer.ratio});
    if (i===0 || samples[i-1].frame !== f.frame-1 || cuts.has(f.frame)) continue;
    const d = delta(f,samples[i-1]);
    if (d<65) continue;
    const next = samples[i+1];
    const flash = next?.frame===f.frame+1 && !cuts.has(next.frame) && delta(next,f)>65 && delta(next,samples[i-1])<20;
    if (warnings.some(w => w.rule==='flash' && w.start===f.frame-1)) continue;
    report(flash?'flash':'jump','film',f.frame,{meanLightChange:Math.round(d)});
  }
  return warnings;
}

export function validateDismissals(items) {
  if (items === undefined) return;
  if (!Array.isArray(items) || items.length > 256 || items.some(d => !d || typeof d.fingerprint !== 'string' ||
      !/^[a-f0-9]{64}$/.test(d.fingerprint) || typeof d.reason !== 'string' || !d.reason.trim() || d.reason.length > 200))
    throw new Error('Provide a review finding and a reason for each dismissal.');
}
