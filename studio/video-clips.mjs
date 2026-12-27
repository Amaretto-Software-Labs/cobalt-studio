// SPDX-License-Identifier: MIT
import { validateScene } from './scene-clip.mjs';
import { activeProjections, projectionVideoId } from './projection-surfaces.mjs';

export const VIDEO_FPS = 24;
export const assetPattern = /^[a-f0-9]{64}\.mp4$/;
export const clipFrames = video => video.outFrame - video.inFrame;
export const clipSeconds = video => clipFrames(video) / VIDEO_FPS;

export function allVideos(cut) {
  return [...cut.shots.filter(s => s.video).map(s => s.video),
    ...(cut.videoLanes ?? []).flatMap(lane => lane.map(c => c.video)),
    ...(cut.projectionSurfaces ?? []).flatMap(surface => surface.source?.video ? [surface.source.video] : [])];
}

export function validateVideo(v) {
  if (!v || typeof v.asset !== 'string' || !assetPattern.test(v.asset) || typeof v.name !== 'string' ||
      !v.name.trim() || v.name.length > 200 ||
      ![v.frames, v.inFrame, v.outFrame, v.fadeIn, v.fadeOut].every(Number.isSafeInteger) ||
      v.inFrame < 0 || v.outFrame > v.frames || v.outFrame <= v.inFrame || v.fadeIn < 0 ||
      v.fadeOut < 0 || v.fadeIn + v.fadeOut > clipFrames(v)) throw new Error('Invalid video trim or fade duration.');
  if (v.scene !== undefined) validateScene(v.scene, v.frames);
}

export function validateVideoLanes(cut) {
  const ids = new Set(cut.shots.map(s => s?.beatId));
  for (const shot of cut.shots) if (shot?.video !== undefined) validateVideo(shot.video);
  if (cut.videoLanes === undefined) return;
  if (!Array.isArray(cut.videoLanes)) throw new Error('Provide video lanes.');
  for (const lane of cut.videoLanes) {
    if (!Array.isArray(lane)) throw new Error('Provide clips for each lane.');
    let end = 0;
    for (const clip of [...lane].sort((a, b) => a.startFrame - b.startFrame)) {
      validateVideo(clip.video);
      if (typeof clip.id !== 'string' || !clip.id || ids.has(clip.id) || !Number.isSafeInteger(clip.startFrame) ||
          clip.startFrame < end) throw new Error('Clips on the same lane must have separate time ranges.');
      ids.add(clip.id);
      end = clip.startFrame + clipFrames(clip.video);
    }
  }
}

export function filmDuration(capture, cut) {
  const end = (cut?.videoLanes ?? []).reduce((duration, lane) => lane.reduce((last, clip) =>
    Math.max(last, (clip.startFrame + clipFrames(clip.video)) / VIDEO_FPS), duration), capture?.duration ?? 0);
  const audioEnd = (cut?.audioClips ?? []).reduce((last, clip) =>
    Math.max(last, (clip.startFrame + clipFrames(clip) + (clip.sampleOffset ? 1 : 0)) / VIDEO_FPS), end);
  return (cut?.titles ?? []).reduce((duration, title) =>
    Math.max(duration, (title.startFrame + title.durationFrames) / VIDEO_FPS),
  (cut?.projectionSurfaces ?? []).reduce((last, surface) =>
    Math.max(last, (surface.startFrame + surface.durationFrames) / VIDEO_FPS), audioEnd));
}

export function visibleVideos(capture, cut, time) {
  const layers = [];
  function add(id, video, start) {
    const elapsed = Math.floor((time - start) * VIDEO_FPS + 1e-7);
    if (time < start - 1e-8 || elapsed >= clipFrames(video)) return;
    const alpha = Math.min(1, video.fadeIn ? elapsed / video.fadeIn : 1,
      video.fadeOut ? (clipFrames(video) - elapsed) / video.fadeOut : 1);
    layers.push({ id, video, frame: video.inFrame + elapsed, alpha });
  }
  const beat = capture?.timeline.findLast(b => b.start <= time + 1e-8);
  if (beat?.video) add(beat.id, beat.video, beat.start);
  for (const lane of cut?.videoLanes ?? []) for (const clip of lane) add(clip.id, clip.video, clip.startFrame / VIDEO_FPS);
  return layers;
}

export function renderVideos(capture, cut, time) {
  const layers = visibleVideos(capture, cut, time);
  for (const surface of activeProjections(cut, time)) {
    const video = surface.source.video;
    if (!video) continue;
    const elapsed = Math.floor(time * VIDEO_FPS + 1e-7) - surface.startFrame;
    if (elapsed >= clipFrames(video)) continue;
    const alpha = Math.min(1, video.fadeIn ? elapsed / video.fadeIn : 1,
      video.fadeOut ? (clipFrames(video) - elapsed) / video.fadeOut : 1);
    layers.push({ id: projectionVideoId(surface.id), video, frame: video.inFrame + elapsed, alpha, projection: true });
  }
  return layers;
}

