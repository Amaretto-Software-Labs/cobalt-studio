// SPDX-License-Identifier: MIT
import React from 'react';

// The recording lies in XY. Image rows increase toward negative world Y.
const axes = [
  { field: 'panX', name: 'X', label: 'X: move across the recording', color: 'var(--axis-x)', axis: [1, 0, 0] },
  { field: 'panY', name: 'Y', label: 'Y: move along the recording', color: 'var(--axis-y)', axis: [0, 1, 0] },
  { field: 'zoom', name: 'Z', label: 'Z: raise or lower the camera', color: 'var(--axis-z)', axis: [0, 0, 1] },
];
const rings = [
  { field: 'tiltX', label: 'Rotate camera pitch', color: 'var(--axis-x)', radius: 25, point: a => [0, -Math.sin(a), Math.cos(a)] },
  { field: 'tiltY', label: 'Rotate camera yaw', color: 'var(--axis-y)', radius: 39, point: a => [Math.sin(a), 0, Math.cos(a)] },
];
const offset = (center, direction, length) => center.map((v, i) => v + direction[i] * length);

export function cameraHandles(project, pointOnPlane, camera, scale, recordingPlane) {
  const units = { panX: recordingPlane.width, panY: -recordingPlane.length, zoom: 1 };
  const center = project(camera);
  const arrows = axes.map(axis => {
    const unitEnd = project(offset(camera, axis.axis, 0.01));
    const dx = (unitEnd[0] - center[0]) * 100, dy = (unitEnd[1] - center[1]) * 100;
    const length = Math.max(0.001, Math.hypot(dx, dy));
    const direction = [dx / length, dy / length];
    return { ...axis, direction, unit: units[axis.field], pixelsPerUnit: length, end: offset(center, direction, Math.min(60 / scale, 108)) };
  });
  const arcs = rings.map(ring => {
    const points = Array.from({ length: 65 }, (_, i) => project(offset(camera, ring.point(i * Math.PI / 32), 0.31)));
    const radius = Math.max(1, ...points.map(([x, y]) => Math.hypot(x - center[0], y - center[1])));
    const factor = Math.min(ring.radius / scale, 68) / radius;
    return { ...ring, points: points.map(([x, y]) => [center[0] + (x - center[0]) * factor, center[1] + (y - center[1]) * factor]) };
  });
  const side = Math.min(60 / scale, 108) / Math.max(arrows[0].pixelsPerUnit, arrows[1].pixelsPerUnit);
  const corners = [[0.15, 0.15], [0.65, 0.15], [0.65, 0.65], [0.15, 0.65]].map(([x, y]) =>
    project([camera[0] + x * side, camera[1] + y * side, camera[2]]));
  const plane = { field: 'panXY', corners, units, intersect: point => pointOnPlane(point, camera[2]) };
  return { center, arrows, arcs, plane, scale };
}

export function CameraGizmo({ handles, grab }) {
  const { center, arrows, arcs, plane, scale } = handles;
  return (
    <g className="camera-gizmo">
      {arcs.map(arc => (
        <g key={arc.field} data-handle={arc.field} onPointerDown={event => grab(event, arc)}>
          <title>{arc.label}</title>
          <polyline points={arc.points.join(' ')} stroke="transparent" strokeWidth="9" className="hit-stroke" />
          <polyline points={arc.points.join(' ')} stroke={arc.color} strokeWidth="2" />
        </g>
      ))}
      {arrows.map(arrow => {
        const [dx, dy] = arrow.direction.map(n => n / scale);
        const [x, y] = arrow.end;
        return (
          <g key={arrow.field} data-handle={arrow.field} onPointerDown={event => grab(event, arrow)}>
            <title>{arrow.label}</title>
            <line x1={center[0]} y1={center[1]} x2={x} y2={y} stroke="transparent" strokeWidth="10" className="hit-stroke" />
            <line x1={center[0]} y1={center[1]} x2={x} y2={y} stroke={arrow.color} strokeWidth="3" />
            <path d={`M ${x} ${y} l ${-9*dx+4*dy} ${-9*dy-4*dx} l ${-8*dy} ${8*dx} Z`} fill={arrow.color} />
            <text x={x + 10 * dx} y={y + 10 * dy} fontSize={11 / scale} fill={arrow.color}
              textAnchor="middle" dominantBaseline="central">{arrow.name}</text>
          </g>
        );
      })}
      <polygon data-handle="panXY" points={plane.corners.join(' ')} onPointerDown={event => grab(event, plane)}>
        <title>XY: move parallel to the recording</title>
      </polygon>
      <circle data-handle="aim" cx={center[0]} cy={center[1]} r={4.5 / scale} stroke="var(--color-canvas)" fill="var(--camera-aim)"
        onPointerDown={event => grab(event, {field:'aim'})}><title>Aim camera</title></circle>
    </g>
  );
}

// Follow the projected tangent of the ring at the grab point, even when viewed edge-on.
export function ringDrag(arc, point) {
  let nearest = 0;
  let distance = Infinity;
  for (let i = 0; i < 64; i++) {
    const d = Math.hypot(arc.points[i][0] - point.x, arc.points[i][1] - point.y);
    if (d < distance) { nearest = i; distance = d; }
  }
  const prev = arc.points[(nearest + 63) % 64], next = arc.points[(nearest + 1) % 64];
  const dx = next[0] - prev[0], dy = next[1] - prev[1];
  const length = Math.max(0.001, Math.hypot(dx, dy));
  return { direction: [dx / length, dy / length], degreesPerPixel: Math.min(3, 11.25 / length) };
}
