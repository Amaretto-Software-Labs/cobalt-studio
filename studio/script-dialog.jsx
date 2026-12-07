// SPDX-License-Identifier: MIT
import React, { useEffect, useRef, useState } from 'react';
import { Circle, FolderOpen, LoaderCircle, X } from 'lucide-react';
import { parseStoryboard, printStoryboard, requestProject } from './project.js';

export function ScriptDialog({ save, dirty, script: editorScript, setScript, storyboard, useCurrentScript, restoreScript, close, record, status }) {
  const dialog = useRef(null);
  const fileInput = useRef(null);
  const revision = useRef(0);
  const [edited, setEdited] = useState(false);
  const script = useCurrentScript && !edited ? printStoryboard(storyboard) : editorScript;
  const [library, setLibrary] = useState({ samples: [], saved: [] });
  const [restoring, setRestoring] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const recording = status.action === 'record';
  const savingProject = status.action === 'save';
  const busy = recording || restoring || saving || status.action === 'chat';
  const recordError = status.error && status.operation === 'record' ? status.message : '';
  useEffect(() => {
    let open = true;
    dialog.current?.showModal();
    requestProject('scripts').then(result => { if (open) setLibrary(result); })
      .catch(error => { if (open) setError(error.message); });
    return () => { open = false; revision.current++; };
  }, []);

  function editScript(value) {
    setEdited(true);
    revision.current++;
    setError('');
    setNotice('');
    setScript(value);
  }

  async function loadScript(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const version = ++revision.current;
    if (file.size > 1024 * 1024) {
      setError('Choose a script smaller than 1 MiB.');
      return;
    }
    try {
      const loaded = await file.text();
      if (version === revision.current) editScript(loaded);
    } catch (error) {
      if (version === revision.current) setError(error.message);
    }
  }

  async function saveToLibrary() {
    setSaving(true);
    setError('');
    try {
      const storyboard = parseStoryboard(script);
      if (!await save()) throw new Error('Save the current project before adding this version to the library.');
      const result = await requestProject('scripts', { storyboard });
      setLibrary(current => ({ ...current, saved: result.saved }));
      setNotice('Script saved to this project.');
    } catch (error) {
      setError(error.message);
    } finally {
      setSaving(false);
    }
  }

  async function restore() {
    revision.current++;
    setError('');
    setNotice('');
    setRestoring(true);
    try {
      if (await restoreScript()) setEdited(false);
    } finally {
      setRestoring(false);
    }
  }

  function download() {
    try {
      const plan = parseStoryboard(script);
      const url = URL.createObjectURL(new Blob([printStoryboard(plan) + '\n'], { type: 'application/json' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = (plan.title?.replace(/[^a-z0-9_-]+/gi, '-').slice(0, 100) || 'storyboard') + '.json';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      setError(error.message);
    }
  }

  async function submit(event) {
    event.preventDefault();
    let next;
    try {
      next = parseStoryboard(script);
      setError('');
    } catch (error) {
      setError(error.message);
      return;
    }
    revision.current++;
    if (await record(next)) close();
  }

  return (
    <dialog className="script-dialog" ref={dialog} aria-labelledby="script-title" onClose={close}>
      <form onSubmit={submit}>
        <div className="dialog-heading">
          <div><h2 id="script-title">Demo script</h2><p>Edit the walkthrough and each cut’s text layers.</p></div>
          <button type="button" className="icon-button" aria-label="Close script" onClick={close}><X size={20} /></button>
        </div>
        <div className="script-library">
          <select aria-label="Script library" value="" disabled={busy} onChange={event => {
            const entry = [...library.saved, ...library.samples].find(item => item.id === event.target.value);
            if (entry) editScript(printStoryboard(entry.storyboard));
          }}>
            <option value="" disabled>Load from library…</option>
            <optgroup label="Saved in this project">{library.saved.map(item =>
              <option key={item.id} value={item.id}>{item.storyboard.title} · {new Date(item.savedAt).toLocaleString()}</option>)}</optgroup>
            <optgroup label="Sample scripts">{library.samples.map(item =>
              <option key={item.id} value={item.id}>{item.storyboard.title}</option>)}</optgroup>
          </select>
          <button type="button" className="button" disabled={busy || savingProject} onClick={saveToLibrary}>Save to library</button>
        </div>
        <div className="script-files" role="group" aria-label="Script files">
          <input ref={fileInput} type="file" accept=".json,application/json" hidden aria-label="Load storyboard JSON" onChange={loadScript} />
          <button type="button" className="button" disabled={busy} onClick={() => fileInput.current?.click()}><FolderOpen size={15} /> Load JSON</button>
          <button type="button" className="button" disabled={busy} onClick={download}>Download JSON</button>
        </div>
        <label className="visually-hidden" htmlFor="storyboard-source">Storyboard JSON</label>
        <textarea id="storyboard-source" value={script} spellCheck={false} disabled={busy} onChange={event => editScript(event.target.value)} />
        {notice && <p role="status">{notice}</p>}
        {(error || recordError || (status.operation === 'save' && status.error)) && <p className="dialog-error" role="alert">{error || recordError || status.message}</p>}
        <div className="dialog-actions">
          <button type="button" className="button" disabled={busy || savingProject} title="Replace the editor contents with the current project’s script" onClick={restore}>Restore script</button>
          <button type="button" className="button" disabled={busy || savingProject || !dirty} aria-label="Save" onClick={() => save()}>{savingProject ? 'Saving…' : dirty ? 'Save' : 'Saved'}</button>
          <button type="submit" className="button primary" disabled={busy || savingProject}>
            {recording ? <LoaderCircle size={14} className="spin" /> : <Circle size={13} fill="currentColor" />}
            {recording ? 'Loading to timeline…' : 'Load to Timeline'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
