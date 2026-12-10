// SPDX-License-Identifier: MIT
import React from 'react';
import { Focus, Hand, MousePointer2, Orbit, ZoomIn, ZoomOut } from 'lucide-react';
import { SelectMenu } from './select-menu.jsx';
import { defaultView, stageViews, zoomBy } from './stage-navigation.mjs';

const angles = Object.keys(stageViews).map(name => ({ value: name, label: name }));

export function StageToolbar({ dragMode, setDragMode, view, setView, canPick }) {
  const preset = angles.find(({ value }) => Object.keys(view).every(field => view[field] === stageViews[value][field]));
  return (
    <div className="stage-toolbar" role="group" aria-label="Stage view controls">
      <button type="button" className="icon-button" aria-label="Orbit stage" title="Drag to orbit"
        aria-pressed={dragMode === 'orbit'} onClick={() => setDragMode('orbit')}><Orbit size={15} /></button>
      <button type="button" className="icon-button" aria-label="Pan stage" title="Drag to pan"
        aria-pressed={dragMode === 'pan'} onClick={() => setDragMode('pan')}><Hand size={15} /></button>
      {canPick && <button type="button" className="icon-button" aria-label="Pick element" title="Pick an element · Shift-click to select more"
        aria-pressed={dragMode === 'elements'} onClick={() => setDragMode(dragMode === 'elements' ? 'orbit' : 'elements')}><MousePointer2 size={15} /></button>}
      <button type="button" className="icon-button" aria-label="Zoom out stage" title="Zoom out"
        onClick={() => setView(current => ({ ...current, zoom: zoomBy(current.zoom, 1 / 1.15, false) }))}><ZoomOut size={15} /></button>
      <button type="button" className="icon-button" aria-label="Zoom in stage" title="Zoom in"
        onClick={() => setView(current => ({ ...current, zoom: zoomBy(current.zoom, 1.15, false) }))}><ZoomIn size={15} /></button>
      <button type="button" className="icon-button" aria-label="Reset stage view" title="Reset view (Home)"
        onClick={() => setView(defaultView)}><Focus size={15} /></button>
      <SelectMenu className="stage-angle" label="Stage angle" value={preset?.value} options={angles}
        placeholder="Custom view" onChange={name => setView(stageViews[name])} />
    </div>
  );
}