export function trimVideo(video, start, end) {
  const inFrame = Math.max(0, Math.min(start, video.frames - 1));
  const outFrame = Math.max(inFrame + 1, Math.min(end, video.frames));
  const length = outFrame - inFrame;
  const fadeIn = Math.min(length, video.fadeIn);
  return { ...video, inFrame, outFrame, fadeIn, fadeOut: Math.min(length - fadeIn, video.fadeOut) };
}

// Slip in source time without moving either edit point or either fade.
export function slipVideo(video, frame) {
  const length = clipFrames(video);
  if (!Number.isSafeInteger(frame) || frame < 0 || frame + length > video.frames)
    throw new Error('The slip exceeds the source range.');
  return { ...video, inFrame: frame, outFrame: frame + length };
}

export function fitsLane(lane, clip) {
  return lane.every(c => c.id === clip.id || c.startFrame >= clip.startFrame + clipFrames(clip.video) ||
    clip.startFrame >= c.startFrame + clipFrames(c.video));
}

export function drawVideos(ctx, layers, sources, width, height) {
  for (const layer of layers) {
    const source = sources?.get(layer.id);
    if (!source || !layer.alpha) continue;
    const w = source.videoWidth || source.width, h = source.videoHeight || source.height;
    if (!w || !h) continue;
    const scale = Math.min(width / w, height / h);
    ctx.save();
    ctx.globalAlpha = layer.alpha;
    // Fill only the letterbox bars so the dissolve composites the video once.
    const left = (width - w * scale) / 2, top = (height - h * scale) / 2;
    ctx.fillStyle = 'black';
    if (left > 0) { ctx.fillRect(0, 0, left, height); ctx.fillRect(width - left, 0, left, height); }
    if (top > 0) { ctx.fillRect(0, 0, width, top); ctx.fillRect(0, height - top, width, top); }
    ctx.drawImage(source, left, top, w * scale, h * scale);
    ctx.restore();
  }
}

export function videoPlacement(cut, id) {
  const index = cut.shots.findIndex(shot => shot.beatId === id && shot.video);
  if (index >= 0) {
    const { video, caption, captionStyle } = cut.shots[index];
    return { id, video, caption, captionStyle, lane: 0, index };
  }
  for (const [i, lane] of (cut.videoLanes ?? []).entries()) {
    const clip = lane.find(c => c.id === id);
    if (clip) return { ...clip, lane: i + 1 };
  }
  return null;
}

export function placeVideo(cut, before, after) {
  const next = { ...cut };
  const existing = videoPlacement(cut, before?.id);
  const caption = existing?.caption ?? after?.caption ?? '';
  const captionStyle = existing?.captionStyle ?? after?.captionStyle;
  const text = captionStyle ? { caption, captionStyle } : { caption };
  if (before?.lane === 0 || after?.lane === 0) {
    const shots = cut.shots.filter(s => s.beatId !== before?.id);
    if (after?.lane === 0) shots.splice(after.index, 0, { beatId: after.id, ...text, video: after.video });
    next.shots = shots;
  }
  if (before?.lane > 0 || after?.lane > 0) {
    const lanes = (cut.videoLanes ?? []).map(lane => lane.filter(c => c.id !== before?.id));
    if (after?.lane > 0) {
      while (lanes.length < after.lane) lanes.push([]);
      const lane = lanes[after.lane - 1];
      const index = before?.lane === after.lane ? cut.videoLanes[before.lane - 1].findIndex(c => c.id === before.id) : -1;
      lane.splice(index < 0 ? lane.length : index, 0,
        { id: after.id, startFrame: after.startFrame, video: after.video, ...(caption || captionStyle ? text : {}) });
    }
    while (lanes.length && !lanes.at(-1).length) lanes.pop();
    if (lanes.length) next.videoLanes = lanes;
    else delete next.videoLanes;
  }
  if (before && !after && cut.projectionSurfaces?.some(surface => surface.source.clipId === before.id)) {
    next.projectionSurfaces = cut.projectionSurfaces.filter(surface => surface.source.clipId !== before.id);
    if (cut.projectionCamera) {
      const remaining = new Set(next.projectionSurfaces.map(surface => surface.id));
      next.projectionCamera = { ...cut.projectionCamera, focusKeys: cut.projectionCamera.focusKeys.filter(key => remaining.has(key.surfaceId)) };
    }
  }
  return next;
}
