// SPDX-License-Identifier: MIT
import React, { useId } from 'react';
import { ASPECT_RATIOS, OUTPUT_RESOLUTIONS } from './presentations.mjs';
import { outputSize } from './composition.mjs';
import { SelectMenu } from './select-menu.jsx';

const shapeNames = { '16:9': 'Wide', '9:16': 'Vertical', '1:1': 'Square', '4:5': 'Portrait' };
const qualities = { 720: 'HD', 1080: 'Full HD', 1440: 'QHD', 2160: '4K' };

function FrameShape({ ratio, scale = 1 }) {
  const [x, y] = ratio.split(':').map(Number);
  const unit = 30 * scale / Math.max(x, y);
  return <span aria-hidden="true" className="frame-shape" style={{ width: x * unit, height: y * unit }} />;
}

export function PublishPickers({ cut, change, disabled }) {
  const group = useId();
  const aspectRatio = cut.aspectRatio ?? '16:9';
  const resolutions = OUTPUT_RESOLUTIONS.map(value => {
    const { width, height } = outputSize({ ...cut, outputHeight: value });
    return { value, label: width + ' × ' + height };
  });
  return <>
    <fieldset className="aspect-picker" disabled={disabled}>
      <legend>Aspect ratio</legend>
      <div className="aspect-choices">
        {ASPECT_RATIOS.map(ratio => <label key={ratio} className="aspect-choice">
          <input type="radio" name={group} checked={aspectRatio === ratio} onChange={() => change({ ...cut, aspectRatio: ratio })} />
          <span className="shape-well"><FrameShape ratio={ratio} /></span>
          <strong>{ratio}</strong><span>{shapeNames[ratio]}</span>
        </label>)}
      </div>
    </fieldset>
    <div><span>Resolution</span><SelectMenu label="Export resolution" className="resolution-picker"
      value={cut.outputHeight ?? 720} options={resolutions} disabled={disabled}
      onChange={outputHeight => change({ ...cut, outputHeight })}
      renderLabel={({ value, label }) => <span className="resolution-choice">
        <span className="shape-well"><FrameShape ratio={aspectRatio} scale={0.55 + OUTPUT_RESOLUTIONS.indexOf(value) * 0.15} /></span>
        <span><strong>{qualities[value]}</strong><small>{label}</small></span>
      </span>} /></div>
  </>;
}
