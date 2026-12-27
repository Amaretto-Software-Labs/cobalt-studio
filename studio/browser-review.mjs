// SPDX-License-Identifier: MIT
import { hostMediaUrl } from './host.mjs';
import { captureForCut, FPS, frameSize, renderFrame, shotAt, sourceTimeAt, validateCut } from './composition.mjs';
import { loadTextFont } from './text-layers.mjs';
import { loadRadiantPreset, radiantPresets } from './radiant.mjs';
import { releaseVideos } from './preview-videos.js';
import { renderVideos } from './video-clips.mjs';
import { contactSheet, inspectLayout, inspectPixels } from './frame-analysis.mjs';
import { filmFrames, reviewSamples, verificationFrames } from './review-rules.mjs';
import { finishReview, layoutReport, reviewDigest, reviewFrames } from './review-report.mjs';
import { reviewText as text } from './review-text.mjs';

function waitFor(video, event, signal) {
  signal.throwIfAborted();
  return new Promise((resolve,reject)=>{
    const stop = new AbortController();
    const options = { once:true,signal:stop.signal };
    const timeout = setTimeout(()=>end(new Error(text.mediaFailed)),20000);
    function end(error) {
      clearTimeout(timeout);
      stop.abort();
      if (error) reject(error);
      else resolve();
    }
    video.addEventListener(event,()=>end(),options);
    video.addEventListener('error',()=>end(new Error(text.mediaFailed)),options);
    signal.addEventListener('abort',()=>end(signal.reason),options);
  });
}

async function seek(players,id,url,time,signal) {
  let video = players.get(id);
  if (!video) {
    video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    players.set(id,video);
    const ready = waitFor(video,'loadeddata',signal);
    video.src = url;
    await ready;
  }
  signal.throwIfAborted();
  if (time >= video.duration+1/FPS) throw new Error(text.mediaFailed);
  const target = Math.min(time,Math.max(0,video.duration-.001));
  if (Math.abs(video.currentTime-target)>.0001) {
    const ready = waitFor(video,'seeked',signal);
    video.currentTime = target;
    await ready;
  }
  if (video.readyState<2 || !video.videoWidth) throw new Error(text.mediaFailed);
  return video;
}

async function draw(canvas,players,capture,cut,background,frame,signal) {
  const time = frame/FPS;
  const layers = renderVideos(capture,cut,time);
  const selected = new Set(layers.map(l=>l.id));
  const take = shotAt(capture,cut,time);
  if (take) selected.add(null);
  for (const [id,player] of players) if (!selected.has(id)) {
    releaseVideos(new Map([[id,player]]));
    players.delete(id);
  }
  let source;
  if (take) {
    const beat = capture.timeline.find(b=>b.id===take.beatId);
    source = await seek(players,null,capture.videoUrl,sourceTimeAt(beat,time),signal);
  }
  for (const layer of layers) {
    const url = hostMediaUrl('/media/videos/'+layer.video.asset);
    await seek(players,layer.id,url,(layer.frame+.1)/FPS,signal);
  }
  signal.throwIfAborted();
  renderFrame(canvas.getContext('2d'),source,capture,cut,time,undefined,background,players);
  return inspectPixels(canvas,capture,cut,frame);
}

const yieldToEditor = () => new Promise(resolve=>setTimeout(resolve,0));

async function playbackReview(project,cut,frames,verify,signal) {
  validateCut(cut,project.capture);
  const capture = captureForCut(project.capture,cut);
  const total = filmFrames(capture,cut);
  if (!capture || total>345600 || !frames.length || frames.length>16 ||
      frames.some(f=>!Number.isInteger(f) || f<0 || f>=total)) throw new Error(text.failed);
  const revision = await reviewDigest({...project,cuts:{...project.cuts,[cut.id]:cut}});
  const canvas = Object.assign(document.createElement('canvas'),frameSize(cut));
  const players = new Map(), samples = [];
  let background;
  try {
    await Promise.all([loadTextFont(),...radiantPresets(cut).map(loadRadiantPreset)]);
    signal.throwIfAborted();
    if (cut.backgroundImage) {
      background = new Image();
      background.src = hostMediaUrl('/media/backgrounds/'+cut.backgroundImage);
      await background.decode();
    }
    const report = verify ? await layoutReport(capture,cut,total,signal,async (from,to)=>{
      await yieldToEditor();
      return inspectLayout(canvas,capture,cut,from,to);
    },96) : null;
    const additional = verify ? verificationFrames(capture,cut) : [];
    const selected = new Set(frames);
    for (const frame of reviewSamples(frames,additional)) {
      const sample = await draw(canvas,players,capture,cut,background,frame,signal);
      if (!selected.has(frame)) delete sample.data;
      samples.push(sample);
      if (samples.length%4===0) await yieldToEditor();
    }
    await finishReview(report,capture,cut,samples,additional);
    if (report && capture.uiReplaySha256) report.uninspected.push(text.replay);
    const queried = reviewFrames(capture,cut,frames,revision,samples);
    const sheet = await contactSheet(queried,cut.title+'   /   '+text.playback+'   /   '+revision.slice(0,12));
    return {revision,cut:cut.id,total,frames:queried,sheet,report,playback:true};
  } finally { releaseVideos(players); }
}

export async function reviewPlayback(project,{cut,frames,verify,compare},signal) {
  const base = project.cuts[cut.id];
  const candidate = JSON.stringify(base)!==JSON.stringify(cut);
  const result = await playbackReview(project,cut,frames,verify,signal);
  if (compare && candidate && base) {
    const total = filmFrames(captureForCut(project.capture,base),base);
    const common = frames.filter(f=>f<total);
    if (common.length) result.before = await playbackReview(project,base,common,false,signal);
  }
  return {...result,candidate};
}
