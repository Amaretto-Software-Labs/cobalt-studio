// SPDX-License-Identifier: MIT
import { sceneText } from './scene-text.mjs';
import { hostFetch } from './host.mjs';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { clearProjectDraft, recoverProjectDraft, storeProjectDraft } from './project-recovery.js';

export async function requestProject(path, payload, signal) {
  const response = await hostFetch('/api/' + path, payload === undefined ? undefined : {
    signal,
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const result = await response.json().catch(error => {
    if (error instanceof SyntaxError) return null;
    throw error;
  });
  if (!response.ok || !result || result.error) {
    const error = new Error(result?.error || 'The studio could not complete this request.');
    error.code = result?.code;
    throw error;
  }
  if (path === 'project') return { project: result, draftScope: response.headers.get('X-Studio-Draft-Scope') };
  return result;
}

async function renderExport(payload, setProgress, setLocalExport) {
  let previousDetail;
  const jobId = crypto.randomUUID();
  try {
    await requestProject('export', { ...payload, jobId });
  } catch (error) {
    // When the acknowledgement is lost, the server may already be rendering this ID.
    if (!(error instanceof TypeError)) throw error;
  }
  let failures = 0;
  for (;;) {
    let job;
    try {
      job = await requestProject('exports/' + jobId);
      failures = 0;
    } catch (error) {
      if (!(error instanceof TypeError)) throw error;
      if (++failures >= 10) throw new Error('Lost contact with Demo Studio. Reopen the project when the server is available to check the export.');
    }
    if (job?.state === 'complete') return job.project;
    if (job?.state === 'cancelled') return null;
    if (job) {
      setProgress(job.progress);
      const detail = JSON.stringify(job.localExport);
      if (previousDetail !== detail) setLocalExport(job.localExport);
      previousDetail = detail;
    }
    await new Promise(resolve => setTimeout(resolve, 500));
  }
}

export function printStoryboard(storyboard) {
  return JSON.stringify(storyboard, null, 2);
}

export function parseStoryboard(script) {
  const storyboard = JSON.parse(script);
  if (!storyboard || typeof storyboard !== 'object' || Object.hasOwn(storyboard, 'beats') || !Array.isArray(storyboard.clips)) {
    throw new Error('The storyboard must define a clips array.');
  }
  return storyboard;
}

export function timecode(seconds, milliseconds = false) {
  const elapsed = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
  const minutes = Math.floor(elapsed / 60);
  const remainder = Math.floor(elapsed % 60);
  const stamp = String(minutes).padStart(2, '0') + ':' + String(remainder).padStart(2, '0');
  return milliseconds ? stamp + '.' + String(Math.floor(elapsed * 1000) % 1000).padStart(3, '0') : stamp;
}

export function beatAt(timeline, time) {
  return timeline.findLast(beat => beat.start <= time) ?? timeline[0];
}

export function useProject() {
  const [project, setProject] = useState(null);
  const [reloadCount, setReloadCount] = useState(0);
  const [drafts, setDrafts] = useState({});
  const [script, setScript] = useState('');
  const [savedScript, setSavedScript] = useState('');
  const [presentationBusy, setPresentationBusy] = useState(false);
  const latestProject = useRef(null);
  const [status, setStatus] = useState({ action: 'project', message: '', error: false });
  const pending = useRef(false);
  const saving = useRef(null);
  const queuedExport = useRef(null);
  const failedSave = useRef(null);
  const scriptRevision = useRef(null);
  const scriptBase = useRef(null);
  const draftScope = useRef(null);
  const departureDraft = useRef(null);
  const [chatWorking, setChatWorking] = useState(false);
  const [progress, setProgress] = useState(0);
  const [localExport, setLocalExport] = useState(null);

  async function run(action, payload, success, automatic = false, onEditorialEdit) {
    if (pending.current) return false;
    pending.current = true;
    if (action === 'save') saving.current = payload;
    let message = '';
    if (action === 'chat') message = payload.edited ? 'Applying the script edit…' : 'Saving the conversation…';
    if (action === 'presentations') message = 'Updating presentations…';
    if (action === 'record') message = payload.reuseCapture ? 'Loading the script into the current take…' : 'Recording the demo…';
    setStatus({ action, message, error: false, automatic });
    try {
      setProgress(0);
      const result = action === 'export' ? await renderExport(payload, setProgress, setLocalExport) : await requestProject(action, payload);
      if (action === 'export' && result === null) {
        setStatus({ action: '', message: sceneText.cancelledExport, error: false });
        return false;
      }
      const updated = result.project ?? result;
      let recovered;
      if (action === 'save') {
        // Keep ongoing playbacks and drags attached to the same take and shots.
        updated.capture = project.capture;
        for (const [id, received] of Object.entries(updated.cuts)) {
          const local = payload.edits.find(edit => edit.cut.id === id)?.cut ?? project.cuts[id];
          if (JSON.stringify(local) === JSON.stringify(received)) updated.cuts[id] = local;
        }
      }
      if (action === 'presentations') updated.capture = latestProject.current.capture;
      latestProject.current = updated;
      setProject(updated);
      if (action === 'project') {
        draftScope.current = result.draftScope;
        setReloadCount(count => count + 1);
      }
      if (action === 'project' || action === 'record' || action === 'chat' || action === 'presentations') {
        const printed = updated.editorText ?? printStoryboard(updated.scriptDraft ?? updated.storyboard);
        scriptRevision.current = updated.chatRevision ?? null;
        if (action === 'project' && !project) recovered = recoverProjectDraft(draftScope.current, updated, printed);
        scriptBase.current = recovered?.scriptBase ?? printed;
        setScript(recovered?.script ?? printed);
        setSavedScript(printed);
        if (action !== 'chat' || updated.capture?.id !== project.capture?.id || result.editorialEdit) setDrafts(recovered?.drafts ?? {});
        if (result.editorialEdit) {
          updated.capture = project.capture;
          onEditorialEdit?.(result.editorialEdit);
        }
      } else if (action === 'save') {
        failedSave.current = null;
        if (payload.script !== undefined) {
          const stored = payload.script ?? printStoryboard(updated.storyboard);
          if (payload.script === null) setScript(stored);
          scriptBase.current = stored;
          setSavedScript(stored);
          scriptRevision.current = updated.chatRevision ?? null;
        }
        setDrafts(current => {
          const next = { ...current };
          for (const { cut } of payload.edits) {
            const draft = next[cut.id];
            if (!draft || JSON.stringify(draft.cut) === JSON.stringify(cut)) delete next[cut.id];
            else next[cut.id] = { ...draft, baseCut: cut };
          }
          return next;
        });
      } else if (action === 'export') {
        setDrafts(current => {
          if (current[payload.cut.id]?.cut !== payload.cut) return current;
          const next = { ...current };
          delete next[payload.cut.id];
          return next;
        });
      }
      if (recovered?.conflict) {
        setStatus({ action: '', message: recovered.foreignDraft ? 'The project changed while you had unsaved edits. Download your draft before continuing.' : 'Your recovered edits conflict with changes saved in another editor.', error: true, conflict: true, foreignDraft: recovered.foreignDraft });
      } else if (result.recordingError) {
        setStatus({ action: '', operation: action, message: 'Conversation and draft saved. ' + result.recordingError, error: true });
      } else {
        setStatus({ action: '', message: success, error: false });
      }
      return action === 'presentations' ? result.selected : true;
    } catch (error) {
      if (action === 'save') failedSave.current = { drafts, script };
      setStatus({ action: '', message: error.message, error: true, operation: action, conflict: error.code === 'stale_project' });
      return false;
    } finally {
      if (action === 'export') setLocalExport(null);
      saving.current = null;
      pending.current = false;
    }
  }

  useEffect(() => { void run('project'); }, []);

  useLayoutEffect(() => {
    if (!project) return;
    function stash() {
      departureDraft.current = storeProjectDraft(draftScope.current, project.capture?.id, drafts, script, scriptBase.current, saving.current);
    }
    function resume() {
      clearProjectDraft(departureDraft.current);
      departureDraft.current = null;
    }
    window.addEventListener('pagehide', stash);
    window.addEventListener('pageshow', resume);
    return () => {
      window.removeEventListener('pagehide', stash);
      window.removeEventListener('pageshow', resume);
    };
  }, [project, drafts, script, savedScript]);

  function record(storyboard, { reuseCapture = false, onEditorialEdit } = {}) {
    const message = reuseCapture ? 'Script loaded into the current take.' : 'Recording complete. Presentations now share this capture.';
    return run('record', { storyboard, reuseCapture, chatRevision: scriptRevision.current, captureId: project.capture?.id ?? null },
      message, false, onEditorialEdit);
  }

  function applyChat(storyboard, edited, baseStoryboard, onEditorialEdit, cutEditorial) {
    return run('chat', { storyboard, edited, baseStoryboard, cutEditorial, cutDrafts: edited ? drafts : undefined,
      chatRevision: scriptRevision.current, captureId: project.capture?.id ?? null }, '', false, onEditorialEdit);
  }

  function updateCut(cut) {
    const saveInFlight = saving.current?.edits.some(edit => edit.cut.id === cut.id);
    setDrafts(current => {
      // An autosave can finish before this render sees its result, so compare with the latest saved cut.
      const saved = latestProject.current.cuts[cut.id];
      const next = { ...current };
      if (!saveInFlight && JSON.stringify(cut) === JSON.stringify(saved)) {
        delete next[cut.id];
      } else {
        next[cut.id] = { cut, baseCut: current[cut.id]?.baseCut ?? saved };
      }
      return next;
    });
  }

  function save(automatic = false) {
    const edits = Object.values(drafts);
    if (status.conflict) return Promise.resolve(false);
    if (!edits.length && script === savedScript) return Promise.resolve(true);
    const payload = { edits, captureId: project.capture?.id ?? null };
    if (script !== savedScript) Object.assign(payload, { script, baseScript: scriptBase.current });
    return run('save', payload, automatic ? '' : 'Project saved.', automatic);
  }

  async function managePresentation(action, id, title) {
    if (pending.current) return false;
    setPresentationBusy(true);
    try {
      if (!await save()) return false;
      const current = latestProject.current;
      return await run('presentations', { action, id, title, baseCuts: current.cuts, captureId: current.capture?.id ?? null }, 'Presentations updated.');
    } finally {
      setPresentationBusy(false);
    }
  }

  function restoreScript() {
    return run('save', { edits: Object.values(drafts), script: null, baseScript: scriptBase.current,
      captureId: project.capture?.id ?? null }, '');
  }

  useEffect(() => {
    const failed = failedSave.current;
    if (!project || status.action || status.conflict || (failed?.drafts === drafts && failed.script === script) || chatWorking ||
        (!Object.keys(drafts).length && script === savedScript)) return;
    const timer = setTimeout(() => { void save(true); }, 800);
    return () => clearTimeout(timer);
  }, [project, status, drafts, script, savedScript, chatWorking]);

  function editPayload(cut) {
    return { cut, baseCut: drafts[cut.id]?.baseCut ?? project.cuts[cut.id], captureId: project.capture?.id ?? null };
  }

  function exportCut(cut) {
    // Autosave can begin between pointer-down and click on the export button.
    if (saving.current) {
      queuedExport.current = cut.id;
      return;
    }
    return run('export', editPayload(cut), 'Export complete.');
  }

  useEffect(() => {
    const id = queuedExport.current;
    if (!id || status.action) return;
    queuedExport.current = null;
    if (!status.error) void exportCut(drafts[id]?.cut ?? project.cuts[id]);
  }, [status, drafts, project]);

  function acceptElementEdit(change) {
    const current = latestProject.current;
    if (change.reload) {
      setStatus({ action: '', error: true, message: 'This project changed while disconnected. Reload to see the latest edits.' });
      return false;
    }
    if ((current?.capture?.id ?? null) !== change.captureId || current.chatRevision === change.chatRevision) return false;
    const ids = Object.keys(change.after);
    if (pending.current || (current.chatRevision ?? null) !== change.priorChatRevision || ids.some(id => drafts[id] ||
        JSON.stringify(current.cuts[id]) !== JSON.stringify(change.before[id]))) {
      setStatus({ action: '', error: true, message: 'An agent edited this presentation. Reload the project to see its changes.' });
      return false;
    }
    const exports = { ...current.exports };
    for (const id of ids) delete exports[id];
    const updated = { ...current, cuts: { ...current.cuts, ...change.after }, exports, chatRevision: change.chatRevision };
    scriptRevision.current = change.chatRevision;
    latestProject.current = updated;
    setProject(updated);
    return true;
  }

  return {
    acceptElementEdit, project, reloadCount, drafts, script, setScript, setChatWorking, scriptDirty: script !== savedScript, status, progress, localExport: progress < 1 ? localExport : null, updateCut, record, applyChat,
    reload: () => run('project'),
    save, restoreScript, managePresentation, presentationBusy,
    exportCut,
  };
}
