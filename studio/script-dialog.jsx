// SPDX-License-Identifier: MIT
import React, { useEffect, useRef, useState } from 'react';
import { ListVideo, LoaderCircle, RotateCcw, X } from 'lucide-react';
import { parseStoryboard, printStoryboard } from './project.js';

export function ScriptDialog({ dirty, script: editorScript, setScript, storyboard, useCurrentScript, restoreScript, close, record, status }) {
  const dialog = useRef(null);
  const source = useRef(null);
  const [edited, setEdited] = useState(false);
  const [error, setError] = useState('');
  const script = useCurrentScript && !edited ? printStoryboard(storyboard) : editorScript;
  const recording = status.action === 'record';
  const busy = Boolean(status.action && status.action !== 'save');

  useEffect(() => { dialog.current.showModal(); source.current.focus(); }, []);

  function editScript(value) {
    setEdited(true);
    setError('');
    setScript(value);
  }

  async function apply(event) {
    event.preventDefault();
    let next;
    try {
      next = parseStoryboard(script);
      setError('');
    } catch (reason) {
      setError(reason.message);
      source.current.focus();
      return;
    }
    if (await record(next)) close();
  }

  return <dialog className="script-dialog storyboard-dialog" ref={dialog} aria-labelledby="script-title" onClose={close}>
    <header className="dialog-heading">
      <h2 id="script-title">Edit script</h2>
      <button type="button" className="icon-button" aria-label="Close script" onClick={close}><X size={18} /></button>
    </header>
    <form onSubmit={apply}>
      <label htmlFor="storyboard-source">Storyboard JSON</label>
      <textarea id="storyboard-source" ref={source} value={script} spellCheck={false} disabled={busy}
        onChange={event => editScript(event.target.value)} />
      {(error || status.error) && <p className="dialog-error" role="alert">{error || status.message}</p>}
      <footer className="dialog-actions">
        {!useCurrentScript && <button type="button" className="quiet-button" disabled={Boolean(status.action)}
          onClick={async () => { if (await restoreScript()) { setEdited(false); setError(''); } }}>
          <RotateCcw size={14} /> Restore script
        </button>}
        <span className="script-save-status" role="status">{status.error ? '' : status.action === 'save' ? 'Saving draft…' : dirty ? 'Unsaved edits' : 'Saved'}</span>
        <button type="submit" className="button primary" disabled={Boolean(status.action)}>
          {recording ? <LoaderCircle size={14} className="spin" /> : <ListVideo size={15} />}
          {recording ? 'Applying…' : 'Apply to timeline'}
        </button>
      </footer>
    </form>
  </dialog>;
}
