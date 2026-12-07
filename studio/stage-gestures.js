// SPDX-License-Identifier: MIT
import { useEffect, useRef } from 'react';
import { defaultView, moveCamera, moveView, zoomBy } from './stage-navigation.mjs';
import { planeLength, planeWidth } from './stage-renderer.mjs';
import { ringDrag } from './camera-gizmo.jsx';

const clamp = (n, low, high) => Math.min(high, Math.max(low, n));
function touchPair(points) {
  const [a, b] = points.values();
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) };
}

export function useStageGestures({ surface, overlay, view, setView, dragMode, shot, updateShot, busy, pause, scope }) {
  const gesture = useRef(null);
  const contacts = useRef(new Map());
  useEffect(() => {
    const element = surface.current;
    function wheel(event) {
      event.preventDefault();
      const pixels = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? element.clientHeight : 1);
      setView(v => ({ ...v, zoom: zoomBy(v.zoom, Math.exp(-pixels * 0.002), false) }));
    }
    element.addEventListener('wheel', wheel, { passive: false });
    return () => element.removeEventListener('wheel', wheel);
  }, [surface, setView]);

  function point(event) {
    return new DOMPoint(event.clientX, event.clientY).matrixTransform(overlay.current.getScreenCTM().inverse());
  }
  function begin(event, handle) {
    if (event.button > 2 || (handle && (!shot || busy))) return;
    if (handle && event.button !== 0) return; // Modified mouse buttons navigate through the gizmo.
    event.stopPropagation();
    event.preventDefault();
    surface.current.focus({ preventScroll: true });
    surface.current.setPointerCapture(event.pointerId);
    const start = point(event);
    if (event.pointerType === 'touch') contacts.current.set(event.pointerId, start);
    if (contacts.current.size === 2) {
      gesture.current = { kind: 'pinch', origin: view, start: touchPair(contacts.current) };
      return;
    }
    if (handle) pause();
    const pan = event.shiftKey || event.button === 1 || event.button === 2;
    gesture.current = { pointer: event.pointerId, start, origin: handle ? shot : view, scope, handle, planeStart: handle?.intersect?.(start),
      kind: handle ? 'camera' : pan ? 'pan' : dragMode, group: handle && Symbol(), ring: handle?.points && ringDrag(handle, start) };
  }
  function move(event) {
    const drag = gesture.current;
    if (!drag) return;
    const here = point(event);
    if (contacts.current.has(event.pointerId)) contacts.current.set(event.pointerId, here);
    if (drag.kind === 'pinch' && contacts.current.size === 2) {
      const pair = touchPair(contacts.current);
      const moved = moveView(drag.origin, 'pan', (pair.x - drag.start.x) / 1000, (pair.y - drag.start.y) / 562);
      setView({ ...moved, zoom: zoomBy(drag.origin.zoom, pair.distance / drag.start.distance, false) });
      return;
    }
    if (drag.pointer !== event.pointerId) return;
    const dx = here.x - drag.start.x, dy = here.y - drag.start.y;
    if (!drag.handle) { setView(moveView(drag.origin, drag.kind, dx / 1000, dy / 562)); return; }
    if (busy || shot?.beatId !== drag.origin.beatId || drag.scope !== scope) return;
    const { handle, origin, ring } = drag;
    if (handle.field === 'panXY') {
      const start = drag.planeStart, end = handle.intersect(here);
      if (start && end) updateShot({
        panX: clamp((origin.panX ?? 0) + (end[0] - start[0]) / planeWidth, -1, 1),
        panY: clamp((origin.panY ?? 0) - (end[1] - start[1]) / planeLength, -1, 1),
      }, drag.group);
      return;
    }
    if (handle.field === 'aim') { updateShot(moveCamera(origin, 'orbit', dx / 750, dy / 450), drag.group); return; }
    const [x, y] = (ring ?? handle).direction;
    const projectedDelta = x * dx + y * dy;
    let next;
    if (ring) next = clamp(origin[handle.field] + projectedDelta * ring.degreesPerPixel, -55, 55);
    else if (handle.field === 'zoom') next = zoomBy(origin.zoom, Math.exp(-projectedDelta / 100), true);
    else next = clamp((origin[handle.field] ?? 0) + projectedDelta / (handle.pixelsPerUnit * handle.unit), -1, 1);
    updateShot({ [handle.field]: next }, drag.group);
  }
  function end(event) {
    contacts.current.delete(event.pointerId);
    if (gesture.current?.pointer === event.pointerId || gesture.current?.kind === 'pinch') gesture.current = null;
  }
  function keyboard(event) {
    const arrows = { ArrowLeft: [-0.05, 0], ArrowRight: [0.05, 0], ArrowUp: [0, -0.05], ArrowDown: [0, 0.05] };
    if (arrows[event.key]) setView(v => moveView(v, event.shiftKey ? 'pan' : dragMode, ...arrows[event.key]));
    else if (['=', '+', '-'].includes(event.key)) setView(v => ({ ...v, zoom: zoomBy(v.zoom, event.key === '-' ? 1/1.15 : 1.15, false) }));
    else if (event.key === 'Home') setView(defaultView);
    else return;
    event.preventDefault();
  }
  return { grab: begin, events: { onPointerDown: event => begin(event), onPointerMove: move, onLostPointerCapture: end,
    onKeyDown: keyboard, onContextMenu: event => event.preventDefault(),
    onDoubleClick: event => { if (!event.target.closest('[data-handle]')) setView(defaultView); } } };
}
