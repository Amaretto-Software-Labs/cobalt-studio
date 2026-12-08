// SPDX-License-Identifier: MIT
import React from 'react';
import { Download, Film, SlidersHorizontal, Upload } from 'lucide-react';
import { PanelTabs } from './panel-tabs.jsx';
import { PublishPickers } from './publish-pickers.jsx';
import { PUBLISH_FORMATS } from './presentations.mjs';
import { SelectMenu } from './select-menu.jsx';
import './publish-panel.css';

const formats = PUBLISH_FORMATS.map(value => ({ value, label: value === 'webm' ? 'WebM' : 'MP4' }));

export function EditorPanel({ selected, select, inspector, publish, publishTab }) {
  return <PanelTabs className="editor-panel" label="Presentation workspace" selected={selected} select={select} tabs={[
    { name: 'Inspector', icon: SlidersHorizontal, panel: inspector },
    { name: 'Publish', icon: Upload, ref: publishTab, panel: publish },
  ]} />;
}

export function PublishPanel({ cut, change, capture, disabled, exporting, canExport, exportCut, download }) {
  const format = cut.format ?? 'mp4';
  const formatLabel = formats.find(option => option.value === format).label;
  const file = download?.split('/').at(-1);
  return <div className="publish-panel" aria-label="Publish settings">
    <div className="publish-heading"><h2>{cut.title}</h2><p>Export a local video file.</p></div>
    <div className="publish-settings">
      <PublishPickers cut={cut} change={change} disabled={disabled} />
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
