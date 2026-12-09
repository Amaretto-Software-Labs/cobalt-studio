// SPDX-License-Identifier: MIT
import { createCuts } from './composition.mjs';
import { validPresentationTitle } from './presentations.mjs';
import { withCutEditorial } from './script-editorial.mjs';

// Apply the same presentation edits used by the local authoring host.
export function editHostedPresentations(project, { action, id, title, baseCuts }, options = {}) {
  const same = options.same ?? ((left, right) => JSON.stringify(left) === JSON.stringify(right));
  if (!same(baseCuts, project.cuts)) {
    const error = new Error('Presentations changed in another editor. Reload the project.');
    error.code = 'stale_project';
    throw error;
  }
  if (!['create', 'rename', 'duplicate', 'delete'].includes(action)) throw new Error('Unknown presentation operation.');
  if (action !== 'delete' && !validPresentationTitle(title)) throw new Error('Enter a presentation name of up to 120 characters.');
  if (action !== 'create' && !Object.hasOwn(project.cuts, id)) throw new Error('Select an existing presentation.');
  const cuts = { ...project.cuts }, exports = { ...project.exports };
  let selected = id;
  if (action === 'delete') {
    if (Object.keys(cuts).length === 1) throw new Error('Keep at least one presentation.');
    delete cuts[id]; delete exports[id]; selected = Object.keys(cuts)[0];
  } else if (action === 'rename') cuts[id] = { ...cuts[id], title: title.trim() };
  else {
    selected = 'p-' + crypto.randomUUID();
    cuts[selected] = action === 'duplicate' ? { ...structuredClone(cuts[id]), id: selected, title: title.trim() }
      : createCuts(project.capture, { ...project.storyboard, cuts: { [selected]: { title: title.trim() } } })[selected];
  }
  function updateScript(script) {
    const next = withCutEditorial(script, project.cuts, project.storyboard, project.capture);
    const specs = { ...next.cuts };
    if (action === 'delete') delete specs[id];
    else if (action === 'rename') specs[id] = { ...specs[id], title: cuts[id].title };
    else specs[selected] = { ...(action === 'duplicate' ? specs[id] : {}), title: cuts[selected].title };
    return { ...next, cuts: specs };
  }
  const next = { ...project, cuts, storyboard: updateScript(project.storyboard), exports, chatRevision: crypto.randomUUID() };
  if (project.scriptDraft) next.scriptDraft = updateScript(project.scriptDraft);
  if (project.editorText) {
    try {
      const draft = JSON.parse(project.editorText);
      if (options.validateStoryboard) options.validateStoryboard(draft);
      else if (!Array.isArray(draft.clips) || typeof draft.title !== 'string') throw new Error('Incomplete storyboard');
      next.editorText = JSON.stringify(updateScript(draft), null, 2);
    }
    catch { /* Preserve incomplete manual text. */ }
  }
  return { project: next, selected };
}
