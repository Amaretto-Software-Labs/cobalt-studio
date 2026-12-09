// SPDX-License-Identifier: MIT
import { createCuts } from './composition.mjs';
import { presentationSpecs } from './presentations.mjs';
import { applyCutEditorial, sameRecording, withCutEditorial } from './script-editorial.mjs';

export function reuseHostedTake(project, body) {
  if ((project.chatRevision ?? null) !== body.chatRevision || !project.capture ||
      (body.captureId ?? null) !== project.capture.id) {
    const error = new Error('The current script or take changed. Reload the project to continue.');
    error.code = 'stale_project';
    throw error;
  }
  if (!sameRecording(project.storyboard, body.storyboard)) {
    throw new Error('Record this storyboard to apply its walkthrough changes.');
  }
  const base = withCutEditorial(project.storyboard, project.cuts, project.storyboard, project.capture);
  const after = applyCutEditorial(base, body.storyboard, project.cuts, project.capture);
  const desired = presentationSpecs(body.storyboard);
  const added = Object.keys(desired).filter(id => !Object.hasOwn(project.cuts, id));
  if (added.length) Object.assign(after, createCuts(project.capture, { ...body.storyboard, cuts: Object.fromEntries(added.map(id => [id, desired[id]])) }));
  const retained = { ...project.cuts, ...after };
  const removed = Object.keys(presentationSpecs(base)).filter(id => !Object.hasOwn(desired, id));
  const before = {}, exports = { ...project.exports };
  for (const id of removed) { delete retained[id]; delete exports[id]; }
  for (const id of Object.keys(after)) { before[id] = project.cuts[id]; delete exports[id]; }
  const updated = { ...project, storyboard: body.storyboard, cuts: retained, exports, chatRevision: crypto.randomUUID() };
  delete updated.editorText;
  delete updated.scriptDraft;
  return { project: updated, editorialEdit: { before, after } };
}
