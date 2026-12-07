// SPDX-License-Identifier: MIT
import React, { useEffect, useRef, useState } from 'react';

export const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export function useElementSize() {
  const ref = useRef(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setSize(entry.contentRect));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return [ref, size];
}

export function ResizeDivider({ label, controls, horizontal = false, direction = 1, size, min, max, resize }) {
  const drag = useRef(null);
  const coordinate = event => horizontal ? event.clientY : event.clientX;
  const change = value => resize(clamp(Math.round(value), min, max));
  function begin(event) {
    if (event.button !== 0 || !event.isPrimary) return;
    event.preventDefault();
    event.currentTarget.focus({ preventScroll: true });
    drag.current = { pointer: event.pointerId, start: coordinate(event), size, horizontal };
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function move(event) {
    const start = drag.current;
    if (start?.pointer === event.pointerId && start.horizontal === horizontal) {
      change(start.size + direction * (coordinate(event) - start.start));
    }
  }
  function keyDown(event) {
    const lower = horizontal ? 'ArrowUp' : 'ArrowLeft';
    const higher = horizontal ? 'ArrowDown' : 'ArrowRight';
    if (!['Home', 'End', lower, higher].includes(event.key)) return;
    event.preventDefault();
    if (event.key === 'Home') change(min);
    else if (event.key === 'End') change(max);
    else change(size + (event.key === higher ? 16 : -16) * direction);
  }
  return <div role="separator" aria-label={'Resize ' + label} aria-controls={controls}
    aria-orientation={horizontal ? 'horizontal' : 'vertical'} aria-valuemin={min} aria-valuemax={max}
    aria-valuenow={size} aria-valuetext={size + ' pixels'} tabIndex={0} className="panel-divider"
    onKeyDown={keyDown} onPointerDown={begin} onPointerMove={move}
    onLostPointerCapture={() => { drag.current = null; }} />;
}
