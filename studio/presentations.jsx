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
  const options = Object.values(cuts).map(cut => ({ value: cut.id, label: cut.title }));
  const trigger = useRef(null);
  const menu = useRef(null);
  const menuId = useId();
  const initialItem = useRef(0);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [confirm, confirmation] = useConfirmation();

  function positionMenu() {
    const button = trigger.current.getBoundingClientRect();
    const { width, height } = menu.current.getBoundingClientRect();
    const left = Math.max(8, Math.min(button.right - width, innerWidth - width - 8));
    const top = button.bottom + height + 14 <= innerHeight ? button.bottom + 6 : Math.max(8, button.top - height - 6);
    Object.assign(menu.current.style, { left: `${left}px`, top: `${top}px` });
  }

  useLayoutEffect(() => {
    if (!open) return;
    window.addEventListener('resize', positionMenu);
    window.addEventListener('scroll', positionMenu, true);
    return () => {
      window.removeEventListener('resize', positionMenu);
      window.removeEventListener('scroll', positionMenu, true);
    };
  }, [open]);

  function dismissMenu() {
    menu.current.hidePopover();
    trigger.current.focus();
  }

  function navigate(event) {
    const items = [...menu.current.querySelectorAll('[role="menuitem"]')];
    const current = items.indexOf(document.activeElement);
    const next = { ArrowDown: (current + 1) % items.length, ArrowUp: (current - 1 + items.length) % items.length,
      Home: 0, End: items.length - 1 }[event.key];
    if (event.key === 'Tab') dismissMenu();
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      dismissMenu();
    }
    if (next === undefined) return;
    event.preventDefault();
    items[next].focus();
  }

  async function choose(action) {
    if (disabled || (action === 'delete' && options.length < 2)) return;
    const cut = cuts[selected];
    dismissMenu();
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
    <button ref={trigger} type="button" className="icon-button" aria-label="Manage presentations" title="Manage presentations"
      aria-haspopup="menu" aria-expanded={open} aria-controls={menuId} popoverTarget={menuId} disabled={disabled}
      onKeyDown={event => {
        if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return;
        event.preventDefault();
        initialItem.current = event.key === 'ArrowUp' ? -1 : 0;
        menu.current.showPopover();
      }}><Settings2 size={16} aria-hidden="true" /></button>
    <div ref={menu} id={menuId} popover="auto" role="menu" aria-label="Presentation actions" className="presentation-menu"
      onKeyDown={navigate} onToggle={event => {
        const showing = event.newState === 'open';
        setOpen(showing);
        if (showing) {
          positionMenu();
          [...event.currentTarget.querySelectorAll('[role="menuitem"]')].at(initialItem.current)?.focus();
          initialItem.current = 0;
        }
      }}>
      {Object.entries(actions).map(([action, { label, Icon }]) => <button key={action} type="button" role="menuitem" tabIndex={-1}
        aria-disabled={disabled || (action === 'delete' && options.length < 2) || undefined}
        onClick={() => void choose(action)}><Icon size={15} aria-hidden="true" />{label}</button>)}
    </div>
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
    <h2 id={heading}>{actions[action].label}</h2>
    <form onSubmit={apply}>
      <label>Presentation name<input ref={input} value={title} onChange={event => setTitle(event.target.value)} disabled={locked} required /></label>
      <div className="dialog-actions">
        <button type="button" className="button" disabled={locked} onClick={close}>Cancel</button>
        <button type="submit" className="button primary" disabled={locked || !title.trim()}>{actions[action].label}</button>
      </div>
    </form>
    {error && <p className="presentation-error" role="alert">{error}</p>}
  </dialog>;
}
