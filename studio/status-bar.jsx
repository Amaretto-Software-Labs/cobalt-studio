// SPDX-License-Identifier: MIT
import React from 'react';
import { LoaderCircle } from 'lucide-react';
import { ThemePicker } from './theme-picker.jsx';

const cuts = { tutorial: 'Tutorial', showcase: 'Showcase' };
const views = { film: 'Film', stage: 'Stage', split: 'Split' };
const taskLabels = { project: 'Loading project…', save: 'Saving project…', export: 'Rendering the MP4…' };

export function StudioStatusBar({ title, cut, view, beat, beats, dirty, status = {}, progress, reload }) {
  const operation = status.message || taskLabels[status.action] || (dirty ? 'Unsaved changes' : 'Saved');
  return (
    <footer className="studio-status-bar" aria-label="Studio status">
      <div className="studio-status-details">
        {title && <span className="studio-status-title" title={title}>{title}</span>}
        {cut && <span>{cuts[cut]}</span>}
        {view && <span>{views[view]} view</span>}
        {beats > 0 && <span className="mono">{beat > 0 ? 'Beat ' + beat + ' / ' + beats : beats + ' beats'}</span>}
        {cut && <span className={'studio-operation' + (status.error ? ' operation-error' : '')}
          role={status.error ? 'alert' : 'status'}>
          {status.action && <LoaderCircle size={12} className="spin" aria-hidden="true" />}
          {operation}
          {status.action === 'export' && <progress aria-label="Export progress" max="1" value={progress} />}
        </span>}
        {status.action === 'export' && <span className="mono" aria-hidden="true">{Math.round(progress * 100)}%</span>}
        {status.conflict && <button type="button" className="button studio-reload" onClick={reload}>Reload project</button>}
      </div>
      <span className="studio-copyright">© {new Date().getFullYear()} <a href="https://cobaltcode.ai/" target="_blank" rel="noreferrer">Cobalt Code Inc.</a> All rights reserved.</span>
      <ThemePicker />
    </footer>
  );
}
