// SPDX-License-Identifier: MIT
import React from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { ELEMENT_ANIMATION_PRESETS, MAX_ELEMENT_ANIMATIONS } from './element-animations.mjs';
import { InspectorSection } from './inspector-section.jsx';
import { Seconds } from './seconds-field.jsx';
import { SelectMenu } from './select-menu.jsx';
import { VIDEO_FPS } from './video-clips.mjs';
import './element-editor.css';

export const animationLabels = { 'fade-in': 'Fade in', 'slide-up': 'Slide up', pulse: 'Pulse' };
const presets = ELEMENT_ANIMATION_PRESETS.map(value => ({ value, label: animationLabels[value] }));

export function ElementInspector({ elements, beat, disabled }) {
  const { targets, animations, selectedId, animationId, select, edit, selectAnimation } = elements;
  const target = targets.find(item => item.id === selectedId);
  const targetAnimations = animations.filter(item => item.target === selectedId);
  const animation = targetAnimations.find(item => item.id === animationId);
  const atLimit = animations.length >= MAX_ELEMENT_ANIMATIONS;
  const { first, count: frames } = elements.frames;

  function change(patch) {
    if (disabled || !animation) return false;
    edit(beat, animation, { ...animation, ...patch });
    return true;
  }

  function add() {
    const playheadFrame = elements.playheadFrame - first;
    const firstFrame = target.firstFrame ?? 0;
    const lastFrame = target.lastFrame ?? frames - 1;
    const requestedFrame = playheadFrame > lastFrame ? firstFrame : Math.max(firstFrame, playheadFrame);
    const startFrame = Math.min(frames - 1, requestedFrame);
    const item = { id: crypto.randomUUID(), target: selectedId, preset: presets[0].value,
      startFrame, durationFrames: Math.min(VIDEO_FPS, frames - startFrame) };
    edit(beat, null, item);
    selectAnimation(beat, item);
  }

  return <InspectorSection title="Elements" className="element-inspector">
    <SelectMenu label="Captured element" value={selectedId} placeholder="Select an element" disabled={disabled}
      options={targets.map(element => ({ value: element.id, label: element.label || element.id }))} onChange={select} />
    {target && <button type="button" className="button element-add" disabled={disabled || atLimit || !frames}
      title={atLimit ? 'This clip has reached its animation limit' : undefined} onClick={add}>
      <Plus size={14} aria-hidden="true" /> Add animation
    </button>}
    {targetAnimations.length > 1 && <SelectMenu label="Element animation" value={animation.id} disabled={disabled}
      options={targetAnimations.map(item => ({ value: item.id,
        label: animationLabels[item.preset] + ' at ' + (item.startFrame / VIDEO_FPS).toFixed(2) + ' s' }))}
      onChange={id => selectAnimation(beat, targetAnimations.find(item => item.id === id))} />}
    {animation && <div className="element-animation-fields" key={animation.id}>
      <div className="clip-field">
        <span>Animation</span>
        <SelectMenu label="Animation preset" value={animation.preset} options={presets} disabled={disabled}
          onChange={preset => change({ preset })} />
      </div>
      {frames > 0 && <>
        <Seconds label="Start in clip (s)" frames={animation.startFrame} min={0} max={frames - 1}
          change={startFrame => change({ startFrame, durationFrames: Math.min(animation.durationFrames, frames - startFrame) })} />
        <Seconds label="Duration (s)" frames={animation.durationFrames} min={1} max={Math.max(1, frames - animation.startFrame)}
          change={durationFrames => change({ durationFrames, startFrame: Math.min(animation.startFrame, frames - durationFrames) })} />
      </>}
      <button type="button" className="button" disabled={disabled}
        onClick={() => edit(beat, animation, null)}>
        <Trash2 size={14} aria-hidden="true" /> Remove animation
      </button>
    </div>}
  </InspectorSection>;
}
