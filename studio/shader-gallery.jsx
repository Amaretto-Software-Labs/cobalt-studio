// SPDX-License-Identifier: MIT
import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, X } from 'lucide-react';
import { previewColumns, radiantLibrary } from './radiant-library.mjs';
import { LiveOptionPreview } from './option-preview.jsx';

const native = [{ id:'plain', name:'Plain' }, { id:'gradient', name:'Gradient sweep' }, { id:'glow', name:'Soft glow' }];
const none = { id:'none', name:'No shader' };
const library = radiantLibrary.map((entry, index) => ({ ...entry, index }));
const previewRows = Math.ceil(library.length / previewColumns);
const thumbnails = new URL('./radiant-previews.webp', import.meta.url).href;

function Swatch({ item }) {
  const style = item.index === undefined ? undefined : {
    backgroundImage: 'url(' + thumbnails + ')', backgroundSize: previewColumns * 100 + '% ' + previewRows * 100 + '%',
    backgroundPosition: (item.index % previewColumns) * 100 / (previewColumns - 1) + '% ' + Math.floor(item.index / previewColumns) * 100 / Math.max(1, previewRows - 1) + '%',
  };
  return <span aria-hidden="true" className={'shader-swatch ' + (style ? '' : 'swatch-' + item.id)} style={style}>
    {native.includes(item) ? 'Aa' : ''}
  </span>;
}

function GalleryDialog({ label, background = false, selected, choose, dismiss }) {
  const items = background ? [none, ...library] : [...native, ...library];
  const dialog = useRef(null);
  const [query, setQuery] = useState('');
  const [hovered, setHovered] = useState(null);
  const [focused, setFocused] = useState(null);
  const active = hovered ?? focused;
  useEffect(() => { dialog.current.showModal(); }, []);
  const matches = items.filter(item => (item.name + ' ' + (item.slug ?? '').replaceAll('-', ' ') + ' ' + (item.technique ?? '')).toLowerCase().includes(query.trim().toLowerCase()));
  return <dialog className="shader-dialog" ref={dialog} aria-label={label + ' gallery'} onClose={dismiss}>
    <header><h2>{label}</h2><button type="button" className="icon-button" aria-label="Close shader gallery" onClick={() => dialog.current.close()}><X size={17} /></button></header>
    <input type="search" autoFocus aria-label="Search shaders" placeholder="Search shaders…" value={query} onChange={event => setQuery(event.target.value)} />
    <div className="shader-grid">
      {matches.map(item => <button key={item.id} type="button" className="shader-tile" aria-pressed={selected === item.id}
        onPointerEnter={event => { if (event.pointerType !== 'touch') setHovered(item.id); }}
        onPointerLeave={() => setHovered(null)} onFocus={() => setFocused(item.id)} onBlur={() => setFocused(null)}
        onClick={() => { choose(item.id); dialog.current.close(); }}>
        <LiveOptionPreview active={active === item.id && item !== none} background={background} preset={item.id}><Swatch item={item} /></LiveOptionPreview><span>{item.name}{item.id === selected && <Check size={14} />}</span>
      </button>)}
      {!matches.length && <p>No matching shaders.</p>}
    </div>
    <footer className="shader-credits">
      <a href="https://github.com/pbakaus/radiant" target="_blank" rel="noopener noreferrer">Radiant</a> presets by Paul Bakaus (MIT).{' '}
      <a href="https://studio.cobaltcode.ai/docs/libraries/" target="_blank" rel="noopener noreferrer">Open-source libraries</a>
    </footer>
  </dialog>;
}

export function ShaderGallery({ label, value, change, background = false, initiallyOpen = false }) {
  const [open, setOpen] = useState(initiallyOpen);
  const items = [...(background ? [none] : native), ...library];
  const current = items.find(item => item.id === value) ?? items[0];
  return <div className="shader-picker">
    <span>{label}</span>
    <button className="shader-trigger" type="button" aria-label={label} aria-haspopup="dialog" onClick={() => setOpen(true)}>
      <Swatch item={current} /><strong>{current.name}</strong><ChevronDown size={14} />
    </button>
    {open && <GalleryDialog label={label} background={background} selected={current.id} choose={change} dismiss={() => setOpen(false)} />}
  </div>;
}
