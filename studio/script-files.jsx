// SPDX-License-Identifier: MIT
import React, { useEffect, useRef, useState } from 'react';
import { FolderOpen } from 'lucide-react';
import { SelectMenu } from './select-menu.jsx';
import { parseStoryboard, printStoryboard, requestProject } from './project.js';

export function ScriptFiles({ script, save, openDraft, status }) {
  const fileInput = useRef(null);
  const revision = useRef(0);
  const [library, setLibrary] = useState({ samples: [], saved: [] });
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const savingProject = status.action === 'save';
  const busy = saving || Boolean(status.action && !savingProject);
  useEffect(() => {
    let open = true;
    requestProject('scripts').then(result => { if (open) setLibrary(result); })
      .catch(error => { if (open) setError(error.message); });
    return () => { open = false; revision.current++; };
  }, []);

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
      if (version === revision.current) openDraft(loaded);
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

  return <>
    <div className="script-library">
      <SelectMenu label="Script library" value="" disabled={busy} placeholder="Load from library…"
        options={[
          ...library.saved.map(item => ({ value: item.id, group: 'Saved in this project',
            label: item.storyboard.title + ' · ' + new Date(item.savedAt).toLocaleString() })),
          ...library.samples.map(item => ({ value: item.id, group: 'Sample scripts', label: item.storyboard.title })),
        ]} onChange={id => {
          const entry = [...library.saved, ...library.samples].find(item => item.id === id);
          if (entry) openDraft(printStoryboard(entry.storyboard));
        }} />
      <button type="button" className="button" disabled={busy || savingProject} onClick={saveToLibrary}>Save to library</button>
    </div>
    <div className="script-files" role="group" aria-label="Script files">
      <input ref={fileInput} type="file" accept=".json,application/json" hidden aria-label="Load storyboard JSON" onChange={loadScript} />
      <button type="button" className="button" disabled={busy} onClick={() => fileInput.current?.click()}><FolderOpen size={15} /> Load JSON</button>
      <button type="button" className="button" disabled={busy} onClick={download}>Download JSON</button>
    </div>
    {notice && <p role="status">{notice}</p>}
    {error && <p className="dialog-error" role="alert">{error}</p>}
  </>;
}
