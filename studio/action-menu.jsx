// SPDX-License-Identifier: MIT
import React, { useId, useLayoutEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import './action-menu.css';

export function ActionMenu({ label, menuLabel = label, icon: Icon, iconOnly = false, disabled, items, triggerRef, align = 'start' }) {
  const localTrigger = useRef(null);
  const trigger = triggerRef ?? localTrigger;
  const menu = useRef(null);
  const menuId = useId();
  const initialItem = useRef(0);
  const [open, setOpen] = useState(false);
  function positionMenu() {
    const button = trigger.current.getBoundingClientRect();
    const { width, height } = menu.current.getBoundingClientRect();
    const left = Math.max(8, Math.min((align === 'end' ? button.right - width : button.left), innerWidth - width - 8));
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

  return <>
    <button ref={trigger} type="button" className={iconOnly ? 'icon-button' : 'button action-trigger'} aria-label={label} title={label}
      aria-haspopup="menu" aria-expanded={open} aria-controls={menuId} popoverTarget={menuId} disabled={disabled}
      onKeyDown={event => {
        if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return;
        event.preventDefault();
        initialItem.current = event.key === 'ArrowUp' ? -1 : 0;
        menu.current.showPopover();
      }}>
      {Icon && <Icon size={15} aria-hidden="true" />}
      {!iconOnly && <><span>{label}</span><ChevronDown size={12} aria-hidden="true" /></>}
    </button>
    <div ref={menu} id={menuId} popover="auto" role="menu" aria-label={menuLabel} className="action-menu"
      onKeyDown={navigate} onToggle={event => {
        const showing = event.newState === 'open';
        setOpen(showing);
        if (showing) {
          positionMenu();
          [...event.currentTarget.querySelectorAll('[role="menuitem"]')].at(initialItem.current)?.focus();
          initialItem.current = 0;
        }
      }}>
      {items.map(({ label: name, icon: ItemIcon, disabled: unavailable, onSelect, danger, separatorBefore }) => <React.Fragment key={name}>
        {separatorBefore && <hr role="separator" />}
        <button type="button" role="menuitem" tabIndex={-1} aria-disabled={disabled || unavailable || undefined}
          className={danger ? 'danger' : undefined} onClick={() => {
            if (disabled || unavailable) return;
            dismissMenu();
            onSelect();
          }}><ItemIcon size={15} aria-hidden="true" />{name}</button>
      </React.Fragment>)}
    </div>
  </>;
}
