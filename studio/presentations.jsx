// SPDX-License-Identifier: MIT
import React, { useId, useLayoutEffect, useRef, useState } from 'react';
import { Copy, Pencil, Plus, Settings2, Trash2 } from 'lucide-react';
import { useConfirmation } from './confirmation-dialog.jsx';
import { ActionMenu } from './action-menu.jsx';
import { SelectMenu } from './select-menu.jsx';
import './presentations.css';

const actions = {
  create: { label: 'New', Icon: Plus },
  rename: { label: 'Rename', Icon: Pencil },
  duplicate: { label: 'Duplicate', Icon: Copy },
  delete: { label: 'Delete', Icon: Trash2 },
};

export function Presentations({ cuts, selected, select, manage, disabled, busy, error }) {
  const options = Object.values(cuts).map(cut => ({ value: cut.id, label: cut.title }));
  const trigger = useRef(null);
  const [editing, setEditing] = useState(null);
  const [confirm, confirmation] = useConfirmation();

  async function choose(action) {
    if (disabled || (action === 'delete' && options.length < 2)) return;
    const cut = cuts[selected];
    if (action !== 'delete') {
      setEditing({ action, cut });
    } else if (await confirm({ title: 'Delete presentation?', message: `Delete “${cut.title}” and its edits.`,
      confirmLabel: 'Delete presentation', icon: Trash2 })) {
      await manage(action, cut.id);
      requestAnimationFrame(() => trigger.current?.focus());
    }
  }

  function closeEditor() {
    setEditing(null);
    requestAnimationFrame(() => trigger.current?.focus());
  }

  return <div className="presentation-controls">
    <SelectMenu label="Presentation" value={selected} options={options} onChange={select} disabled={disabled} />
    <ActionMenu label="Manage presentations" menuLabel="Presentation actions" icon={Settings2} iconOnly align="end"
      triggerRef={trigger} disabled={busy} items={Object.entries(actions).map(([action, { label, Icon }]) => ({
        label, icon: Icon, danger: action === 'delete', separatorBefore: action === 'delete', disabled: action === 'delete' && options.length < 2,
        onSelect: () => void choose(action),
      }))} />
    {editing && <PresentationDialog {...editing} busy={busy} error={error} close={closeEditor} manage={manage} />}
    {confirmation}
  </div>;
}

function PresentationDialog({ action, cut, busy, error, close, manage }) {
  const dialog = useRef(null);
  const input = useRef(null);
  const heading = useId();
  const [title, setTitle] = useState(() => action === 'create' ? '' : action === 'duplicate' ? cut.title + ' copy' : cut.title);
  const [submitting, setSubmitting] = useState(false);
  const locked = busy || submitting;
  useLayoutEffect(() => {
    const modal = dialog.current;
    modal.showModal();
    input.current.focus();
    input.current.select();
    return () => modal.close();
  }, []);

  async function apply(event) {
    event.preventDefault();
    if (locked || !title.trim()) return;
    setSubmitting(true);
    try {
      if (await manage(action, action === 'create' ? undefined : cut.id, title.trim())) close();
    } finally {
      setSubmitting(false);
    }
  }

  return <dialog ref={dialog} className="script-dialog presentation-dialog" aria-labelledby={heading}
    onCancel={event => { event.preventDefault(); if (!locked) close(); }}>
    <h2 id={heading}>{actions[action].label} presentation</h2>
    <form onSubmit={apply}>
      <label>Presentation name<input ref={input} value={title} onChange={event => setTitle(event.target.value)} disabled={locked} required /></label>
      <div className="dialog-actions">
        <button type="button" className="button" disabled={locked} onClick={close}>Cancel</button>
        <button type="submit" className="button primary" disabled={locked || !title.trim()}>{actions[action].label} presentation</button>
      </div>
    </form>
    {error && <p className="presentation-error" role="alert">{error}</p>}
  </dialog>;
}
