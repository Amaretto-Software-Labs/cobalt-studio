// SPDX-License-Identifier: MIT
import { validateVideo, validateVideoLanes } from './video-clips.mjs';
import { validateTextStyle } from './text-layers.mjs';

// Anchor inserts to a recorded clip ID so they survive a fresh capture with different timings.
export function pictureVideos(shots) {
  const inserts = [];
  let after = null;
  for (const shot of shots) {
    if (shot.video) {
      const insert = { id: shot.beatId, after, video: shot.video };
      if (shot.caption !== undefined) insert.caption = shot.caption;
      if (shot.captionStyle !== undefined) insert.captionStyle = shot.captionStyle;
      inserts.push(insert);
    } else after = shot.beatId;
  }
  return inserts.length ? inserts : undefined;
}

export function restorePictureVideos(shots, inserts = []) {
  const groups = new Map();
  for (const { id, after, video, caption = '', captionStyle } of inserts) {
    if (!groups.has(after)) groups.set(after, []);
    const shot = { beatId: id, video: structuredClone(video), caption };
    if (captionStyle !== undefined) shot.captionStyle = structuredClone(captionStyle);
    groups.get(after).push(shot);
  }
  const result = [...(groups.get(null) ?? [])];
  for (const shot of shots) {
    if (!shot.video) result.push(shot, ...(groups.get(shot.beatId) ?? []));
  }
  return result;
}

export function scriptVideos(cut) {
  return [
    ...(cut.pictureVideos ?? []).map((insert) => insert.video),
    ...(cut.videoLanes ?? []).flatMap((lane) => lane.map((clip) => clip.video)),
    ...(cut.projectionSurfaces ?? []).flatMap((surface) => (surface.source?.video ? [surface.source.video] : [])),
  ];
}

export function validateScriptVideos(cut, recordedIds) {
  const ids = new Set(recordedIds);
  const shots = [...ids].map((beatId) => ({ beatId }));
  const inserts = cut.pictureVideos ?? [];
  if (!Array.isArray(inserts)) throw new Error('Provide an array of imported picture clips.');
  for (const clip of inserts) {
    if (
      !clip?.video ||
      typeof clip.id !== 'string' ||
      !clip.id ||
      ids.has(clip.id) ||
      (clip.after !== null && !recordedIds.has(clip.after))
    ) {
      throw new Error('Each imported picture clip needs a unique ID and a recorded clip anchor or null.');
    }
    if (clip.caption !== undefined && (typeof clip.caption !== 'string' || clip.caption.length > 300))
      throw new Error('Invalid imported clip caption.');
    if (clip.captionStyle !== undefined) validateTextStyle(clip.captionStyle);
    ids.add(clip.id);
    shots.push({ beatId: clip.id, video: clip.video });
  }
  validateVideoLanes({ shots, videoLanes: cut.videoLanes });
  const videoIds = new Set([
    ...inserts.map((clip) => clip.id),
    ...(cut.videoLanes ?? []).flat().map((clip) => clip.id),
  ]);
  for (const surface of cut.projectionSurfaces ?? []) {
    if (surface.source?.type !== 'video') continue;
    if (surface.source.video) validateVideo(surface.source.video);
    if (surface.source.clipId && !videoIds.has(surface.source.clipId))
      throw new Error('Projection video clip is missing from this storyboard.');
  }
}
