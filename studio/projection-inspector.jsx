// SPDX-License-Identifier: MIT
import { PanelsTopLeft } from 'lucide-react';
import { ProjectionSetups } from './projection-setups.jsx';
import React, { useEffect, useState } from 'react';
import { InspectorSection } from './inspector-section.jsx';
import { ProjectionCamera } from './projection-camera.jsx';
import { SelectMenu } from './select-menu.jsx';
import { Seconds } from './seconds-field.jsx';
import { defaultProjectionLight, MAX_SURFACE_KEYS, surfaceAxisLimits, projectionDefaults, projectionPose } from './projection-surfaces.mjs';

const axisLabels = {
  x: 'Position X', y: 'Position Y', z: 'Depth', width: 'Width', height: 'Height',
  rotationX: 'Rotation X', rotationY: 'Rotation Y', rotationZ: 'Rotation Z',
};
const surfaceAxes = Object.entries(surfaceAxisLimits).map(([key, range]) => [key, axisLabels[key], ...range]);
export const surfaceCorners = [[0, 0], [1, 0], [1, 1], [0, 1]];
const cropFields = [['x', 'Crop left'], ['y', 'Crop top'], ['width', 'Crop width'], ['height', 'Crop height']];

function MenuField({ label, ...props }) {
  return <div className="clip-field"><span>{label}</span><SelectMenu label={label} {...props} /></div>;
}

function NumberField({ label, value, change, min, max }) {
  const display = String(Math.round(value * 1000) / 1000);
  const [text, setText] = useState(display);
  useEffect(() => setText(display), [display]);
  return <label className="clip-field">{label}<input type="number" step="any" min={min} max={max} value={text}
    onChange={event => setText(event.target.value)} onBlur={() => {
      const parsed = Number(text);
      if (!text.trim() || !Number.isFinite(parsed)) return setText(display);
      const next = Math.max(min, Math.min(max, parsed));
      setText(String(next));
      if (next !== value) change(next);
    }} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }} /></label>;
}

