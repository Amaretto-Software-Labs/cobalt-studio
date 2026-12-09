// SPDX-License-Identifier: MIT
import React from 'react';

function outline({ x, y, width, height }, project, plane) {
  return [[x, y], [x + width, y], [x + width, y + height], [x, y + height]]
    .map(([px, py]) => project(plane.point(px, py)).join(',')).join(' ');
}

export function ElementPicker({ elements, selected, select, project, plane }) {
  // Later polygons receive pointer events over earlier ones. Put small controls above their containers.
  const targets = elements.filter(element => element.width > 0 && element.height > 0).sort((a, b) =>
    b.width * b.height - a.width * a.height);
  return <g className="stage-element-picker" role="group" aria-label="Captured elements">
    {targets.map(element => <polygon key={element.id} points={outline(element, project, plane)}
      role="button" className="stage-element" aria-label={'Select ' + element.label} aria-pressed={selected === element.id} tabIndex={0}
      onPointerDown={event => { if (event.button === 0) event.stopPropagation(); }}
      onClick={() => select(element.id)} onKeyDown={event => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        event.stopPropagation();
        select(element.id);
      }}><title>{element.label}</title></polygon>)}
  </g>;
}
