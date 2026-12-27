// SPDX-License-Identifier: MIT
import React, { useId, useRef, useState } from 'react';
import { Upload } from 'lucide-react';

export function MediaFilePicker({ file, kind, inputLabel, icon: Icon, formats, types, extensions, disabled, select, fail }) {
  const hint = useId();
  const input = useRef(null);
  const [dragging, setDragging] = useState(false);

  function choose(files) {
    if (!files.length) return;
    if (files.length > 1) {
      fail(`Choose one ${kind} file at a time.`);
      return;
    }
    const selected = files[0];
    if (!types.includes(selected.type) && !extensions.some(ext => selected.name.toLowerCase().endsWith(ext))) {
      fail(`Choose a file in one of these formats: ${formats}.`);
      return;
    }
    select(selected);
  }

  return <div className="media-file-picker" data-dragging={dragging}
    onDragOver={event => {
      if (!event.dataTransfer.types.includes('Files')) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = disabled ? 'none' : 'copy';
      setDragging(!disabled);
    }}
    onDragLeave={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) setDragging(false);
    }}
    onDrop={event => {
      event.preventDefault();
      setDragging(false);
      if (!disabled) choose(event.dataTransfer.files);
    }}>
    {file ? <Icon size={20} aria-hidden="true" /> : <Upload size={20} aria-hidden="true" />}
    <div className="media-file-details">
      <strong aria-live="polite">{file?.name ?? `Drop a ${kind} file here`}</strong>
      <span id={hint}>{formats}</span>
    </div>
    <input hidden type="file" ref={input} aria-label={inputLabel ?? (kind === 'video' ? 'Video file' : 'Audio file')}
      accept={[...extensions, ...types].join(',')} disabled={disabled}
      onChange={event => { choose(event.target.files); event.target.value = ''; }} />
    <button type="button" className="button" disabled={disabled} autoFocus
      aria-describedby={hint} onClick={() => input.current.click()}>
      {file ? 'Change file' : 'Choose file'}
    </button>
  </div>;
}
