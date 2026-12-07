// SPDX-License-Identifier: MIT
import React, { useEffect, useMemo, useRef } from 'react';
import { HEIGHT, WIDTH } from './composition.mjs';
import { titleBounds } from './text-layers.mjs';

const unit = value => Math.max(0, Math.min(1, value));

export function TitleOverlay({ title, edit, preview, pause }) {
  const svg = useRef(null);
  const drag = useRef(null);
  useEffect(() => () => preview(null), [preview]);

  function point(event) {
    return new DOMPoint(event.clientX, event.clientY).matrixTransform(svg.current.getScreenCTM().inverse());
  }
  function begin(event) {
    if (!event.isPrimary || event.button !== 0) return;
    pause();
    drag.current = { pointer: event.pointerId, start: point(event), title };
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function move(event) {
    const gesture = drag.current;
    if (gesture?.pointer !== event.pointerId) return;
    const current = point(event);
    const original = gesture.title;
    gesture.next = { ...original, x: unit(original.x + (current.x - gesture.start.x) / WIDTH),
      y: unit(original.y + (current.y - gesture.start.y) / HEIGHT) };
    preview(gesture.next);
  }
  function finish(event) {
    const gesture = drag.current;
    if (gesture?.pointer !== event.pointerId) return;
    drag.current = null;
    preview(null);
    if (event.type === 'pointerup' && gesture.next) edit(gesture.title, gesture.next);
  }
  function keys(event) {
    const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
    if (!delta) return;
    event.preventDefault();
    const step = event.shiftKey ? 10 : 1;
    edit(title, { ...title, x: unit(title.x + delta[0] * step / WIDTH), y: unit(title.y + delta[1] * step / HEIGHT) });
  }

  const context = useMemo(() => document.createElement('canvas').getContext('2d'), []);
  if (!context) return null;
  const bounds = titleBounds(context, title, WIDTH, HEIGHT);
  const padding = 8;
  return <svg ref={svg} className="title-overlay" viewBox={`0 0 ${WIDTH} ${HEIGHT}`} aria-label="Title position">
    <rect role="button" aria-label="Move title in Film" tabIndex={0} aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown"
      x={bounds.x - padding} y={bounds.y - padding} width={Math.max(1, bounds.width) + 2 * padding} height={Math.max(1, bounds.height) + 2 * padding}
      onPointerDown={begin} onPointerMove={move} onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish} onKeyDown={keys} />
  </svg>;
}
