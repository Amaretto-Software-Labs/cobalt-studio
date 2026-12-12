// SPDX-License-Identifier: MIT
import React from 'react';
import { Circle, FileCode2, Folders, Redo2, Save, Undo2 } from 'lucide-react';
import { ThemePicker } from './theme-picker.jsx';
import { ActionMenu } from './action-menu.jsx';

export function Header({ busy, record, edit, save, canSave, history, openProjects, accountMount }) {
  return (
    <header className="header">
      <div className="brand">
        <svg className="brand-mark" aria-hidden="true" width="32" height="32" viewBox="0 0 64 64" fill="none">
          <path d="M40 10H22C15.3726 10 10 15.3726 10 22V42C10 48.6274 15.3726 54 22 54H40L32 42H24C22.8954 42 22 41.1046 22 40V24C22 22.8954 22.8954 22 24 22H32L40 10Z" fill="currentColor"/>
          <path d="M41 21L56 32L41 43V21Z" fill="#1268E3"/>
        </svg>
        <span className="brand-name">Cobalt Studio</span>
      </div>
      <span className="header-divider" aria-hidden="true" />
      <div className="header-actions" role="group" aria-label="Project actions">
        <ActionMenu label="File" disabled={busy && !history && !openProjects} items={[
          ...(openProjects ? [{ label: 'Projects', icon: Folders, onSelect: openProjects, disabled: busy && Boolean(history) }] : []),
          { label: 'Edit script…', icon: FileCode2, onSelect: edit, disabled: busy },
          { label: 'Save now', icon: Save, onSelect: save, disabled: busy || !canSave },
        ]} />
        <div className="header-history">
          <button type="button" className="quiet-button" disabled={!history?.canUndo} onClick={history?.undo}
            aria-label="Undo edit" aria-keyshortcuts="Meta+Z Control+Z" title="Undo edit (⌘Z / Ctrl+Z)"><Undo2 size={15} /></button>
          <button type="button" className="quiet-button" disabled={!history?.canRedo} onClick={history?.redo}
            aria-label="Redo edit" aria-keyshortcuts="Meta+Shift+Z Control+Shift+Z Control+Y" title="Redo edit (⌘⇧Z / Ctrl+Shift+Z / Ctrl+Y)"><Redo2 size={15} /></button>
        </div>
        <span className="header-divider" aria-hidden="true" />
        <button type="button" className="button record-button" aria-label="Record demo" title="Record demo" onClick={record} disabled={busy}><Circle size={10} fill="currentColor" /><span>Record demo</span></button>
      </div>
      <div className="header-utilities">
        <ThemePicker />
        {accountMount && <div className="header-account" ref={accountMount} />}
      </div>
    </header>
  );
}
