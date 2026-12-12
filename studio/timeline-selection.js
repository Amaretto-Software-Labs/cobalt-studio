// SPDX-License-Identifier: MIT
import { clipFrames, videoPlacement, VIDEO_FPS } from './video-clips.mjs';
import { beatAt } from './project.js';

export function resolveSelection(cut, timeline, time, selection) {
  const { kind, id } = selection;
  const title = kind === 'title' && cut.titles?.find(item => item.id === id);
  const surface = kind === 'surface' && cut.projectionSurfaces?.find(item => item.id === id);
  const audio = kind === 'audio' && cut.audioClips?.find(item => item.id === id);
  const captionSelection = kind === 'caption' ? { beatId: id } : null;
  const cutSettings = kind === 'settings' && (id ?? true);
  const currentBeat = beatAt(timeline, time);
  const selectedVideo = kind === 'video' && videoPlacement(cut, id);
  const selectedClip = selectedVideo?.lane > 0 ? selectedVideo : (currentBeat?.video ? videoPlacement(cut, currentBeat.id) : null);
  const beatIndex = currentBeat ? timeline.indexOf(currentBeat) : -1;
  const shot = !currentBeat?.video && cut.shots.find(item => item.beatId === currentBeat?.id);
  const effect = kind === 'effect' ? shot?.effects?.find(item => item.id === id) : undefined;
  return { title, surface, audio, captionSelection, cutSettings, currentBeat, selectedClip, beatIndex, shot, effect };
}

export function timelineSelection(layout, playback, timeline, select) {
  function openInspector() {
    if (!layout.panels.inspector.open || layout.panels.inspector.tab !== 'Inspector') layout.change('inspector', { open: true, tab: 'Inspector' });
  }

  function inspect(kind, id) {
    playback.pause();
    select(kind, id);
    openInspector();
  }

  function selectTitle(item) {
    inspect('title', item.id);
    if (playback.time < item.startFrame / VIDEO_FPS ||
        playback.time >= (item.startFrame + item.durationFrames) / VIDEO_FPS) playback.seek(item.startFrame / VIDEO_FPS);
    if (playback.view === 'stage') playback.setView('split');
  }

  function selectCaption(beat) {
    inspect('caption', beat?.id);
    if (beat && (playback.time < beat.start || playback.time >= beat.end)) playback.seek((beat.start + beat.end) / 2);
  }

  function selectClip(clip) {
    inspect('video', clip.id);
    playback.seek(clip.lane ? clip.startFrame / VIDEO_FPS : timeline[clip.index].start);
  }

  function selectAudio(item) {
    inspect('audio', item.id);
    const start = item.startFrame / VIDEO_FPS;
    if (playback.time < start || playback.time >= (item.startFrame + clipFrames(item)) / VIDEO_FPS) playback.seek(start);
    if (playback.view === 'stage') playback.setView('split');
  }

  function selectBeat(beat) {
    select(beat.video ? 'video' : 'shot', beat.id);
    playback.pause();
    playback.seek(beat.start + (beat.end - beat.start) * .55);
  }

  function selectEffect(beat, item) {
    playback.pause();
    select('effect', item?.id);
    if (!item) return;
    openInspector();
    const progress = (playback.time - beat.start) / (beat.end - beat.start);
    if (progress < item.from || progress >= item.to) playback.seek(beat.start + (item.from + item.to) / 2 * (beat.end - beat.start));
    if (item.rect && playback.view === 'stage') playback.setView('split');
  }

  return { openInspector, inspect, selectTitle, selectCaption, selectClip, selectAudio, selectBeat, selectEffect };
}
