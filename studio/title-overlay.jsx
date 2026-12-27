// SPDX-License-Identifier: MIT
import React, { useEffect, useMemo, useRef } from 'react';
import { titlePose, editKey } from './motion.mjs';
import { titleBounds } from './text-layers.mjs';

const unit = value => Math.max(0, Math.min(1, value));

export function TitleOverlay({ title, frame, size: { width, height }, edit, preview, pause }) {
  const svg = useRef(null);
  const drag = useRef(null);
  useEffect(() => () => preview(null), [preview]);

  const pose = titlePose(title, frame);
  function position(x,y) {
    const patch = { x: unit(x), y: unit(y) };
    return title.keys?.length ? editKey(title, frame, patch) : { ...title, ...patch };
  }
  function point(event) {
    return new DOMPoint(event.clientX, event.clientY).matrixTransform(svg.current.getScreenCTM().inverse());
  }
  function begin(event) {
    if (!event.isPrimary || event.button !== 0) return;
    pause();
    drag.current = { pointer: event.pointerId, start: point(event), title: pose };
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function move(event) {
    const gesture = drag.current;
    if (gesture?.pointer !== event.pointerId) return;
    const current = point(event);
    const original = gesture.title;
    gesture.next = position(original.x + (current.x - gesture.start.x) / width, original.y + (current.y - gesture.start.y) / height);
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
    edit(title, position(pose.x + delta[0] * step / width, pose.y + delta[1] * step / height));
  }

  const context = useMemo(() => document.createElement('canvas').getContext('2d'), []);
  if (!context) return null;
  const bounds = titleBounds(context, pose, width, height);
  const padding = 8;
  return <svg ref={svg} className="title-overlay" viewBox={`0 0 ${width} ${height}`} aria-label="Title position">
    <rect role="button" aria-label="Move title in Film" tabIndex={0} aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown"
      x={bounds.x - padding} y={bounds.y - padding} width={Math.max(1, bounds.width) + 2 * padding} height={Math.max(1, bounds.height) + 2 * padding}
      onPointerDown={begin} onPointerMove={move} onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish} onKeyDown={keys} />
  </svg>;
}
