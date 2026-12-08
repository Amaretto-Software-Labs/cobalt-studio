// SPDX-License-Identifier: MIT
import React from 'react';
import { RotateCw } from 'lucide-react';
import { ASPECT_FORMATS, OUTPUT_RESOLUTIONS } from './presentations.mjs';
import { outputSize } from './composition.mjs';
import { SelectMenu } from './select-menu.jsx';

const qualities = { 720: 'HD', 1080: 'Full HD', 1440: 'QHD', 2160: '4K' };

function FrameShape({ ratio, scale = 1 }) {
  const [x, y] = ratio.split(':').map(Number);
  const unit = 30 * scale / Math.max(x, y);
  return <span aria-hidden="true" className="frame-shape" style={{ width: x * unit, height: y * unit }} />;
}

export function PublishPickers({ cut, change, disabled }) {
  const aspectRatio = cut.aspectRatio ?? '16:9';
  const format = ASPECT_FORMATS.find(item => item.landscape === aspectRatio || item.portrait === aspectRatio);
  const square = format.landscape === format.portrait;
  const portrait = !square && aspectRatio === format.portrait;
  const rotateLabel = portrait ? 'Switch to landscape' : 'Switch to portrait';
  const ratios = ASPECT_FORMATS.map(item => {
    const value = portrait ? item.portrait : item.landscape;
    return { value, label: value + ' ' + item.label, description: item.label };
  });
  const resolutions = OUTPUT_RESOLUTIONS.map(value => {
    const { width, height } = outputSize({ ...cut, outputHeight: value });
    return { value, label: width + ' × ' + height };
  });
  return <>
    <div><span>Aspect ratio</span><div className="aspect-controls">
      <SelectMenu label="Aspect ratio" className="resolution-picker" value={aspectRatio} options={ratios}
        disabled={disabled} onChange={value => change({ ...cut, aspectRatio: value })}
        renderLabel={({ value, description }) => <span className="resolution-choice">
          <span className="shape-well"><FrameShape ratio={value} scale={0.85} /></span>
          <span><strong>{value}</strong><small>{description}</small></span>
        </span>} />
      <button type="button" className="button" aria-label={rotateLabel} title={square ? 'Square frame' : rotateLabel}
        disabled={disabled || square} onClick={() => change({ ...cut, aspectRatio: portrait ? format.landscape : format.portrait })}>
        <RotateCw size={15} aria-hidden="true" />
      </button>
    </div></div>
    <div><span>Resolution</span><SelectMenu label="Export resolution" className="resolution-picker"
      value={cut.outputHeight ?? 720} options={resolutions} disabled={disabled}
      onChange={outputHeight => change({ ...cut, outputHeight })}
      renderLabel={({ value, label }) => <span className="resolution-choice">
        <span className="shape-well"><FrameShape ratio={aspectRatio} scale={0.55 + OUTPUT_RESOLUTIONS.indexOf(value) * 0.15} /></span>
        <span><strong>{qualities[value]}</strong><small>{label}</small></span>
      </span>} /></div>
  </>;
}
