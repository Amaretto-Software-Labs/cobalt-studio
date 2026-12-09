// SPDX-License-Identifier: MIT
import React, { useId, useLayoutEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { HexColorPicker } from 'react-colorful';
import './color-picker.css';

const swatches = [
  ['White', '#ffffff'], ['Slate', '#94a3b8'], ['Charcoal', '#0f172a'], ['Black', '#000000'],
  ['Red', '#f87171'], ['Orange', '#fb923c'], ['Amber', '#fbbf24'], ['Lime', '#a3e635'],
  ['Emerald', '#34d399'], ['Cyan', '#22d3ee'], ['Blue', '#60a5fa'], ['Violet', '#a78bfa'],
];

function parseHex(value) {
  const digits = value.trim().replace(/^#/, '').toLowerCase();
  if (/^[0-9a-f]{6}$/.test(digits)) return '#' + digits;
  if (/^[0-9a-f]{3}$/.test(digits)) return '#' + [...digits].map(digit => digit.repeat(2)).join('');
  return null;
}

export function ColorPicker({ label, value, change }) {
  const id = useId();
  const popover = useRef(null);
  const trigger = useRef(null);
  const gesture = useRef(null);
  const cancelHex = useRef(false);
  const color = parseHex(value) ?? '#000000';
  const [hex, setHex] = useState(null);
  const invalid = hex !== null && !parseHex(hex);
  const [open, setOpen] = useState(false);

  useLayoutEffect(() => {
    if (!open) return;
    function position() {
      const panel = popover.current;
      const bounds = trigger.current.getBoundingClientRect();
      const below = window.innerHeight - bounds.bottom - 8;
      const above = bounds.top - 8;
      const opensBelow = below >= panel.scrollHeight + 8 || below >= above;
      Object.assign(panel.style, {
        left: Math.max(8, Math.min(bounds.left, window.innerWidth - panel.offsetWidth - 8)) + 'px',
        top: opensBelow ? bounds.bottom + 5 + 'px' : 'auto',
        bottom: opensBelow ? 'auto' : window.innerHeight - bounds.top + 5 + 'px',
        maxHeight: Math.max(0, (opensBelow ? below : above) - 5) + 'px',
      });
    }
    function followAnchor(event) {
      if (!popover.current.contains(event.target)) position();
    }
    position();
    window.addEventListener('resize', position);
    window.addEventListener('scroll', followAnchor, true);
    return () => {
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', followAnchor, true);
    };
  }, [open]);

  function commitHex() {
    const next = cancelHex.current ? null : parseHex(hex ?? color);
    cancelHex.current = false;
    if (next && next !== color) change(next);
    setHex(null);
  }

  return <div className="color-field">
    <span id={id + '-label'}>{label}</span>
    <button ref={trigger} type="button" className="color-trigger" aria-labelledby={id + '-label'}
      aria-describedby={id + '-value'} aria-haspopup="dialog" aria-expanded={open} popoverTarget={id}>
      <span className="color-chip" style={{ backgroundColor: color }} aria-hidden="true" />
      <span className="color-code" id={id + '-value'}>{color.toUpperCase()}</span>
      <ChevronDown size={13} aria-hidden="true" />
    </button>
    <div ref={popover} id={id} role="dialog" aria-labelledby={id + '-label'} className="color-popover" popover="auto"
      onKeyDown={event => {
        if (event.code === 'Space' && event.target.matches('[role="slider"]')) event.stopPropagation();
      }}
      onToggle={event => {
        setOpen(event.newState === 'open');
        if (event.newState === 'closed') {
          setHex(null);
          gesture.current = null;
        }
      }}>
      <HexColorPicker color={color} onChange={next => {
        gesture.current ??= Symbol();
        setHex(null);
        change(next, gesture.current);
      }} onChangeEnd={() => { gesture.current = null; }} />
      <label className="color-hex">Hex
        <input type="text" value={hex ?? color.toUpperCase()} aria-invalid={invalid || undefined}
          autoComplete="off" spellCheck={false} onChange={event => setHex(event.target.value)}
          onBlur={commitHex} onKeyDown={event => {
            if ((event.ctrlKey || event.metaKey) && ['z', 'y'].includes(event.key.toLowerCase())) event.stopPropagation();
            if (event.key === 'Enter') {
              event.preventDefault();
              if (!invalid) commitHex();
            }
            if (event.key === 'Escape') {
              event.preventDefault();
              event.stopPropagation();
              cancelHex.current = true;
              event.currentTarget.blur();
              popover.current.hidePopover();
              trigger.current.focus();
            }
          }} />
      </label>
      <div className="color-swatches" role="group" aria-label="Color presets">
        {swatches.map(([name, swatch]) => <button key={swatch} type="button" aria-label={name}
          aria-pressed={color === swatch} title={name} style={{ backgroundColor: swatch }}
          onClick={() => change(swatch)} />)}
      </div>
    </div>
  </div>;
}
