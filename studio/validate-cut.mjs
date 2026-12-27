// SPDX-License-Identifier: MIT
import { validateDismissals } from './review-rules.mjs';
import { validateMix } from './audio-mix.mjs';
import { validateAnchors } from './film-clock.mjs';
import { validateElementAnimations } from './element-animations.mjs';
import { validPresentationId, validateBackgroundColor, validatePublishSettings } from './presentations.mjs';
import { validateAudioClips } from './audio-clips.mjs';
import { validateTextStyle, validateTitles } from './text-layers.mjs';
import { validateEffects } from './effects.mjs';
import { validateVideo, validateVideoLanes } from './video-clips.mjs';
import { validateProjectionSurfaces } from './projection-surfaces.mjs';
import { validateBackgroundShader } from './radiant.mjs';
import { FPS, MIN_CAMERA_ZOOM, MAX_CAMERA_ZOOM } from './film-settings.mjs';
import { captureForCut } from './cut-timing.mjs';

function validateSources(cut, capture) {
  validateVideoLanes(cut);
  validateProjectionSurfaces(cut.projectionSurfaces, cut.projectionLight, cut.projectionCamera);
  const videoIds = new Set([...cut.shots.filter(shot => shot?.video).map(shot => shot.beatId),
    ...(cut.videoLanes ?? []).flatMap(lane => lane.map(clip => clip.id))]);
  for (const { source } of cut.projectionSurfaces ?? []) {
    if (source.type === 'video' && source.video) validateVideo(source.video);
    if (source.type === 'video' && source.clipId && !videoIds.has(source.clipId)) throw new Error('Projection video clip is missing.');
    if (source.type === 'element' && (!capture?.uiReplaySha256 || !capture.timeline.some(beat =>
      beat.elements?.some(element => element.id === source.target)))) throw new Error(`Projection element ${source.target} requires a matching editable UI recording.`);
  }
}

function validateCamera(shot) {
  for (const axis of ['panX', 'panY']) {
    const offset = shot[axis] ?? 0;
    if (!Number.isFinite(offset) || Math.abs(offset) > 1) throw new Error('Camera pan must be within one screen of the source.');
  }
  for (const property of ['depthOfField', 'tickStrength']) {
    const value = shot[property] ?? 0;
    if (!Number.isFinite(value) || value < 0 || value > 1) throw new Error(`${property} must be between 0 and 1.`);
  }
  for (const [key, min, max] of [
    ['zoom', MIN_CAMERA_ZOOM, MAX_CAMERA_ZOOM], ['focusX', 0, 1], ['focusY', 0, 1], ['tiltX', -55, 55], ['tiltY', -55, 55],
  ]) {
    if (!Number.isFinite(shot[key]) || shot[key] < min || shot[key] > max) {
      throw new Error(`${key} must be between ${min} and ${max}.`);
    }
  }
}

function validateShots(cut, capture) {
  const beats = new Map((capture?.timeline ?? []).map(beat => [beat.id, beat]));
  const seen = new Set();
  const imported = new Set();
  for (const shot of cut.shots) {
    validateTextStyle(shot?.captionStyle);
    if ((!shot?.video || shot.caption !== undefined) && (typeof shot?.caption !== 'string' || shot.caption.length > 300)) {
      throw new Error('Shot captions must have at most 300 characters.');
    }
    if (shot?.video) {
      if (shot.elementAnimations !== undefined) throw new Error('Named elements require a captured UI clip.');
      if (typeof shot.beatId !== 'string' || !shot.beatId || beats.has(shot.beatId) || imported.has(shot.beatId)) throw new Error('Invalid video clip ID.');
      imported.add(shot.beatId);
      continue;
    }
    if (!shot || !beats.has(shot.beatId) || seen.has(shot.beatId)) throw new Error('Each cut shot needs a unique captured clip.');
    seen.add(shot.beatId);
    validateEffects(shot.effects);
    if (shot.elementAnimations?.length && !capture.uiReplaySha256) {
      throw new Error('Named element animations require an editable UI recording.');
    }
    validateElementAnimations(shot.elementAnimations, beats.get(shot.beatId).elements ?? []);
    const length = shot.durationSeconds;
    if (length !== undefined && (!Number.isFinite(length) || length < 1 / FPS || length > capture.duration + 30)) {
      throw new Error('Invalid clip duration.');
    }
    validateCamera(shot);
  }
  if (seen.size !== beats.size) throw new Error('Add a shot for every captured clip.');
}

export function validateCut(cut, capture) {
  if (!cut || !validPresentationId(cut.id) || typeof cut.title !== 'string' ||
      !cut.title.trim() || cut.title.length > 120 || typeof cut.subtitles !== 'boolean' || !Array.isArray(cut.shots)) {
    throw new Error('Provide a cut title, subtitle setting and shot list.');
  }
  if (cut.backgroundImage !== undefined && (typeof cut.backgroundImage !== 'string' || !/^[a-f0-9]{64}\.(?:jpg|png|webp)$/.test(cut.backgroundImage))) {
    throw new Error('Invalid film background image.');
  }
  if (cut.pictureStartFrame !== undefined && (!Number.isSafeInteger(cut.pictureStartFrame) || cut.pictureStartFrame < 0)) {
    throw new Error('Picture start must be a nonnegative frame number.');
  }
  if (cut.cameraStyle !== undefined && !['flat', 'angled'].includes(cut.cameraStyle)) throw new Error('Invalid presentation camera style.');
  validatePublishSettings(cut);
  validateBackgroundColor(cut.backgroundColor);
  validateBackgroundShader(cut.backgroundShader);
  validateSources(cut, capture);
  validateAudioClips(cut.audioClips);
  validateTitles(cut.titles);
  validateAnchors(cut);
  validateMix(cut.mix);
  validateDismissals(cut.dismissals);
  validateTextStyle(cut.captionStyle);
  validateShots(cut, capture);
  const presentation = captureForCut(capture, cut);
  for (const [i, shot] of cut.shots.entries()) {
    const seconds = shot.transitionSeconds;
    const beat = presentation.timeline[i];
    if (seconds !== undefined && (!Number.isFinite(seconds) || seconds < 0 || seconds > beat.end - beat.start + 1e-8)) {
      throw new Error('Transition duration must be between zero and the length of the clip.');
    }
  }
  return cut;
}