export function ProjectionInspector({ surface, cut, capture, targetOptions, sourceVideos, frame, change, changeLight, changeCamera, changePose, importVideo, seek, focusCamera, disabled }) {
  surface = { ...projectionDefaults, ...surface };
  const [name, setName] = useState(surface.name);
  useEffect(() => setName(surface.name), [surface.name]);
  const [showCorners, setShowCorners] = useState(Boolean(surface.cornerPin));
  const relative = frame - surface.startFrame;
  const active = relative >= 0 && relative < surface.durationFrames;
  const keyframe = surface.keyframes?.find(item => item.frame === relative);
  const pose = projectionPose(surface, frame);
  const { source } = surface;
  const sourceChoice = source.type === 'video' && source.clipId ? 'timeline-video' : source.type;
  const parents = cut.projectionSurfaces.filter(item => item.id !== surface.id && ['capture', 'crop'].includes(item.source.type));
  const light = cut.projectionLight ?? defaultProjectionLight;
  const corners = surface.cornerPin ?? surfaceCorners;
  const crop = source.crop ?? (source.type === 'video' ? { x: 0, y: 0, width: 1, height: 1 } : { x: .1, y: .1, width: .8, height: .8 });
  const sourceOptions = [
    ...(capture ? [{ value: 'capture', label: 'Captured page' }, { value: 'crop', label: 'Crop' }] : []),
    ...(targetOptions.length ? [{ value: 'element', label: 'Named element' }] : []),
    { value: 'video', label: 'Imported video' },
    ...(sourceVideos.length ? [{ value: 'timeline-video', label: 'Video from timeline' }] : []),
  ];
  function sourceType(type) {
    if (type === 'video' && sourceChoice !== 'video') return importVideo();
    if (type === 'timeline-video') return change({ source: { type: 'video', clipId: sourceVideos[0].id }, parentSurfaceId: undefined });
    if (type === 'crop') return change({ source: { type, crop }, parentSurfaceId: undefined });
    change(type === 'element'
      ? { source: { type, target: targetOptions[0].id }, replaceOriginal: false }
      : { source: { type }, parentSurfaceId: undefined });
  }
  function toggleKeyframe() {
    const keyframes = (surface.keyframes ?? []).filter(item => item.frame !== relative);
    if (!keyframe) keyframes.push({ frame: relative, ...Object.fromEntries(surfaceAxes.map(([key]) => [key, pose[key]])) });
    change({ keyframes: keyframes.sort((a, b) => a.frame - b.frame) });
  }
  return <aside className="inspector" aria-label="Projection surface inspector">
    <div className="panel-title"><h2><PanelsTopLeft size={15} />Projection surface</h2></div>
    <fieldset className="inspector-fields projection-fields" disabled={disabled}>
      <InspectorSection title="Source">
        <label className="clip-field">Surface name<input value={name} maxLength={120}
          onChange={event => setName(event.target.value)} onBlur={() => {
            const next = name.trim() || surface.name;
            setName(next);
            if (next !== surface.name) change({ name: next });
          }} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }} /></label>
        <MenuField label="Source type" value={sourceChoice} options={sourceOptions} onChange={sourceType} disabled={disabled} />
        {source.type === 'element' && <MenuField label="Named element" value={source.target} placeholder={source.target}
          options={targetOptions.map(item => ({ value: item.id, label: item.name ?? item.label ?? item.id }))}
          onChange={target => change({ source: { ...source, target } })} disabled={disabled} />}
        {sourceChoice === 'timeline-video' && <MenuField label="Timeline video" value={source.clipId}
          options={sourceVideos.map(item => ({ value: item.id, label: item.video.name }))}
          onChange={clipId => change({ source: { ...source, clipId } })} disabled={disabled} />}
        {source.type === 'video' && <label className="projection-check">
          <input type="checkbox" checked={Boolean(source.crop)}
            onChange={event => change({ source: { ...source, crop: event.target.checked ? crop : undefined } })} />Crop video
        </label>}
        {(source.type === 'crop' || source.crop) && <div className="projection-grid">
          {cropFields.map(([key, label]) => {
            const paired = { x: 'width', y: 'height', width: 'x', height: 'y' }[key];
            return <NumberField key={key} label={label} value={crop[key]} min={key.length === 1 ? 0 : .001}
              max={1 - crop[paired]} change={value => change({ source: { ...source, crop: { ...crop, [key]: value } } })} />;
          })}
        </div>}
        {(['capture', 'crop'].includes(source.type) || sourceChoice === 'timeline-video') && <label className="projection-check">
          <input type="checkbox" checked={Boolean(surface.replaceOriginal)} onChange={event => change({ replaceOriginal: event.target.checked })} />
          {sourceChoice === 'timeline-video' ? 'Hide original video' : 'Hide original recording'}
        </label>}
        {source.type === 'video' && source.video?.name && <p className="projection-media-name">{source.video.name}</p>}
        <button type="button" className="button" onClick={importVideo}>{source.type === 'video' ? 'Replace video' : 'Import video'}</button>
      </InspectorSection>
      <InspectorSection title="Placement">
        <MenuField label="Shape" value={surface.surface} options={[
          { value: 'flat', label: 'Flat' }, { value: 'curved', label: 'Curved' }, { value: 'wall-floor', label: 'Wall and floor' },
        ]} onChange={value => change({ surface: value })} disabled={disabled} />
        {surface.surface !== 'flat' && <NumberField label="Curvature" value={surface.curvature} min={-1} max={1} change={curvature => change({ curvature })} />}
        <div className="projection-grid">
          {surfaceAxes.map(([key, label, min, max]) => <NumberField key={key} label={label} value={pose[key]}
            min={min} max={max} change={value => changePose(surface, { [key]: value })} />)}
          {['X', 'Y'].map(axis => <NumberField key={axis} label={'Pivot ' + axis} value={surface['pivot' + axis]}
            min={0} max={1} change={value => change({ ['pivot' + axis]: value })} />)}
        </div>
        <label className="projection-check"><input type="checkbox" checked={surface.desktopFrame} onChange={event => change({ desktopFrame: event.target.checked })} />Desktop frame</label>
        <label className="projection-check"><input type="checkbox" checked={surface.breakout} onChange={event => change({ breakout: event.target.checked, parentSurfaceId: event.target.checked ? surface.parentSurfaceId : undefined })} />Breakout</label>
        {source.type === 'element' && surface.breakout && !!parents.length &&
          <MenuField label="Breakout from" value={surface.parentSurfaceId ?? ''}
            options={[{ value: '', label: 'Independent surface' }, ...parents.map(parent => ({ value: parent.id, label: parent.name }))]}
            onChange={parentSurfaceId => change({ parentSurfaceId: parentSurfaceId || undefined })} disabled={disabled} />}
        <button type="button" className="button" aria-expanded={showCorners} onClick={() => setShowCorners(!showCorners)}>Four-corner adjustment</button>
        {showCorners && <>
          <div className="projection-grid">
            {corners.flatMap((corner, index) => corner.map((value, axis) => <NumberField key={index + '/' + axis}
              label={'Corner ' + (index + 1) + (axis ? ' Y' : ' X')} value={value} min={-2} max={3}
              change={next => change({ cornerPin: corners.map((item, i) => i === index ? item.map((coordinate, j) => j === axis ? next : coordinate) : item) })} />))}
          </div>
          <button type="button" className="button" disabled={!surface.cornerPin} onClick={() => change({ cornerPin: undefined })}>Reset corners</button>
        </>}
      </InspectorSection>
      <ProjectionSetups key={surface.id} surface={surface} change={change} disabled={disabled} />
      <InspectorSection title="Lighting">
        <label className="projection-check"><input type="checkbox" checked={surface.castShadow} onChange={event => change({ castShadow: event.target.checked })} />Cast shadow</label>
        <label className="projection-check"><input type="checkbox" checked={surface.receiveShadow} onChange={event => change({ receiveShadow: event.target.checked })} />Receive shadows</label>
        <div className="projection-grid">
          {Object.entries(light).map(([field, value]) => <NumberField key={field} label={field === 'intensity' ? 'Light intensity' : 'Light ' + field.toUpperCase()}
            min={{ x: -3, y: -3, z: .05, intensity: 0 }[field]} max={{ x: 4, y: 4, z: 5, intensity: 1 }[field]} value={value} change={next => changeLight({ ...light, [field]: next })} />)}
        </div>
      </InspectorSection>
      <InspectorSection title="Timing">
        <div className="projection-grid">
          <Seconds label="Start (s)" frames={surface.startFrame} min={0} max={Number.MAX_SAFE_INTEGER - surface.durationFrames}
            change={startFrame => change({ startFrame })} />
          <Seconds label="Duration (s)" frames={surface.durationFrames} min={1} max={Number.MAX_SAFE_INTEGER - surface.startFrame}
            change={durationFrames => change({ durationFrames, keyframes: surface.keyframes?.filter(item => item.frame < durationFrames) })} />
        </div>
      </InspectorSection>
      <InspectorSection title="Keyframes">
        <button type="button" className="button" onClick={toggleKeyframe} disabled={!active || (!keyframe && (surface.keyframes?.length ?? 0) >= MAX_SURFACE_KEYS)}>{keyframe ? 'Remove keyframe at playhead' : 'Add keyframe at playhead'}</button>
        {!!surface.keyframes?.length && <div className="projection-keyframes">
          {surface.keyframes.map(item => <button type="button" className="button" key={item.frame}
            aria-pressed={keyframe === item} onClick={() => seek(surface.startFrame + item.frame)}>Frame {item.frame}</button>)}
        </div>}
      </InspectorSection>
      <ProjectionCamera surface={surface} pose={pose} frame={frame} cut={cut} change={change}
        changeCamera={changeCamera} seek={seek} focusCamera={focusCamera} />
      <button type="button" className="button projection-remove" onClick={() => change(null)}>Remove surface</button>
    </fieldset>
  </aside>;
}
