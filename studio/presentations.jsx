// SPDX-License-Identifier: MIT
import React, { useId, useLayoutEffect, useRef, useState } from 'react';
import { Copy, Pencil, Plus, Settings2, Trash2 } from 'lucide-react';
import { useConfirmation } from './confirmation-dialog.jsx';
import { SelectMenu } from './select-menu.jsx';
import './presentations.css';

const actions = {
  create: { label: 'New presentation', Icon: Plus },
  rename: { label: 'Rename presentation', Icon: Pencil },
  duplicate: { label: 'Duplicate presentation', Icon: Copy },
  delete: { label: 'Delete presentation', Icon: Trash2 },
};

export function Presentations({ cuts, selected, select, manage, disabled, busy, error }) {
  const [open, setOpen] = useState(false);
  const options = Object.values(cuts).map(cut => ({ value: cut.id, label: cut.title }));
  return <div className="presentation-controls">
    <SelectMenu label="Presentation" value={selected} options={options} onChange={select} disabled={disabled} />
    <button type="button" className="icon-button" aria-label="Manage presentations" title="Manage presentations"
      aria-haspopup="dialog" disabled={disabled} onClick={() => setOpen(true)}><Settings2 size={16} aria-hidden="true" /></button>
    {open && <PresentationDialog selected={cuts[selected]} canDelete={options.length > 1} busy={busy} error={error}
      close={() => setOpen(false)} manage={manage} />}
  </div>;
}

function PresentationDialog({ selected, canDelete, busy, error, close, manage }) {
  const dialog = useRef(null);
  const input = useRef(null);
  const heading = useId();
  const [action, setAction] = useState(null);
  const [title, setTitle] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [confirm, confirmation] = useConfirmation();
  const locked = busy || submitting;
  useLayoutEffect(() => {
    const modal = dialog.current;
    modal.showModal();
    return () => modal.close();
  }, []);
  useLayoutEffect(() => {
    if (!action) return;
    input.current.focus();
    input.current.select();
  }, [action]);

  async function apply(operation, name) {
    setSubmitting(true);
    try {
      if (await manage(operation, operation === 'create' ? undefined : selected.id, name)) close();
    } finally {
      setSubmitting(false);
    }
  }

  async function choose(next) {
    if (next === 'delete') {
      if (await confirm({ title: 'Delete presentation?', message: `Delete “${selected.title}” and its edits.`,
        confirmLabel: 'Delete presentation', icon: Trash2 })) await apply(next);
      return;
    }
    setTitle(next === 'create' ? '' : next === 'duplicate' ? selected.title + ' copy' : selected.title);
    setAction(next);
  }

  return <dialog ref={dialog} className="script-dialog presentation-dialog" aria-labelledby={heading}
    onCancel={event => { event.preventDefault(); if (!locked) close(); }}>
    <h2 id={heading}>{action ? actions[action].label : 'Manage presentations'}</h2>
    {action ? <form onSubmit={event => { event.preventDefault(); void apply(action, title.trim()); }}>
      <label>Presentation name<input ref={input} value={title} onChange={event => setTitle(event.target.value)} disabled={locked} required /></label>
      <div className="dialog-actions">
        <button type="button" className="button" disabled={locked} onClick={() => setAction(null)}>Back</button>
        <button type="submit" className="button primary" disabled={locked || !title.trim()}>{actions[action].label}</button>
      </div>
    </form> : <>
      <p className="presentation-current">{selected.title}</p>
      <div className="presentation-actions">
        {Object.entries(actions).map(([key, { label, Icon }]) => <button key={key} type="button"
          className={'button' + (key === 'delete' ? ' danger' : '')} disabled={locked || (key === 'delete' && !canDelete)}
          onClick={() => void choose(key)}><Icon size={15} aria-hidden="true" />{label}</button>)}
      </div>
      <div className="dialog-actions"><button type="button" className="button" disabled={locked} onClick={close}>Close</button></div>
    </>}
    {error && <p className="presentation-error" role="alert">{error}</p>}
    {confirmation}
  </dialog>;
}
