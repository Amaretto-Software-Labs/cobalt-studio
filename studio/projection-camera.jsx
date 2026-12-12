// SPDX-License-Identifier: MIT
import { MAX_SURFACE_KEYS } from './projection-surfaces.mjs';
import React from 'react';
import { X } from 'lucide-react';
import { InspectorSection } from './inspector-section.jsx';

export function ProjectionCamera({ surface, pose, frame, cut, change, changeCamera, seek, focusCamera }) {
  const camera = cut.projectionCamera ?? { depthOfField: 0, focusKeys: [] };
  const names = new Map(cut.projectionSurfaces.map(item => [item.id, item.name]));
  const keys = camera.focusKeys ?? [];
  const current = keys.find(item => item.frame === frame);
  const ownKey = current?.surfaceId === surface.id;
  const active = frame >= surface.startFrame && frame < surface.startFrame + surface.durationFrames;
  function setFocus() {
    const focusKeys = keys.filter(item => item.frame !== frame);
    if (!ownKey) focusKeys.push({ frame, surfaceId: surface.id });
    changeCamera({ ...camera, focusKeys: focusKeys.sort((a, b) => a.frame - b.frame) });
  }

  return <InspectorSection title="Camera">
    <label className="projection-check"><input type="checkbox" checked={Boolean(surface.followCamera)}
      onChange={event => change({ followCamera: event.target.checked })} />Camera follows surface</label>
    {focusCamera && <button type="button" className="button" onClick={() => focusCamera(pose)}>Frame camera on surface</button>}
    <label className="clip-field">Projection depth of field<input type="range" min="0" max="1" step=".01"
      value={camera.depthOfField ?? 0} onChange={event => changeCamera({ ...camera, depthOfField: Number(event.target.value) })} /></label>
    <button type="button" className="button" onClick={setFocus} disabled={!active || (!current && keys.length >= MAX_SURFACE_KEYS)}>
      {ownKey ? 'Remove focus key at playhead' : current ? 'Set focus to this surface' : 'Add focus key at playhead'}
    </button>
    {!!keys.length && <div className="projection-keyframes">
      {keys.map(item => <div className="projection-focus-key" key={item.frame}>
        <button type="button" className="button" aria-pressed={item.frame === frame}
          onClick={() => seek(item.frame)}>{names.get(item.surfaceId)} · Frame {item.frame}</button>
        <button type="button" className="icon-button" aria-label={'Remove focus key at frame ' + item.frame}
          onClick={() => changeCamera({ ...camera, focusKeys: keys.filter(key => key.frame !== item.frame) })}><X size={14} /></button>
      </div>)}
    </div>}
  </InspectorSection>;
}
