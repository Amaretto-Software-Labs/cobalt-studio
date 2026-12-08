// SPDX-License-Identifier: MIT
import React, { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Moon, Sun } from 'lucide-react';
import { subscribe, snapshot, setMode } from './appearance/preference.mjs';
import { ThemeMenu } from './appearance/theme-menu.jsx';

export function ThemePicker() {
  const appearance = useSyncExternalStore(subscribe, snapshot);
  const dark = appearance.theme.scheme === 'dark';
  const [position, setPosition] = useState(null);
  const group = useRef(null), trigger = useRef(null), panel = useRef(null);
  const panelId = useId();
  function toggleMenu() {
    if (position) { setPosition(null); return; }
    const bounds = group.current.getBoundingClientRect();
    const width = Math.min(392, window.innerWidth - 16);
    const left = Math.max(8, Math.min(bounds.right - width, window.innerWidth - width - 8));
    setPosition({ left, width, top: bounds.bottom + 6, maxHeight: Math.max(0, window.innerHeight - bounds.bottom - 14) });
  }
  useEffect(() => {
    if (!position) return;
    panel.current.querySelector('[data-theme-card].is-active')?.focus();
    function outside(event) {
      if (!group.current.contains(event.target) && !panel.current.contains(event.target)) setPosition(null);
    }
    function close() { setPosition(null); }
    window.addEventListener('pointerdown', outside);
    window.addEventListener('focusin', outside);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('pointerdown', outside);
      window.removeEventListener('focusin', outside);
      window.removeEventListener('resize', close);
    };
  }, [position]);
  return <div ref={group} className="theme-switcher">
    <button className="icon-button" type="button" aria-label={'Switch to ' + (dark ? 'light' : 'dark') + ' mode'}
      title={'Switch to ' + (dark ? 'light' : 'dark') + ' mode'} onClick={() => setMode(dark ? 'light' : 'dark')}>
      {dark ? <Sun size={18} /> : <Moon size={18} />}
    </button>
    <button ref={trigger} className="icon-button theme-switcher-more" type="button" aria-label="Choose a theme" title="Choose a theme"
      aria-haspopup="dialog" aria-expanded={!!position} aria-controls={position ? panelId : undefined} onClick={toggleMenu}>
      <span>Themes</span><ChevronDown size={13} aria-hidden="true" />
    </button>
    {position && createPortal(<div ref={panel} id={panelId} role="dialog" aria-label="Choose a theme" className="theme-menu-panel" style={position}
      onKeyDown={event => {
        if (event.key === 'Escape') { event.stopPropagation(); setPosition(null); trigger.current.focus(); }
      }}><ThemeMenu {...appearance} /></div>, document.body)}
  </div>;
}
