// SPDX-License-Identifier: MIT
import React, { useEffect, useRef } from 'react';
import { filmProjection, HEIGHT, shotAt, WIDTH } from './composition.mjs';
import { effectNames, rectPoints } from './effects.mjs';

const clamp = (x, low, high) => Math.min(high, Math.max(low, x));
const corners = ['nw', 'ne', 'se', 'sw'];
function reposition(rect, mode, start, point, capture) {
  const dx = point.x - start.x, dy = point.y - start.y;
  if (mode === 'move') return { ...rect, x: clamp(rect.x + dx, 0, 1 - rect.w), y: clamp(rect.y + dy, 0, 1 - rect.h) };
  const minW = 1 / capture.width, minH = 1 / capture.height;
  let left = rect.x, right = left + rect.w, top = rect.y, bottom = top + rect.h;
  if (mode === 'draw') {
    left = clamp(Math.min(start.x, point.x), 0, 1 - minW);
    right = clamp(Math.max(start.x, point.x), left + minW, 1);
    top = clamp(Math.min(start.y, point.y), 0, 1 - minH);
    bottom = clamp(Math.max(start.y, point.y), top + minH, 1);
  } else {
    if (mode.includes('w')) left = clamp(left + dx, 0, right - minW);
    else right = clamp(right + dx, left + minW, 1);
    if (mode.includes('n')) top = clamp(top + dy, 0, bottom - minH);
    else bottom = clamp(bottom + dy, top + minH, 1);
  }
  return { x: left, y: top, w: right - left, h: bottom - top };
}

export function EffectOverlay({ effect, capture, cut, time, change, preview, pause }) {
  const svg = useRef(null), drag = useRef(null);
  const projection = filmProjection(capture, shotAt(capture, cut, time), cut.cameraStyle === 'angled');
  const points = rectPoints(effect.rect, projection.sourceToFilm);
  useEffect(() => () => preview(null), [preview]);
  function sourcePoint(event) {
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(svg.current.getScreenCTM().inverse());
    return projection.filmToSource(point.x, point.y);
  }
  function begin(event) {
    if (!event.isPrimary || event.button !== 0) return;
    const start = sourcePoint(event);
    const mode = event.target.dataset.handle ?? 'draw';
    if (mode === 'draw' && (start.x < 0 || start.x > 1 || start.y < (capture.trimTop ?? 0) / capture.height || start.y > 1)) return;
    pause();
    drag.current = { pointer: event.pointerId, mode, start, rect: effect.rect };
    svg.current.setPointerCapture(event.pointerId);
  }
  function move(event) {
    const g = drag.current;
    if (!g || g.pointer !== event.pointerId) return;
    g.result = reposition(g.rect, g.mode, g.start, sourcePoint(event), capture);
    preview({ ...effect, rect: g.result });
  }
  function finish(event) {
    const g = drag.current;
    if (!g || g.pointer !== event.pointerId) return;
    drag.current = null;
    preview(null);
    if (event.type === 'pointerup' && g.result) change({ ...effect, rect: g.result });
  }
  function keys(event) {
    const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
    if (!delta) return;
    event.preventDefault();
    const step = event.shiftKey ? 10 : 1;
    const rect = reposition(effect.rect, event.target.dataset.handle, { x: 0, y: 0 },
      { x: delta[0] * step / capture.width, y: delta[1] * step / capture.height }, capture);
    change({ ...effect, rect });
  }
  return <svg ref={svg} className="effect-overlay" viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="group"
    aria-label={effectNames[effect.type] + ' region'} onPointerDown={begin} onPointerMove={move}
    onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish} onKeyDown={keys}>
    <title>Drag to draw a region. Drag the outline to move it or a corner to resize it.</title>
    <polygon data-handle="move" tabIndex={0} role="button" aria-label="Move effect region" points={points.map(p => p.x + ',' + p.y).join(' ')} />
    {points.map((p, i) => <circle key={corners[i]} role="button" tabIndex={0} data-handle={corners[i]}
      aria-label={'Resize effect region ' + corners[i]} cx={p.x} cy={p.y} r="8" />)}
  </svg>;
}
