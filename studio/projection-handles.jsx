// SPDX-License-Identifier: MIT
import React, { useRef } from 'react';
import { projectionPose } from './projection-surfaces.mjs';
import { surfaceCorners } from './projection-inspector.jsx';
import { projectionStageOutline, projectionStagePoint } from './stage-renderer.mjs';

const directions = { ArrowLeft: [-.01, 0], ArrowRight: [.01, 0], ArrowUp: [0, -.01], ArrowDown: [0, .01] };
const signedStep = (key, step) => ({ ArrowLeft: -step, ArrowDown: -step, ArrowUp: step, ArrowRight: step })[key];
const clamp = (value, min, max) => Math.round(Math.max(min, Math.min(max, value)) * 1000) / 1000;

function basis(point, x, y) {
  const size = .01;
  const [a, b] = point(x, y);
  const [c, d] = point(x + size, y);
  const [e, f] = point(x, y + size);
  const matrix = [(c - a) / size, (d - b) / size, (e - a) / size, (f - b) / size];
  const [xx, xy, yx, yy] = matrix;
  const det = xx * yy - yx * xy;
  if (Math.abs(det) < 1e-4) return () => [0, 0];
  return (dx, dy) => [(yy * dx - yx * dy) / det, (xx * dy - xy * dx) / det];
}

export function ProjectionHandles({ authored, pose, frame, project, plane, scale, editor }) {
  const drag = useRef(null);
  const selected = editor.selected === pose.id;
  const corners = pose.cornerPin ?? surfaceCorners;
  const point = (u, v, item = pose) => project(projectionStagePoint(item, u, v, plane));
  const points = surfaceCorners.map(([u, v]) => point(u, v));
  const outline = projectionStageOutline.map(([u, v]) => point(u, v).join(',')).join(' ');
  const center = point(.5, .5);
  const local = projectionPose(authored, frame);
  const move = {
    offset: () => basis((x, y) => point(.5, .5, { ...pose, x, y }), pose.x, pose.y),
    patch: (origin, [dx, dy]) => ({ x: clamp(origin.x + dx, -2, 3), y: clamp(origin.y + dy, -2, 3) }),
    step: key => directions[key],
  };
  function pin(corner) {
    return {
      offset: () => {
        const [u, v] = surfaceCorners[corner];
        return basis((x, y) => point(u, v, { ...pose, cornerPin: corners.map((item, index) =>
          index === corner ? [x, y] : item) }), ...corners[corner]);
      },
      patch: (origin, [dx, dy]) => ({ cornerPin: (origin.cornerPin ?? surfaceCorners).map(([x, y], i) => i === corner
        ? [clamp(x + dx, -2, 3), clamp(y + dy, -2, 3)] : [x, y]) }),
      step: key => directions[key],
    };
  }
  function bind(action) {
    return {
      onClick(event) { if (!event.detail) editor.select(authored, false); },
      onPointerDown(event) {
        if (!event.isPrimary || event.button !== 0 || event.shiftKey) return;
        event.stopPropagation();
        event.preventDefault();
        event.currentTarget.focus();
        editor.select(authored, false);
        const inverse = event.currentTarget.ownerSVGElement.getScreenCTM().inverse();
        const start = new DOMPoint(event.clientX, event.clientY).matrixTransform(inverse);
        drag.current = { pointer: event.pointerId, start, inverse, offset: action.offset(start), origin: local, group: Symbol() };
        event.currentTarget.setPointerCapture(event.pointerId);
      },
      onPointerMove(event) {
        const current = drag.current;
        if (current?.pointer !== event.pointerId) return;
        event.stopPropagation();
        const here = new DOMPoint(event.clientX, event.clientY).matrixTransform(current.inverse);
        const delta = current.offset(here.x - current.start.x, here.y - current.start.y);
        editor.edit(authored, action.patch(current.origin, delta), current.group);
      },
      onLostPointerCapture() { drag.current = null; },
      onDoubleClick(event) { event.stopPropagation(); },
      onKeyDown(event) {
        const delta = action.step(event.key);
        if (delta === undefined && !['Enter', ' '].includes(event.key)) return;
        event.stopPropagation();
        event.preventDefault();
        editor.select(authored, false);
        if (delta !== undefined) editor.edit(authored, action.patch(local, delta));
      },
    };
  }
  const axes = ['x', 'y', 'z'].map(axis => {
    const probe = point(.5, .5, { ...pose, [axis]: pose[axis] + .02 });
    const vector = probe.map((value, i) => value - center[i]);
    const length = Math.max(.001, Math.hypot(...vector));
    const [dx, dy] = vector.map(value => value / length);
    const arm = Math.min(42 / scale, 110);
    const end = [center[0] + dx * arm, center[1] + dy * arm];
    return { axis, end, events: bind({
      offset: () => (x, y) => .02 * (x * dx + y * dy) / length,
      patch: (origin, delta) => ({ [axis]: clamp(origin[axis] + delta, -2, axis === 'z' ? 2 : 3) }),
      step: key => signedStep(key, .01),
    }) };
  });
  const rotate = bind({
    offset: start => {
      const startAngle = Math.atan2(start.y - center[1], start.x - center[0]);
      const probe = point(.75, .5, { ...pose, rotationZ: pose.rotationZ + 3 });
      const base = point(.75, .5);
      const sign = Math.sign((base[0] - center[0]) * (probe[1] - center[1]) -
        (base[1] - center[1]) * (probe[0] - center[0])) || 1;
      return (x, y) => {
        const angle = Math.atan2(start.y + y - center[1], start.x + x - center[0]) - startAngle;
        return sign * Math.atan2(Math.sin(angle), Math.cos(angle)) * 180 / Math.PI;
      };
    },
    patch: (origin, delta) => ({ rotationZ: clamp(origin.rotationZ + delta, -360, 360) }),
    step: key => signedStep(key, 1),
  });
  return <g>
    <polygon className="projection-outline" points={outline}
      role="button" tabIndex={0} aria-label={'Select or move ' + pose.name} aria-pressed={selected} {...bind(move)}>
      <title>{pose.name}</title>
    </polygon>
    {selected && points.map(([x, y], index) => <circle key={index} className="projection-corner" cx={x} cy={y}
      r={Math.min(14, 5 / scale)} role="button" tabIndex={0} aria-label={'Adjust projection corner ' + (index + 1)} {...bind(pin(index))} />)}
    {selected && <>
      <circle className="projection-rotate" cx={center[0]} cy={center[1]} r={Math.min(28 / scale, 80)}
        role="button" tabIndex={0} aria-label="Rotate projection around Z" {...rotate} />
      {axes.map(({ axis, end: [x, y], events }) => <g key={axis} className="projection-axis" style={{ '--handle-color': 'var(--axis-' + axis + ')' }}>
        <line x1={center[0]} y1={center[1]} x2={x} y2={y} />
        <circle cx={x} cy={y} r={Math.min(8 / scale, 18)} role="button" tabIndex={0}
          aria-label={'Move projection on ' + axis.toUpperCase()} {...events} />
        <text x={x} y={y} fontSize={Math.min(9 / scale, 20)} textAnchor="middle" dominantBaseline="central">{axis.toUpperCase()}</text>
      </g>)}
    </>}
  </g>;
}
