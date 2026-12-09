// SPDX-License-Identifier: MIT
import React from 'react';
import { LoaderCircle } from 'lucide-react';

const taskLabels = { project: 'Loading project…', save: 'Saving project…', export: 'Rendering the video…' };

function downloadDraft(draft) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(draft, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a'); link.href = url; link.download = 'studio-recovered-draft.json'; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function StudioStatusBar({ title, cut, beat, beats, dirty, status = {}, progress, reload }) {
  const operation = status.message || taskLabels[status.action] || (dirty ? 'Unsaved changes' : 'Saved');
  const saved = !dirty && !status.action && !status.error && (!status.message || status.message === 'Project saved.');
  return (
    <footer className="studio-status-bar" aria-label="Studio status">
      <div className="studio-status-details">
        {title && <span className="studio-status-title" title={title}>{title}</span>}
        {cut && <span>{cut}</span>}
        {beats > 0 && <span className="mono">{beat > 0 ? 'Clip ' + beat + ' / ' + beats : beats + ' clips'}</span>}
        {cut && <span className={'studio-operation' + (status.error ? ' operation-error' : '')}
          data-saved={saved || undefined} role={status.error ? 'alert' : 'status'}>
          {status.action && <LoaderCircle size={12} className="spin" aria-hidden="true" />}
          {operation}
          {status.action === 'export' && <progress aria-label="Export progress" max="1" value={progress} />}
        </span>}
        {status.action === 'export' && <span className="mono" aria-hidden="true">{Math.round(progress * 100)}%</span>}
        {status.foreignDraft && <button type="button" className="button" onClick={() => downloadDraft(status.foreignDraft)}>Download draft</button>}
        {status.conflict && <button type="button" className="button studio-reload" onClick={reload}>Reload project</button>}
      </div>
      <span className="studio-copyright">© {new Date().getFullYear()} <a href="https://cobaltcode.ai/" target="_blank" rel="noreferrer">Cobalt Code Inc.</a> All rights reserved.</span>
    </footer>
  );
}
