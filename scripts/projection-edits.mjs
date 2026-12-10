// SPDX-License-Identifier: MIT
import { isDeepStrictEqual } from 'node:util';
import { captureForCut, validateCut } from '../studio/composition.mjs';
import { videoPlacement } from '../studio/video-clips.mjs';
import { getElementCut } from '../studio/element-catalog.mjs';
import { elementRevision } from './element-edits.mjs';

export function inspectProjections(project, cutId) {
  const cut = getElementCut(project, cutId);
  const capture = captureForCut(project.capture, cut);
  const clips = (cut.videoLanes ?? []).flat().map((clip) => ({ id: clip.id, startFrame: clip.startFrame }));
  for (const beat of capture?.timeline ?? []) {
    if (beat.video) clips.push({ id: beat.id, startFrame: Math.ceil(beat.start * 24 - 1e-8) });
  }
  return {
    cut: cut.id,
    fps: 24,
    surfaces: cut.projectionSurfaces ?? [],
    light: cut.projectionLight,
    camera: cut.projectionCamera,
    videos: clips.map((clip) => {
      const { name, inFrame, outFrame } = videoPlacement(cut, clip.id).video;
      return { ...clip, name, inFrame, outFrame };
    }),
    captured: Boolean(project.capture),
    editableElements: Boolean(project.capture?.uiReplaySha256),
    revision: elementRevision(project),
  };
}

export function editProjections(project, { cut: id, upsert = [], remove = [], light, camera, expectedRevision }) {
  if (typeof id !== 'string' || !id) throw new Error('Choose a presentation to edit its projection surfaces.');
  const cut = getElementCut(project, id);
  if (
    !Array.isArray(upsert) ||
    !Array.isArray(remove) ||
    upsert.length > 32 ||
    remove.length > 32 ||
    remove.some((id) => typeof id !== 'string') ||
    new Set(upsert.map((surface) => surface?.id)).size !== upsert.length
  ) {
    throw new Error('Provide unique projection IDs for each surface edit.');
  }
  const surfaces = new Map((cut.projectionSurfaces ?? []).map((surface) => [surface.id, surface]));
  for (const id of remove) surfaces.delete(id);
  for (const surface of upsert) surfaces.set(surface?.id, surface);
  const next = { ...cut };
  if (surfaces.size) next.projectionSurfaces = [...surfaces.values()];
  else delete next.projectionSurfaces;
  if (light === null) delete next.projectionLight;
  else if (light !== undefined) next.projectionLight = light;
  if (camera === null) delete next.projectionCamera;
  else if (camera !== undefined) next.projectionCamera = camera;
  if (isDeepStrictEqual(cut, next)) return { project, changedCuts: [] };
  if (expectedRevision !== elementRevision(project)) {
    const error = new Error('The project changed. Inspect the projection surfaces again.');
    error.code = 'stale_project';
    throw error;
  }
  validateCut(next, project.capture);
  const exports = { ...project.exports };
  delete exports[id];
  return { changedCuts: [id], project: { ...project, cuts: { ...project.cuts, [id]: next }, exports } };
}
