// SPDX-License-Identifier: MIT
import { VIDEO_FPS, visibleVideos } from './video-clips.mjs';

export function frameLink(cut, frame) {
  return '#' + new URLSearchParams({ cut, frame });
}

export function readFrameLink(hash) {
  if (!hash.startsWith('#cut=') || hash.length > 256) return null;
  const query = new URLSearchParams(hash.slice(1));
  const cut = query.get('cut'), frame = query.get('frame');
  return cut && /^(?:0|[1-9]\d{0,8})$/.test(frame) ? { cut, frame:Number(frame) } : null;
}

export function frameSelection(capture, cut, frame) {
  const layers = visibleVideos(capture, cut, frame / VIDEO_FPS);
  const title = cut.titles?.findLast(t => frame >= t.startFrame && frame < t.startFrame + t.durationFrames);
  const scene = layers.findLast(layer => layer.video.scene);
  if (scene) return { kind:'video', id:scene.id };
  if (title?.graphic || (title && !layers.length)) return { kind:'title', id:title.id };
  if (layers.length) return { kind:'video', id:layers.at(-1).id };
  return { kind:'shot' };
}

// Sequences without a recorded take use their own edit points. An opaque
// graphic can replace an entire video, so its start is an edit point too.
export function adjacentStart(cut, frame, direction) {
  const picture = [
    ...(cut.videoLanes ?? []).flat(),
    ...(cut.projectionSurfaces ?? []),
    ...(cut.titles ?? []).filter(t => t.graphic?.opaque),
  ];
  const entries = picture.length ? picture : [...(cut.titles ?? []), ...(cut.audioClips ?? [])];
  const starts = [...new Set(entries.map(c => c.startFrame))].sort((a,b) => a-b);
  if (!starts.length) return 0;
  if (direction > 0) return starts.find(start => start > frame) ?? starts.at(-1);
  const i = starts.findLastIndex(start => start <= frame);
  return starts[Math.max(0,i-1)];
}
