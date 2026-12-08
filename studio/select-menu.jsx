// SPDX-License-Identifier: MIT
import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';

export function SelectMenu({ label, value, options, onChange, disabled, placeholder = 'Select an option', className = '', renderPreview, renderLabel }) {
  const id = useId();
  const trigger = useRef(null);
  const menu = useRef(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [hovered, setHovered] = useState(null);
  const [keyboard, setKeyboard] = useState(false);
  const selected = options.findIndex(option => option.value === value);
  const highlighted = hovered ?? active;

  useLayoutEffect(() => {
    if (!open || disabled) return;
    const element = menu.current;
    function position() {
      const bounds = trigger.current.getBoundingClientRect();
      const width = Math.min(Math.max(180, bounds.width), window.innerWidth - 16);
      const above = bounds.top - 14;
      const below = window.innerHeight - bounds.bottom - 14;
      const opensBelow = below >= 180 || below >= above;
      Object.assign(element.style, {
        left: Math.max(8, Math.min(bounds.left, window.innerWidth - width - 8)) + 'px',
        width: width + 'px',
        maxHeight: Math.min(280, opensBelow ? below : above) + 'px',
        top: opensBelow ? bounds.bottom + 6 + 'px' : 'auto',
        bottom: opensBelow ? 'auto' : window.innerHeight - bounds.top + 6 + 'px',
      });
    }
    function dismiss(event) {
      if (!element.contains(event.target) && !trigger.current.contains(event.target)) setOpen(false);
    }
    position();
    element.showPopover();
    window.addEventListener('pointerdown', dismiss);
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, true);
    return () => {
      element.hidePopover();
      window.removeEventListener('pointerdown', dismiss);
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', position, true);
    };
  }, [open, disabled]);

  useEffect(() => {
    if (open) document.getElementById(id + '-' + active)?.scrollIntoView({ block: 'nearest' });
  }, [open, active, id]);
  useEffect(() => {
    if (disabled) setOpen(false);
  }, [disabled]);

  function choose(index) {
    const option = options[index];
    if (!option) return;
    setOpen(false);
    trigger.current.focus();
    onChange(option.value);
  }

  function expand(fromKeyboard) {
    setKeyboard(fromKeyboard);
    setHovered(null);
    setActive(Math.max(0, selected));
    setOpen(true);
  }

  function navigate(event) {
    const { key } = event;
    if (key === 'Tab') {
      setOpen(false);
      return;
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End', 'Enter', ' ', 'Escape'].includes(key)) return;
    if (key === 'Escape' && !open) return;
    event.preventDefault();
    event.stopPropagation();
    setHovered(null);
    setKeyboard(true);
    if (!open) {
      expand(true);
      return;
    }
    if (key === 'Escape') setOpen(false);
    if (key === 'Enter' || key === ' ') choose(highlighted);
    if (key === 'Home') setActive(0);
    if (key === 'End') setActive(options.length - 1);
    if (key === 'ArrowDown') setActive((highlighted + 1) % options.length);
    if (key === 'ArrowUp') setActive((highlighted - 1 + options.length) % options.length);
  }

  return <div className={'select-menu ' + className}>
    <button ref={trigger} type="button" className="select-trigger" role="combobox" aria-label={label}
      aria-haspopup="listbox" aria-controls={id} aria-expanded={open && !disabled}
      aria-activedescendant={open && options[highlighted] ? id + '-' + highlighted : undefined}
      disabled={disabled || !options.length} onClick={() => open ? setOpen(false) : expand(false)} onKeyDown={navigate}>
      <span>{options[selected] ? (renderLabel?.(options[selected]) ?? options[selected].label) : placeholder}</span><ChevronDown size={13} aria-hidden="true" />
    </button>
    <div ref={menu} className="select-options" id={id} role="listbox" aria-label={label} popover="manual" onMouseLeave={() => setHovered(null)}>
      {open && options.map((option, index) => <React.Fragment key={option.value}>
        {option.group && option.group !== options[index - 1]?.group && <div className="select-group" aria-hidden="true">{option.group}</div>}
        <div role="option" data-value={option.value} aria-selected={index === selected} aria-label={option.label}
          id={id + '-' + index} className="select-option" data-active={index === highlighted}
          onMouseEnter={() => setHovered(index)} onMouseDown={event => event.preventDefault()} onClick={() => choose(index)}>
          {renderPreview?.(option, index === (hovered ?? (keyboard ? active : null)))}
          <span>{renderLabel?.(option) ?? option.label}</span>{index === selected && <Check size={14} aria-hidden="true" />}
        </div>
      </React.Fragment>)}
    </div>
  </div>;
}
