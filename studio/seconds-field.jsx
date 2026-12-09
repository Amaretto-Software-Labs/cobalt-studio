// SPDX-License-Identifier: MIT
import React, { useEffect, useState } from 'react';
import { VIDEO_FPS } from './video-clips.mjs';

export function Seconds({ label, frames, change, min, max }) {
  const seconds = Number((frames / VIDEO_FPS).toFixed(3));
  const [text, setText] = useState(String(seconds));
  useEffect(() => setText(String(seconds)), [seconds]);
  function commit() {
    const value = Number(text);
    if (text.trim() && Number.isFinite(value)) {
      const next = Math.max(min, Math.min(max, Math.round(value * VIDEO_FPS)));
      const accepted = next === frames || change(next);
      setText(accepted ? String(Number((next / VIDEO_FPS).toFixed(3))) : String(seconds));
    } else setText(String(seconds));
  }
  return <label className="clip-field">{label}<input type="number" step="any" value={text}
    onChange={e => setText(e.target.value)} onBlur={commit} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} /></label>;
}

