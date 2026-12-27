// SPDX-License-Identifier: MIT
import { downloadBlob } from './download.mjs';
import React from 'react';
import { Download, Film, SlidersHorizontal, Upload } from 'lucide-react';
import { useHostCapability } from './host.mjs';
import { requestProject } from './project.js';
import { sceneText as t } from './scene-text.mjs';
import { sceneClips, ScenePublish } from './scene-publish.jsx';
import { PanelTabs } from './panel-tabs.jsx';
import { PublishPickers } from './publish-pickers.jsx';
import { PUBLISH_FORMATS } from './presentations.mjs';
import { SelectMenu } from './select-menu.jsx';
import './publish-panel.css';

const formats = PUBLISH_FORMATS.map(value => ({ value, label: value === 'webm' ? 'WebM' : 'MP4' }));

export function EditorPanel({ selected, select, inspector, publish }) {
  return <PanelTabs className="editor-panel" label="Presentation workspace" selected={selected} select={select} tabs={[
    { name: 'Inspector', icon: SlidersHorizontal, panel: inspector },
    { name: 'Publish', icon: Upload, panel: publish },
  ]} />;
}

function HostedDownload({ url, format, label }) {
  const [state, setState] = React.useState('idle');
  async function saveFilm() {
    setState('loading');
    try {
      // A native download can bypass the service worker that authenticates media for this tab.
      const response = await fetch(url);
      const type = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
      if (response.status !== 200 || type !== 'video/' + format) throw new Error();
      const film = await response.blob();
      if (!film.size) throw new Error();
      downloadBlob(film, 'film.' + format);
      setState('idle');
    } catch {
      setState('failed');
    }
  }
  return <>
    <button type="button" className="button outline" disabled={state === 'loading'} onClick={saveFilm}>
      <Download size={15} aria-hidden="true" />{state === 'loading' ? 'Downloading…' : 'Download ' + label}
    </button>
    {state === 'failed' && <span className="operation-error" role="alert">Couldn’t download the {label} file. Try again.</span>}
  </>;
}

function LocalExport({ job }) {
  const [state, setState] = React.useState('ready');
  const stopping = state === 'stopping' || job.stopping;
  async function cancel() {
    setState('stopping');
    try { await requestProject('exports/' + job.id + '/cancel', {}); }
    catch { setState('failed'); }
  }
  return <>
    {job.scene && <div role="status" className="export-scene">
      {t.frameProgress(job.scene.name || t.scene, job.scene.current, job.scene.total)}
    </div>}
    <button type="button" className="button outline" onClick={cancel} disabled={stopping}>
      {stopping ? t.stoppingExport : t.cancelExport}
    </button>
    {state === 'failed' && !job.stopping && <span role="alert" className="operation-error">{t.stopError}</span>}
  </>;
}

export function PublishPanel({ cut, change, capture, dirty, disabled, exporting, localExport, canExport, exportCut, download }) {
  const profile = useHostCapability('sceneRender');
  const hosted = profile && sceneClips(cut).length > 0;
  const [verified, verify] = React.useState(null);
  const format = cut.format ?? 'mp4';
  const formatLabel = formats.find(option => option.value === format).label;
  const file = download?.split('/').at(-1);
  return <div className="publish-panel" aria-label="Publish settings">
    <div className="publish-heading"><h2>{cut.title}</h2><p>{globalThis.studioHost?.embedded ? t.hostedExport : 'Export a local video file.'}</p></div>
    <div className="publish-settings">
      <PublishPickers cut={cut} change={change} disabled={disabled} />
      <div><span>File format</span><SelectMenu label="Export format" value={format} options={formats} disabled={disabled}
        onChange={value => change({ ...cut, format: value })} /></div>
    </div>
    {hosted && <ScenePublish key={cut.id} {...{cut,change,disabled,dirty,profile,verify}} />}
    <div className="publish-actions">
      <button type="button" className="button primary" aria-label={'Export ' + formatLabel} disabled={!canExport || !capture || (hosted && (dirty || verified !== JSON.stringify(cut)))} onClick={exportCut}>
        <Film size={15} aria-hidden="true" />{exporting ? 'Exporting…' : 'Export ' + formatLabel}</button>
      {exporting && localExport && <LocalExport key={localExport.id} job={localExport} />}
      {download && (globalThis.studioHost?.embedded
        ? <HostedDownload key={download} url={download} format={format} label={formatLabel} />
        : <>
          <a className="button outline" href={download} download><Download size={15} aria-hidden="true" />Download {formatLabel}</a>
          <span className="publish-file mono" title={file}>{file}</span>
        </>)}
    </div>
  </div>;
}
