// SPDX-License-Identifier: MIT
import React from 'react';
import { Layers3, MoveUp, PanelsTopLeft, Plus, Trash2 } from 'lucide-react';
import { FLAT_ELEMENT_PRESETS, elementAnimationTargets, isDepthAnimation, MAX_DEPTH_TARGETS, MAX_ELEMENT_ANIMATIONS } from './element-animations.mjs';
import { DepthAnimationFields } from './element-depth-fields.jsx';
import { InspectorSection } from './inspector-section.jsx';
import { Seconds } from './seconds-field.jsx';
import { SelectMenu } from './select-menu.jsx';
import { VIDEO_FPS } from './video-clips.mjs';
import './element-editor.css';

export const animationLabels = { 'fade-in': 'Fade in', 'slide-up': 'Slide up', pulse: 'Pulse', lift: 'Lift', explode: 'Explode' };
const presets = FLAT_ELEMENT_PRESETS.map(value => ({ value, label: animationLabels[value] }));

export function ElementInspector({ elements, beat, disabled }) {
  const { targets, animations, selectedId, selection, animation, select, edit, selectAnimation } = elements;
  const target = targets.find(item => item.id === selectedId);
  const targetAnimations = animations.filter(item => elementAnimationTargets(item).includes(selectedId));
  const addTargets = targets.filter(item => !selection.includes(item.id));
  const atLimit = animations.length >= MAX_ELEMENT_ANIMATIONS;
  const { first, count: frames } = elements.frames;

  function change(patch) {
    if (disabled || !animation) return false;
    edit(beat, animation, { ...animation, ...patch });
    return true;
  }

  function changeTiming(startFrame, durationFrames) {
    const timing = { startFrame, durationFrames };
    if (isDepthAnimation(animation)) {
      timing.liftFrames = Math.min(durationFrames, animation.liftFrames);
      timing.returnFrames = Math.min(durationFrames - timing.liftFrames, animation.returnFrames);
    }
    return change(timing);
  }

  function add(preset) {
    const playheadFrame = elements.playheadFrame - first;
    const selected = isDepthAnimation({ preset }) ? targets.filter(item => selection.includes(item.id)) : [target];
    const firstFrame = Math.max(...selected.map(item => item.firstFrame ?? 0));
    const lastFrame = Math.min(...selected.map(item => item.lastFrame ?? frames - 1));
    const requestedFrame = playheadFrame > lastFrame ? firstFrame : Math.max(firstFrame, playheadFrame);
    const startFrame = Math.min(frames - 1, requestedFrame);
    const durationFrames = Math.min(VIDEO_FPS, frames - startFrame);
    const item = { id: crypto.randomUUID(), preset, startFrame, durationFrames };
    if (isDepthAnimation(item)) {
      const transitionFrames = Math.min(6, Math.floor(durationFrames / 3));
      Object.assign(item, { targets: selection, liftFrames: transitionFrames, returnFrames: transitionFrames, depth: .5 });
    } else item.target = selectedId;
    edit(beat, null, item);
    selectAnimation(beat, item);
  }

  return <InspectorSection title="Elements" className="element-inspector">
    <SelectMenu label="Captured element" value={selectedId} placeholder="Select an element" disabled={disabled}
      options={targets.map(element => ({ value: element.id, label: element.label || element.id }))} onChange={select} />
    {target && <>
      {selection.length < MAX_DEPTH_TARGETS && addTargets.length > 0 && <SelectMenu
        label="Add to element selection" placeholder="Add to selection" disabled={disabled}
        options={addTargets.map(item => ({ value: item.id, label: item.label }))} onChange={id => select(id, true)} />}
      {selection.length > 1 && <div className="element-selection" role="group" aria-label="Selected elements">
        {selection.map(id => {
          const label = targets.find(item => item.id === id)?.label ?? id;
          return <button key={id} type="button" className="button" disabled={disabled}
            aria-label={'Deselect ' + label} onClick={() => select(id, true)}>{label}</button>;
        })}
      </div>}
      <div className="element-actions">
        <button type="button" className="button" disabled={disabled || !elements.projectTarget}
          onClick={() => elements.projectTarget(target)}><PanelsTopLeft size={14} />Project on surface</button>
        <button type="button" className="button" disabled={disabled || atLimit || !frames} onClick={() => add(presets[0].value)}>
          <Plus size={14} aria-hidden="true" /> Add animation
        </button>
        <button type="button" className="button" disabled={disabled || atLimit || !frames} onClick={() => add('lift')}>
          <MoveUp size={14} aria-hidden="true" /> Lift
        </button>
        <button type="button" className="button" disabled={disabled || atLimit || !frames || selection.length < 2}
          title="Select two or more elements to explode them into layers" onClick={() => add('explode')}>
          <Layers3 size={14} aria-hidden="true" /> Explode
        </button>
      </div>
    </>}
    {targetAnimations.length > (animation ? 1 : 0) && <SelectMenu label="Element animation" value={animation?.id} disabled={disabled}
      options={targetAnimations.map(item => ({ value: item.id,
        label: animationLabels[item.preset] + ' at ' + (item.startFrame / VIDEO_FPS).toFixed(2) + ' s' }))}
      onChange={id => selectAnimation(beat, targetAnimations.find(item => item.id === id))} />}
    {animation && <div className="element-animation-fields" key={animation.id}>
      {isDepthAnimation(animation) ? <DepthAnimationFields animation={animation} targets={targets} change={change}
        clipFrames={frames} disabled={disabled} /> : <div className="clip-field">
        <span>Animation</span>
        <SelectMenu label="Animation preset" value={animation.preset} options={presets} disabled={disabled}
          onChange={preset => change({ preset })} />
      </div>}
      {frames > 0 && <>
        <Seconds label="Start in clip (s)" frames={animation.startFrame} min={0} max={frames - 1}
          change={startFrame => changeTiming(startFrame, Math.min(animation.durationFrames, frames - startFrame))} />
        <Seconds label="Duration (s)" frames={animation.durationFrames} min={1} max={Math.max(1, frames - animation.startFrame)}
          change={durationFrames => changeTiming(Math.min(animation.startFrame, frames - durationFrames), durationFrames)} />
      </>}
      <button type="button" className="button" disabled={disabled}
        onClick={() => edit(beat, animation, null)}>
        <Trash2 size={14} aria-hidden="true" /> Remove animation
      </button>
    </div>}
  </InspectorSection>;
}
