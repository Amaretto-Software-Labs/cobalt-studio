// SPDX-License-Identifier: MIT
import React from 'react';
import { ArrowDown, ArrowUp, X } from 'lucide-react';
import { MAX_DEPTH_TARGETS } from './element-animations.mjs';
import { Seconds } from './seconds-field.jsx';
import { SelectMenu } from './select-menu.jsx';
import { VIDEO_FPS } from './video-clips.mjs';

export function DepthAnimationFields({ animation, targets, change, clipFrames, disabled }) {
  const minimum = animation.preset === 'explode' ? 2 : 1;
  const transitionFrames = animation.liftFrames + animation.returnFrames;
  const holdFrames = animation.durationFrames - transitionFrames;
  const minHold = transitionFrames ? 0 : 1;
  const maxHold = clipFrames - animation.startFrame - transitionFrames;
  const depthLabel = animation.preset === 'explode' ? 'Layer spacing' : 'Lift height';
  const options = targets.filter(target => !animation.targets.includes(target.id)).map(target => ({ value: target.id, label: target.label }));
  function move(index, offset) {
    const ordered = [...animation.targets];
    const other = index + offset;
    [ordered[index], ordered[other]] = [ordered[other], ordered[index]];
    change({ targets: ordered });
  }

  return <>
    <label className="range-field">
      <span>{depthLabel}</span>
      <input type="range" min={0} max={1} step={.01} value={animation.depth} onChange={event => change({ depth: Number(event.target.value) })} />
      <output className="mono" aria-hidden="true">{Math.round(animation.depth * 100)}%</output>
    </label>
    <Seconds label="Lift time (s)" frames={animation.liftFrames} min={0} max={animation.durationFrames - animation.returnFrames}
      change={liftFrames => change({ liftFrames })} />
    {maxHold >= minHold ? <Seconds label="Hold time (s)" frames={holdFrames} min={minHold} max={maxHold}
      change={hold => change({ durationFrames: transitionFrames + hold })} /> :
      <div className="clip-field"><span>Hold time (s)</span><output>{Number((holdFrames / VIDEO_FPS).toFixed(3))}</output></div>}
    <Seconds label="Return time (s)" frames={animation.returnFrames} min={0} max={animation.durationFrames - animation.liftFrames}
      change={returnFrames => change({ returnFrames })} />
    <ol className="element-layer-order" aria-label="Layer order">
      {animation.targets.map((id, index) => {
        const name = targets.find(target => target.id === id)?.label ?? id;
        return <li key={id}>
          <span title={name}>{name}</span>
          <button type="button" className="quiet-button" aria-label={'Move ' + name + ' up'} disabled={disabled || index === 0}
            onClick={() => move(index, -1)}><ArrowUp size={13} aria-hidden="true" /></button>
          <button type="button" className="quiet-button" aria-label={'Move ' + name + ' down'} disabled={disabled || index === animation.targets.length - 1}
            onClick={() => move(index, 1)}><ArrowDown size={13} aria-hidden="true" /></button>
          <button type="button" className="quiet-button" aria-label={'Remove ' + name + ' from animation'}
            disabled={disabled || animation.targets.length <= minimum} onClick={() => change({ targets: animation.targets.filter(target => target !== id) })}>
            <X size={13} aria-hidden="true" />
          </button>
        </li>;
      })}
    </ol>
    {animation.targets.length < MAX_DEPTH_TARGETS && options.length > 0 && <SelectMenu label="Add animation layer" placeholder="Add layer"
      options={options} disabled={disabled} onChange={id => change({ targets: [...animation.targets, id] })} />}
  </>;
}
