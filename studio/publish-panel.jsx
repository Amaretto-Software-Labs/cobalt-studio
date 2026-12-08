// SPDX-License-Identifier: MIT
import React, { useId } from 'react';
import { Download, Film } from 'lucide-react';
import { HEIGHT, outputSize } from './composition.mjs';
import { ASPECT_RATIOS, OUTPUT_RESOLUTIONS, PUBLISH_FORMATS } from './presentations.mjs';
import { SelectMenu } from './select-menu.jsx';
import './publish-panel.css';

const tabs = ['Inspector', 'Publish'];
const formats = PUBLISH_FORMATS.map(value => ({ value, label: value === 'webm' ? 'WebM' : 'MP4' }));

export function EditorPanel({ selected, select, inspector, publish, publishTab }) {
  const id = useId();
  function navigate(event, index) {
    const next = { ArrowRight: 1 - index, ArrowLeft: 1 - index, Home: 0, End: 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    select(tabs[next]);
    event.currentTarget.parentElement.children[next].focus();
  }
  return <div className="editor-panel">
    <div role="tablist" aria-label="Presentation workspace" className="panel-title script-tabs">
      {tabs.map((tab, index) => <button key={tab} type="button" role="tab" id={id + tab} ref={tab === 'Publish' ? publishTab : undefined} aria-controls={id + tab + '-panel'}
        aria-selected={selected === tab} tabIndex={selected === tab ? 0 : -1} onClick={() => select(tab)}
        onKeyDown={event => navigate(event, index)}>{tab}</button>)}
    </div>
    <div role="tabpanel" id={id + 'Inspector-panel'} aria-labelledby={id + 'Inspector'} hidden={selected !== 'Inspector'}>{inspector}</div>
    <div role="tabpanel" id={id + 'Publish-panel'} aria-labelledby={id + 'Publish'} hidden={selected !== 'Publish'}>{publish}</div>
  </div>;
}

export function PublishPanel({ cut, change, capture, disabled, exporting, canExport, exportCut, download }) {
  const aspectRatio = cut.aspectRatio ?? '16:9';
  const format = cut.format ?? 'mp4';
  const resolution = cut.outputHeight ?? HEIGHT;
  const formatLabel = formats.find(option => option.value === format).label;
  const resolutions = OUTPUT_RESOLUTIONS.map(height => {
    const dimensions = outputSize({ ...cut, outputHeight: height });
    return { value: height, label: `${dimensions.width} × ${dimensions.height}` };
  });
  const file = download?.split('/').at(-1);
  return <div className="publish-panel" aria-label="Publish settings">
    <div className="publish-heading"><h2>{cut.title}</h2><p>Export a local video file.</p></div>
    <div className="publish-settings">
      <div><span>Aspect ratio</span><SelectMenu label="Aspect ratio" value={aspectRatio}
        options={ASPECT_RATIOS.map(value => ({ value, label: value }))} disabled={disabled}
        onChange={value => change({ ...cut, aspectRatio: value })} /></div>
      <div><span>Resolution</span><SelectMenu label="Export resolution" value={resolution} options={resolutions} disabled={disabled}
        onChange={value => change({ ...cut, outputHeight: value })} /></div>
      <div><span>File format</span><SelectMenu label="Export format" value={format} options={formats} disabled={disabled}
        onChange={value => change({ ...cut, format: value })} /></div>
    </div>
    <div className="publish-actions">
      <button type="button" className="button primary" aria-label={'Export ' + formatLabel} disabled={!canExport || !capture} onClick={exportCut}>
        <Film size={15} aria-hidden="true" />{exporting ? 'Exporting…' : 'Export ' + formatLabel}</button>
      {download && <>
        <a className="button outline" href={download} download><Download size={15} aria-hidden="true" />Download {formatLabel}</a>
        <span className="publish-file mono" title={file}>{file}</span>
      </>}
    </div>
  </div>;
}
