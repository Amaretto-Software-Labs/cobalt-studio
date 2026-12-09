// SPDX-License-Identifier: MIT
const prefix = 'cobalt-studio/draft/';
const projectKey = scope => prefix + scope + '/';
const scopeKey = (scope, captureId) => projectKey(scope) + (captureId ?? 'no-capture') + '/';

export function storeProjectDraft(scope, captureId, drafts, script, savedScript, inFlight) {
  const scriptEdited = script !== savedScript || (typeof inFlight?.script === 'string' && script !== inFlight.script);
  if (!scope || (!Object.keys(drafts).length && !scriptEdited)) return;
  const key = scopeKey(scope, captureId) + crypto.randomUUID();
  const snapshot = { drafts, script: scriptEdited ? script : undefined, savedScript, inFlight, time: Date.now() };
  try {
    localStorage.setItem(key, JSON.stringify(snapshot));
    sessionStorage.setItem(scopeKey(scope, captureId), key);
    sessionStorage.setItem(projectKey(scope), key);
    return key;
  } catch {
    // Browsers may disable storage or exhaust the quota.
  }
}

export function clearProjectDraft(key) {
  if (!key) return;
  try {
    localStorage.removeItem(key);
  } catch {
    // Recovery storage may no longer be accessible.
  }
}

export function recoverProjectDraft(scope, project, currentScript) {
  if (!scope) return null;
  const search = scopeKey(scope, project.capture?.id);
  try {
    const ownKey = sessionStorage.getItem(projectKey(scope)) ?? sessionStorage.getItem(search);
    const projectSearch = projectKey(scope);
    let latest;
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key?.startsWith(projectSearch)) continue;
      const snapshot = JSON.parse(localStorage.getItem(key));
      if (!snapshot?.drafts) continue;
      if (key === ownKey || !latest || snapshot.time > latest.snapshot.time) latest = { key, snapshot };
      if (key === ownKey) break;
    }
    if (!latest) return null;
    if (!latest.key.startsWith(search)) {
      return { drafts: {}, script: currentScript, scriptBase: currentScript, conflict: true, foreignDraft: latest.snapshot };
    }
    const { drafts, script, savedScript, inFlight } = latest.snapshot;
    let conflict = false;
    let missingCut = false;
    const edits = {};
    for (const [id, draft] of Object.entries(drafts)) {
      const current = project.cuts[id];
      if (!current) { conflict = true; missingCut = true; continue; }
      if (equal(draft.cut, current)) continue;
      const saving = inFlight?.edits.find(edit => edit.cut.id === id);
      const baseCut = saving && equal(saving.cut, current) ? current : draft.baseCut;
      conflict ||= !equal(baseCut, current);
      edits[id] = { cut: draft.cut, baseCut };
    }
    const editedScript = script ?? currentScript;
    const scriptBase = inFlight?.script === currentScript ? currentScript : savedScript;
    conflict ||= editedScript !== currentScript && scriptBase !== currentScript;
    if (!missingCut) localStorage.removeItem(latest.key);
    sessionStorage.removeItem(search);
    if (ownKey === latest.key) sessionStorage.removeItem(projectSearch);
    return { drafts: edits, script: editedScript, scriptBase: editedScript === currentScript ? currentScript : scriptBase, conflict, foreignDraft: missingCut ? latest.snapshot : undefined };
  } catch {
    return null;
  }
}

function equal(left, right) {
  return JSON.stringify(left) === JSON.stringify(right);
}
