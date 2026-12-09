// SPDX-License-Identifier: MIT
import React, { useId, useRef, useState } from 'react';
import { Check, Monitor, Moon, Sun, Upload } from 'lucide-react';
import { installThemePack, setMode, selectTheme } from './preference.mjs';
import './menu.css';

const modes = [['system', 'System', Monitor], ['light', 'Light', Sun], ['dark', 'Dark', Moon]];
function ThemeMock({ theme }) {
  return <span className="theme-mock" aria-hidden="true" style={{
    '--t-bg':theme.canvas, '--t-panel':theme.panel, '--t-text':theme.text,
    '--t-accent':theme.accent, '--t-accent2':theme.warning ?? (theme.scheme === 'dark' ? '#facc15' : '#975a06'),
  }}>
    <span className="m-side"><b className="m-dot" /><b className="m-item is-active" /><b className="m-item" /><b className="m-item" /></span>
    <span className="m-main"><b className="m-title" /><span className="m-code"><b className="k" /><b className="v" /><b className="s" /></span>
      <span className="m-code"><b className="v short" /><b className="k short" /></span><b className="m-btn" /></span>
  </span>;
}

function navigate(event) {
  const step = { ArrowRight:1, ArrowLeft:-1, ArrowDown:2, ArrowUp:-2 }[event.key];
  if (!step || !event.target.matches('[data-theme-card]')) return;
  event.preventDefault();
  const cards = [...event.currentTarget.querySelectorAll('[data-theme-card]')];
  cards[cards.indexOf(event.target) + step]?.focus();
}
export function ThemeMenu({ preference, theme: active, themes }) {
  const fileInput = useRef(null);
  const modeName = useId();
  const [error, setError] = useState('');
  async function importFile(event) {
    const [file] = event.target.files;
    event.target.value = '';
    if (!file) return;
    try { await installThemePack(file); setError(''); }
    catch (failure) { setError(failure.message); }
  }
  const schemes = active.scheme === 'dark' ? ['dark','light'] : ['light','dark'];
  return <div className="theme-menu" onKeyDown={navigate}>
    <div className="theme-menu-modes" role="radiogroup" aria-label="Appearance mode">
      {modes.map(([id,label,Icon]) => <label key={id}>
        <input type="radio" name={modeName} checked={preference.mode === id} onChange={() => setMode(id)} />
        <Icon size={13} aria-hidden="true" />{label}</label>)}
    </div>
    {schemes.map(scheme => <section key={scheme} aria-label={scheme + ' themes'}>
      <h3 className="theme-menu-heading">{scheme} themes</h3>
      <div className="theme-menu-grid">{themes.filter(t => t.scheme === scheme).map(theme => {
        const selected = preference[scheme] === theme.id;
        return <button type="button" key={theme.id} data-theme-card aria-pressed={selected}
          className={'theme-menu-card' + (active.id === theme.id ? ' is-active' : selected ? ' is-selected' : '')}
          onClick={() => selectTheme(theme)}>
          <ThemeMock theme={theme} /><span className="theme-menu-name"><span>{theme.label}</span>{theme.packName && <small className="theme-menu-tag">Custom</small>}{selected && <Check size={13} />}</span>
        </button>;
      })}</div>
    </section>)}
    <button className="theme-menu-import" type="button" onClick={() => fileInput.current.click()}>
      <Upload size={14} aria-hidden="true" />Import Cobalt theme pack
    </button>
    <input ref={fileInput} type="file" accept=".json,application/json" hidden onChange={importFile} />
    {error && <p role="alert">{error}</p>}
  </div>;
}
