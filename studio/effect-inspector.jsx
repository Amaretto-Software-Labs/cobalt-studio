// SPDX-License-Identifier: MIT
import React, { useState } from 'react';
import { ColorPicker } from './color-picker.jsx';
import { SelectMenu } from './select-menu.jsx';
import { LiveOptionPreview } from './option-preview.jsx';
import { InspectorSection } from './inspector-section.jsx';
import { Plus, Trash2 } from 'lucide-react';
import { cameraFrame, shotAt } from './composition.mjs';
import { captureRect, effectNames, newEffect } from './effects.mjs';

function Amount({ label, value, change }) {
  return <label className="range-field"><span>{label}</span>
    <input type="range" min="0" max="1" step=".01" value={value} onChange={e => change(Number(e.target.value))} />
    <output className="mono">{Math.round(value * 100)}%</output></label>;
}

export function EffectInspector({ shot, beat, capture, cut, time, effect, disabled, select, change }) {
  const [type, setType] = useState('spotlight');
  function add() {
    const frame = cameraFrame(capture, shotAt(capture, cut, time), cut.cameraStyle === 'angled');
    const bounds = beat.target ?? { x: frame.x + frame.width * .3, y: frame.y + frame.height * .35,
      width: frame.width * .4, height: frame.height * .3 };
    const next = newEffect(type, captureRect(bounds, capture));
    change(null, next);
    select(next);
  }
  const patch = (value, group) => change(effect, { ...effect, ...value }, group);
  return <InspectorSection title={effect ? effectNames[effect.type] : "Timed effects"} className="effect-inspector">
    {!effect && <div className="effect-add"><SelectMenu label="Effect type" disabled={disabled} value={type} onChange={setType}
      renderPreview={(option, active) => <LiveOptionPreview active={active} effect={option.value} />}
      options={Object.entries(effectNames).map(([value, label]) => ({ value, label }))} /><button type="button" className="button" onClick={add} aria-label="Add effect"><Plus size={14} />Add</button></div>}
    {!!shot.effects?.length && <div className="effect-choice">Edit <SelectMenu label="Selected effect" disabled={disabled} value={effect?.id ?? ''}
      onChange={id => select(shot.effects.find(item => item.id === id))}
      renderPreview={(option, active) => option.type && <LiveOptionPreview active={active} effect={option.type} />}
      options={[{ value: '', label: 'None' }, ...shot.effects.map((item, i) => ({
        value: item.id, type: item.type, label: (i + 1) + '. ' + effectNames[item.type],
      }))]} /></div>}
    {effect && <>
      <Amount label={effect.type === 'spotlight' ? 'Outside dimming' : 'Effect strength'} value={effect.strength} change={strength => patch({ strength })} />
      {effect.type === 'spotlight' && <Amount label="Edge softness" value={effect.softness} change={softness => patch({ softness })} />}
      {effect.color && <ColorPicker key={effect.id} label="Color" value={effect.color} change={(color, group) => patch({ color }, group)} />}
      {effect.type === 'callout' && <label className="effect-choice">Label <input maxLength="120" value={effect.text} onChange={e => patch({ text: e.target.value })} /></label>}
      {effect.rect && <p className="timing-note">Drag in Film to draw, move, or resize the region.</p>}
      <div className="effect-actions">{effect.rect && beat.target && <button className="button" type="button"
        onClick={() => patch({ rect: captureRect(beat.target, capture) })}>Use captured target</button>}
        <button type="button" className="quiet-button" aria-label="Remove effect" title="Remove effect" onClick={() => change(effect, null)}><Trash2 size={14} /></button>
      </div>
    </>}
  </InspectorSection>;
}
