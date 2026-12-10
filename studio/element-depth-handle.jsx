// SPDX-License-Identifier: MIT
import React, { useRef } from 'react';
import { isDepthAnimation, MAX_DEPTH_TARGETS } from './element-animations.mjs';

export function ElementDepthHandle({ elements, depths, project, plane, scale, pause }) {
  const drag = useRef(null);
  const { animation, beat, targets, edit } = elements;
  if (!isDepthAnimation(animation)) return null;
  const anchor = targets.find(target => target.id === animation.targets.at(-1));
  if (!anchor) return null;

  const z = plane.length / 4;
  const point = plane.point(anchor.x + anchor.width / 2, anchor.y + anchor.height / 2);
  const height = point[2] + z * (depths.get(anchor.id) ?? 0);
  const [x, y] = project([point[0], point[1], height]);
  const [probeX, probeY] = project([point[0], point[1], height + z * .01]);
  const dx = probeX - x;
  const dy = probeY - y;
  const pixels = Math.hypot(dx, dy);
  const directionX = pixels > 0.001 ? dx / pixels : 0;
  const directionY = pixels > 0.001 ? dy / pixels : -1;
  const handleLength = Math.min(42 / scale, 94);
  const endX = x + directionX * handleLength;
  const endY = y + directionY * handleLength;
  const depthMultiplier = animation.preset === 'explode' ? animation.targets.length / MAX_DEPTH_TARGETS : 1;
  const label = animation.preset === 'explode' ? 'Z: layer spacing' : 'Z: lift height';

  function change(before, depth, group) {
    const value = Math.round(Math.max(0, Math.min(1, depth)) * 100) / 100;
    edit(beat, before, { ...before, depth: value }, group);
  }

  return <g className="camera-gizmo element-depth-handle" data-handle="element-depth" role="slider" tabIndex={0}
    aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(animation.depth * 100)}
    onPointerDown={event => {
      if (!event.isPrimary || event.button !== 0) return;
      event.stopPropagation();
      event.preventDefault();
      pause();
      event.currentTarget.focus();
      const svg = event.currentTarget.ownerSVGElement;
      const inverse = svg.getScreenCTM().inverse();
      const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(inverse);
      event.currentTarget.setPointerCapture(event.pointerId);
      drag.current = { animation, pointer: event.pointerId, point, inverse, directionX, directionY,
        pixels: Math.max(50, pixels * 100 * depthMultiplier), group: Symbol() };
    }}
    onPointerMove={event => {
      const current = drag.current;
      if (!current || current.pointer !== event.pointerId || current.animation.id !== animation.id) return;
      event.stopPropagation();
      const here = new DOMPoint(event.clientX, event.clientY).matrixTransform(current.inverse);
      const delta = (here.x - current.point.x) * current.directionX + (here.y - current.point.y) * current.directionY;
      change(current.animation, current.animation.depth + delta / current.pixels, current.group);
    }}
    onLostPointerCapture={() => { drag.current = null; }}
    onKeyDown={event => {
      const offsets = { ArrowUp: .05, ArrowRight: .05, ArrowDown: -.05, ArrowLeft: -.05 };
      if (!(event.key in offsets) && !['Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      event.stopPropagation();
      pause();
      change(animation, event.key === 'Home' ? 0 : event.key === 'End' ? 1 : animation.depth + offsets[event.key]);
    }}>
    <title>{label}</title>
    <line x1={x} y1={y} x2={endX} y2={endY} stroke="transparent" strokeWidth="14" className="hit-stroke" />
    <line x1={x} y1={y} x2={endX} y2={endY} stroke="var(--axis-z)" strokeWidth="3" />
    <circle cx={endX} cy={endY} r={Math.min(5 / scale, 10)} fill="var(--axis-z)" />
    <text x={endX + 13 * directionX / scale} y={endY + 13 * directionY / scale} fontSize={11 / scale}
      textAnchor="middle" dominantBaseline="central" fill="var(--axis-z)">Z</text>
  </g>;
}
