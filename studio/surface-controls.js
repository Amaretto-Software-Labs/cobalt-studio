// SPDX-License-Identifier: MIT
import { defaultProjectionSurface, MAX_SURFACES, surfaceAxisLimits } from './projection-surfaces.mjs';
import { clipFrames, filmDuration, VIDEO_FPS } from './video-clips.mjs';
import { changeSurface, changeSurfaceKey } from './surface-edits.mjs';

export function surfaceControls({ cut, capture, editedCapture, timeline, playback, history, inspect,
  selectedClip, surface, title, audio, captionSelection, setVideoOpen }) {
  function selectSurface(item, seekToSurface = true) {
    inspect('surface', item.id);
    if (seekToSurface && (playback.frame < item.startFrame || playback.frame >= item.startFrame + item.durationFrames)) {
      playback.seek(item.startFrame / VIDEO_FPS);
    }
    if (playback.view === 'film') playback.setView('split');
  }
  function editSurface(item, patch, group) {
    const { updated, next, timingChanged } = changeSurface(cut, item, patch);
    history.editCut(updated, group);
    if (timingChanged && (playback.frame < next.startFrame || playback.frame >= next.startFrame + next.durationFrames)) {
      playback.seek(next.startFrame / VIDEO_FPS, filmDuration(editedCapture, updated));
    }
    return true;
  }
  function editSurfacePose(item, patch, group) {
    const frame = playback.frame - item.startFrame;
    const animated = Object.keys(patch).every(key => Object.hasOwn(surfaceAxisLimits, key));
    if (animated && item.keyframes?.length && frame >= 0 && frame < item.durationFrames) {
      const change = changeSurfaceKey(item, frame, patch);
      if (change) editSurface(item, change, group);
    } else editSurface(item, patch, group);
  }
  function attachVideoToSurface(video, target) {
    const source = { type: 'video', video };
    if (target) {
      editSurface(target, { source, parentSurfaceId: undefined, replaceOriginal: false });
      return;
    }
    const start = Math.max(0, playback.frame);
    const item = defaultProjectionSurface(crypto.randomUUID(), start, clipFrames(video));
    item.name = video.name.slice(0, 120);
    item.source = source;
    editSurface(item, {});
    selectSurface(item, false);
  }
  function createSurfaceFor(source, name, startFrame, durationFrames, replaceOriginal = false) {
    if ((cut.projectionSurfaces?.length ?? 0) >= MAX_SURFACES) return;
    const item = { ...defaultProjectionSurface(crypto.randomUUID(), startFrame, durationFrames), source, name, replaceOriginal };
    editSurface(item, {});
    selectSurface(item);
  }
  function projectVideo(clip) {
    const beat = timeline.find(item => item.id === clip.id);
    const start = clip.startFrame ?? Math.ceil((beat?.start ?? 0) * VIDEO_FPS - 1e-8);
    createSurfaceFor({ type: 'video', clipId: clip.id }, clip.video.name.slice(0,120), start, clipFrames(clip.video), true);
  }
  function addSurface() {
    if (selectedClip && !surface && !title && !audio && !captionSelection) return projectVideo(selectedClip);
    if (!capture) {
      playback.pause();
      setVideoOpen('new-surface');
      return;
    }
    const last = Math.max(0, Math.round(playback.duration * VIDEO_FPS) - 1);
    const start = Math.min(last, playback.frame);
    const item = defaultProjectionSurface(crypto.randomUUID(), start, Math.min(3 * VIDEO_FPS, last - start + 1));
    editSurface(item, {}, undefined);
    selectSurface(item);
  }
  return { selectSurface, editSurface, editSurfacePose, attachVideoToSurface, createSurfaceFor, projectVideo, addSurface };
}
