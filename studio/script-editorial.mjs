// SPDX-License-Identifier: MIT
import { validateNewCutElementTiming } from './composition.mjs';
import { pictureVideos, restorePictureVideos } from './script-video.mjs';
import { presentationTitle } from './presentations.mjs';
export function beatId(beat, index) {
  return beat.id ?? 'beat-' + (index + 1);
}

export function beatCaption(beat) {
  return beat.caption ?? (beat.action === 'expectText' ? beat.text : beat.name).slice(0, 300);
}

function canonicalJson(value) {
  return JSON.stringify(value, (key, item) => item && typeof item === 'object' && !Array.isArray(item)
    ? Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]]))
    : item);
}

function equal(left, right) {
  return canonicalJson(left) === canonicalJson(right);
}

const cutFields = ['format', 'aspectRatio', 'outputHeight', 'title', 'cameraStyle', 'projectionSurfaces', 'projectionLight', 'projectionCamera', 'videoLanes', 'clock', 'mix', 'dismissals', 'audioClips', 'backgroundColor', 'backgroundShader', 'titles', 'captionStyle', 'pictureStartFrame', 'subtitles'];

function recordingScript({ cuts, conversation, clips, ...script }) {
  return { ...script, clips: clips.map(beat => {
    if (!beat || typeof beat !== 'object' || Array.isArray(beat)) return beat;
    const { captionStyle, ...recorded } = beat;
    return recorded;
  }) };
}

export function sameRecording(left, right) {
  return equal(recordingScript(left), recordingScript(right));
}

function sharedStyles(storyboard) {
  return new Map(storyboard.clips.map((beat, index) => [beatId(beat, index), beat.captionStyle]));
}

export function withCutEditorial(storyboard, cuts, active = storyboard, capture = null) {
  const styles = sharedStyles(storyboard);
  const activeStyles = sharedStyles(active);
  const captions = new Map((capture?.timeline ?? []).map(beat => [beat.id, beat.caption]));
  const editorial = { ...storyboard.cuts };
  for (const [id, cut] of Object.entries(cuts)) {
    const source = editorial[id];
    const current = active.cuts?.[id];
    const next = { ...source };
    for (const key of cutFields) {
      if (!equal(source?.[key], current?.[key])) continue;
      if (key === 'subtitles' && source?.[key] === undefined && cut.subtitles === true) continue;
      if (cut[key] !== undefined) next[key] = cut[key];
      else delete next[key];
    }
    if (equal(source?.pictureVideos, current?.pictureVideos)) {
      const inserts = pictureVideos(cut.shots);
      if (inserts) next.pictureVideos = inserts;
      else delete next.pictureVideos;
    }
    const overrides = { ...next.beatCaptionStyles };
    const beatCaptions = { ...next.beatCaptions };
    const beatElementAnimations = { ...next.beatElementAnimations };
    for (const shot of cut.shots) {
      const { beatId: id } = shot;
      const shared = styles.get(id);
      if (!styles.has(id)) continue;
      if (equal(valueForBeat(source?.beatElementAnimations, id), valueForBeat(current?.beatElementAnimations, id))) {
        if (shot.elementAnimations === undefined) delete beatElementAnimations[id];
        else beatElementAnimations[id] = shot.elementAnimations;
      }
      if (captions.has(id) && equal(valueForBeat(source?.beatCaptions, id), valueForBeat(current?.beatCaptions, id))) {
        if (shot.caption === captions.get(id)) delete beatCaptions[id];
        else beatCaptions[id] = shot.caption;
      }
      if (equal(shared, activeStyles.get(id)) && equal(valueForBeat(source?.beatCaptionStyles, id), valueForBeat(current?.beatCaptionStyles, id))) {
        if (equal(shot.captionStyle, shared)) delete overrides[id];
        else overrides[id] = shot.captionStyle ?? null;
      }
    }
    if (Object.keys(overrides).length) next.beatCaptionStyles = overrides;
    else delete next.beatCaptionStyles;
    if (Object.keys(beatCaptions).length) next.beatCaptions = beatCaptions;
    else delete next.beatCaptions;
    if (Object.keys(beatElementAnimations).length) next.beatElementAnimations = beatElementAnimations;
    else delete next.beatElementAnimations;
    if (Object.keys(next).length) editorial[id] = next;
    else delete editorial[id];
  }
  const next = { ...storyboard };
  if (Object.keys(editorial).length) next.cuts = editorial;
  else delete next.cuts;
  return next;
}

function valueForBeat(values, id) {
  return Object.hasOwn(values ?? {}, id) ? values[id] : undefined;
}

function captionStyle(cut, styles, id) {
  return Object.hasOwn(cut?.beatCaptionStyles ?? {}, id) ? cut.beatCaptionStyles[id] ?? undefined : styles.get(id);
}

export function applyCutEditorial(base, storyboard, cuts, capture = null) {
  const before = sharedStyles(base);
  const after = sharedStyles(storyboard);
  const captions = new Map((capture?.timeline ?? []).map(beat => [beat.id, beat.caption]));
  const updated = {};
  for (const [id, cut] of Object.entries(cuts)) {
    const priorCut = base.cuts?.[id];
    const nextCut = storyboard.cuts?.[id];
    const next = { ...cut };
    for (const key of cutFields) {
      if (equal(priorCut?.[key], nextCut?.[key])) continue;
      if (nextCut?.[key] !== undefined) next[key] = nextCut[key];
      else if (key === 'subtitles') next.subtitles = true;
      else if (key === 'title') next.title = presentationTitle(id);
      else delete next[key];
    }
    next.shots = cut.shots.map(shot => {
      const prior = captionStyle(priorCut, before, shot.beatId);
      const style = captionStyle(nextCut, after, shot.beatId);
      const captured = captions.get(shot.beatId);
      const oldCaption = valueForBeat(priorCut?.beatCaptions, shot.beatId) ?? captured;
      const caption = valueForBeat(nextCut?.beatCaptions, shot.beatId) ?? captured;
      const priorAnimations = valueForBeat(priorCut?.beatElementAnimations, shot.beatId);
      const animations = valueForBeat(nextCut?.beatElementAnimations, shot.beatId);
      if (equal(prior, style) && oldCaption === caption && equal(priorAnimations, animations)) return shot;
      const updatedShot = { ...shot };
      if (oldCaption !== caption && caption !== undefined) updatedShot.caption = caption;
      if (!equal(priorAnimations, animations)) {
        if (animations === undefined) delete updatedShot.elementAnimations;
        else updatedShot.elementAnimations = structuredClone(animations);
      }
      if (style === undefined) delete updatedShot.captionStyle;
      else updatedShot.captionStyle = style;
      return updatedShot;
    });
    if (!equal(priorCut?.pictureVideos, nextCut?.pictureVideos)) {
      next.shots = restorePictureVideos(next.shots, nextCut?.pictureVideos);
    }
    if (!equal(next, cut)) {
      validateNewCutElementTiming(next, capture, cut);
      updated[id] = next;
    }
  }
  return updated;
}
