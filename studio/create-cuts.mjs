// SPDX-License-Identifier: MIT
import { presentationSpecs, presentationTitle } from './presentations.mjs';
import { restorePictureVideos } from './script-video.mjs';
import { clamp, lerp } from './film-settings.mjs';
import { validateNewCutElementTiming } from './cut-timing.mjs';

function defaultShots(capture, storyboard) {
  const timeline = capture?.timeline ?? [];
  const tutorialShots = timeline.map(beat => {
    const { target } = beat;
    const centerX = target ? (target.x + target.width / 2) / capture.width : 0.5;
    const centerY = target ? (target.y + target.height / 2) / capture.height : 0.5;
    return {
      beatId: beat.id,
      caption: beat.caption,
      zoom: target ? 1.18 : 1,
      focusX: clamp(lerp(0.5, centerX, 0.65), 0, 1),
      focusY: clamp(lerp(0.5, centerY, 0.52), 0, 1),
      panX: 0,
      panY: 0,
      tiltX: 0,
      tiltY: 0,
      depthOfField: 0,
      tickStrength: 0,
    };
  });
  const showcaseShots = tutorialShots.map((shot, index) => {
    const first = index === 0;
    const entering = index === 1;
    const last = index === tutorialShots.length - 1;
    return {
      ...shot,
      zoom: first ? 0.83 : entering ? 0.92 : last ? 1.08 : 1,
      focusX: last ? 0.55 : 0.5,
      focusY: last ? shot.focusY : 0.5,
      tiltX: first ? 16 : entering ? 8 : 0,
      tiltY: first ? -29 : entering ? -17 : 0,
      depthOfField: last ? 0 : first || entering ? 0.78 : 0.35,
      tickStrength: 0.9,
    };
  });
  // Explicit storyboard close-ups use the recorded target in both editable cuts.
  for (const [index, beat] of (storyboard?.clips ?? []).entries()) {
    const target = timeline[index]?.target;
    if (beat.zoom === undefined || !timeline[index]) continue;
    const framing = { zoom: beat.zoom };
    if (target) {
      framing.focusX = clamp((target.x + target.width / 2) / capture.width, 0, 1);
      framing.focusY = clamp((target.y + target.height / 2) / capture.height, 0, 1);
    }
    Object.assign(tutorialShots[index], framing);
    Object.assign(showcaseShots[index], framing);
  }
  return { tutorialShots, showcaseShots };
}

function applyTreatment(cut, treatment, storyboard) {
  for (const key of ['format', 'aspectRatio', 'outputHeight']) {
    if (treatment[key] !== undefined) cut[key] = treatment[key];
  }
  if (treatment?.subtitles !== undefined) cut.subtitles = treatment.subtitles;
  if (treatment?.dismissals !== undefined) cut.dismissals = structuredClone(treatment.dismissals);
  if (treatment?.mix !== undefined) cut.mix = structuredClone(treatment.mix);
  if (treatment?.clock !== undefined) cut.clock = structuredClone(treatment.clock);
  if (treatment?.audioClips) cut.audioClips = structuredClone(treatment.audioClips);
  if (treatment?.pictureStartFrame !== undefined) cut.pictureStartFrame = treatment.pictureStartFrame;
  if (treatment?.backgroundColor) cut.backgroundColor = treatment.backgroundColor;
  if (treatment?.backgroundShader) cut.backgroundShader = { ...treatment.backgroundShader };
  if (treatment?.titles !== undefined) cut.titles = structuredClone(treatment.titles);
  if (treatment?.captionStyle !== undefined) cut.captionStyle = { ...treatment.captionStyle };
  if (treatment?.projectionSurfaces !== undefined) cut.projectionSurfaces = structuredClone(treatment.projectionSurfaces);
  if (treatment?.projectionLight !== undefined) cut.projectionLight = structuredClone(treatment.projectionLight);
  if (treatment?.projectionCamera !== undefined) cut.projectionCamera = structuredClone(treatment.projectionCamera);
  const overrides = treatment?.beatCaptionStyles ?? {};
  for (const [index, shot] of cut.shots.entries()) {
    const style = Object.hasOwn(overrides, shot.beatId) ? overrides[shot.beatId] : storyboard?.clips?.[index]?.captionStyle;
    if (Object.hasOwn(treatment?.beatElementAnimations ?? {}, shot.beatId)) {
      shot.elementAnimations = structuredClone(treatment.beatElementAnimations[shot.beatId]);
    }
    if (style) shot.captionStyle = { ...style };
    if (Object.hasOwn(treatment?.beatCaptions ?? {}, shot.beatId)) shot.caption = treatment.beatCaptions[shot.beatId];
  }
  if (treatment.videoLanes) cut.videoLanes = structuredClone(treatment.videoLanes);
  if (treatment.pictureVideos) cut.shots = restorePictureVideos(cut.shots, treatment.pictureVideos);
}

export function createCuts(capture, storyboard) {
  const { tutorialShots, showcaseShots } = defaultShots(capture, storyboard);
  const cuts = {};
  for (const [id, treatment] of Object.entries(presentationSpecs(storyboard))) {
    const angled = treatment.cameraStyle === 'angled';
    const cut = { id, title: treatment.title ?? presentationTitle(id), subtitles: true,
      shots: structuredClone(angled ? showcaseShots : tutorialShots) };
    if (angled) cut.cameraStyle = 'angled';
    cuts[id] = cut;
    applyTreatment(cut, treatment, storyboard);
  }
  if (capture) for (const cut of Object.values(cuts)) validateNewCutElementTiming(cut, capture);
  return cuts;
}
