// SPDX-License-Identifier: MIT
import { drawTextLayer, visibleTitles } from './text-layers.mjs';
import { filterBackground } from './effects.mjs';
import { drawVideos, renderVideos } from './video-clips.mjs';
import { activeProjections } from './projection-surfaces.mjs';
import { drawProjectionSurfaces, projectionInputs } from './projection-renderer.mjs';
import { finishRadiantFrame } from './radiant.mjs';
import { frameSize, FPS } from './film-settings.mjs';
import { shotAt } from './cut-timing.mjs';
import { screen } from './film-screen.mjs';
import { drawBackground } from './film-background.mjs';

export { WIDTH, HEIGHT, FPS, MIN_CAMERA_ZOOM, MAX_CAMERA_ZOOM, frameSize, outputSize } from './film-settings.mjs';
export { cameraFrame, filmProjection } from './film-camera.mjs';
export { createCuts } from './create-cuts.mjs';
export { validateCut } from './validate-cut.mjs';
export { transitionDuration, captureForCut, elementClipFrames, validateNewCutElementTiming, sourceTimeAt, shotAt } from './cut-timing.mjs';

const neutralProjectionCamera = { zoom: 1, focusX: 0.5, focusY: 0.5 };

function drawText(ctx, cut, capture, shot, time, { width, height }) {
  const titles = visibleTitles(cut, time).sort((a,b) => Number(!!b.graphic) - Number(!!a.graphic));
  for (const title of titles) drawTextLayer(ctx, title, title.style, width, height);
  if (cut.subtitles && time < capture.duration) {
    const captionBeat = capture.timeline.findLast(item => item.start <= time) ?? (shot && capture.timeline[0]);
    const captionShot = shot ?? (captionBeat?.video && cut.shots.find(item => item.beatId === captionBeat.id));
    if (captionShot?.caption && captionBeat) {
      const localFrame = Math.max(0, Math.floor((time - captionBeat.start) * FPS + 1e-7));
      drawTextLayer(ctx, { text: captionShot.caption, localFrame }, captionShot.captionStyle ?? cut.captionStyle, width, height, true);
    }
  }
}

export function renderFrame(ctx, source, capture, cut, time, bounds = { x: 0, y: 0, width: capture.width, height: capture.height }, backgroundImage, videoSources, depthLayers = [], projectionReplay = {}) {
  const size = frameSize(cut);
  const { width, height } = size;
  const shot = shotAt(capture, cut, time);
  ctx.save();
  try {
    ctx.setTransform(ctx.canvas.width / width, 0, 0, ctx.canvas.height / height, 0, 0);
    drawBackground(ctx, cut, size, backgroundImage, time);
    const beat = shot?.effects?.length && capture.timeline.find(item => item.id === shot.beatId);
    const progress = beat ? (time - beat.start) / (beat.end - beat.start) : 0;
    const effects = beat ? shot.effects.filter(e => progress >= e.from && progress < e.to) : [];
    filterBackground(ctx, effects, width, height);
    const projections = activeProjections(cut, time);
    if (source && shot && !projections.some(surface => surface.replaceOriginal && ['capture', 'crop'].includes(surface.source.type))) {
      screen(ctx, source, capture, shot, cut, time, bounds, effects, depthLayers);
    }
    const videos = renderVideos(capture, cut, time);
    const placedVideos = new Set(projections.filter(surface => surface.replaceOriginal && surface.source.type === 'video')
      .map(surface => surface.source.clipId));
    drawVideos(ctx, videos.filter(video => !video.projection && !placedVideos.has(video.id)), videoSources, width, height);
    const entries = projectionInputs(cut, time, { source: projectionReplay.image ?? source,
      bounds: projectionReplay.bounds ?? bounds, capture, videos, videoSources, projectionLayers: projectionReplay.layers, projectionPlates: projectionReplay.plates, shot: shot ?? neutralProjectionCamera, size });
    if (entries.length) drawProjectionSurfaces(ctx, entries, size, cut.projectionLight);
    drawText(ctx, cut, capture, shot, time, size);
  } finally {
    finishRadiantFrame();
    ctx.restore();
  }
}
