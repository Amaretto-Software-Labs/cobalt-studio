// SPDX-License-Identifier: MIT
import React, { useEffect, useRef, useState } from 'react';
import { Box } from 'lucide-react';
import { hostMediaUrl, useHostCapability } from './host.mjs';
import { MediaFilePicker } from './media-file-picker.jsx';
import { sceneForModel, sceneIdentity, validateScene } from './scene-clip.mjs';
import { sceneApi, renderVideo } from './scene-client.mjs';
import { sceneText as t } from './scene-text.mjs';
import { draftDevice } from './scene-gpu.mjs';
import { SceneTrack } from './scene-track.jsx';
import { ScenePreview } from './scene-preview.jsx';
import { CameraControls, SceneControls } from './scene-controls.jsx';
import { fitsLane, trimVideo, validateVideo, VIDEO_FPS } from './video-clips.mjs';
import './scene.css';

export function SceneDialog({ cut, item, time, sourceFrame, insert, close }) {
  const hosted = useHostCapability('sceneRender');
  const enabled = useHostCapability('scenes');
  const prior = item?.video, saved = prior?.scene, base = useRef(cut), latest = useRef(cut);
  latest.current = cut;
  const dialog = useRef(null), request = useRef(null);
  const [fullPlayback, saveFull] = useState(false);
  const [capable,offer] = useState(false), [gpu,useGpu] = useState(null);
  useEffect(() => () => gpu?.close(), [gpu]);
  const [online, connect] = useState(false), [model, setModel] = useState(null), [file, setFile] = useState(null);
  const [scene, set] = useState(null), [trim, setTrim] = useState(null), [comparison, compare] = useState(null);
  const [frame, setFrame] = useState(0), [lane, setLane] = useState((cut.videoLanes?.length ?? 0) + 1);
  const [progress, report] = useState(t.loading), [error, fail] = useState('');
  const startFrame = item?.startFrame ?? Math.round(time * VIDEO_FPS);
  const change = patch => set(previous => ({ ...previous, ...patch }));
  const cancel = () => { request.current?.abort(); dialog.current.close(); };
  function reset(next, current) {
    set(next);
    const inFrame = prior && prior.inFrame < next.sourceFrames ? prior.inFrame : 0;
    const outFrame = Math.min(next.sourceFrames, prior?.outFrame ?? next.sourceFrames);
    setTrim({ inFrame, outFrame });
    setFrame(current >= inFrame && current < outFrame ? current : inFrame);
    compare(null);
  }
  function animate(index, frames) {
    const next = sceneForModel(model, index);
    reset({ ...scene, animation: index, sourceFrames: frames ?? next.sourceFrames });
  }
  async function run(status, task) {
    request.current?.abort();
    request.current = new AbortController();
    const { signal } = request.current;
    report(status);
    fail('');
    try { await task(signal); }
    catch (e) { if (!signal.aborted) fail(e.message); }
    finally { if (!signal.aborted) report(''); }
  }
  useEffect(() => {
    dialog.current.showModal();
    run(t.loading, async signal => {
      if (!enabled) return;
      const caps = await sceneApi('capabilities', null, signal);
      signal.throwIfAborted();
      connect(caps.available);
      offer(!!caps.webgpu && !!navigator.gpu && typeof Worker==='function');
      if (saved && caps.available) {
        const info = await sceneApi('inspect', { asset: saved.asset }, signal);
        signal.throwIfAborted();
        setModel(info);
        reset({ ...saved, build: info.build },sourceFrame);
      }
    });
    return () => request.current?.abort();
  }, []);
  const choose = selected => run(t.reading, async signal => {
    const info = await sceneApi('models', selected, signal);
    signal.throwIfAborted();
    setFile(selected);
    setModel(info);
    reset(sceneForModel(info));
  });
  function commit(candidate, video) {
    if (JSON.stringify(latest.current) !== JSON.stringify(base.current)) throw new Error(t.changed);
    validateVideo(video);
    insert(item ?? null, { ...candidate, video });
    dialog.current.close();
  }
  function submit(freeze) {
    run(t.rendering, async signal => {
      validateScene(scene);
      if (!Number.isInteger(trim.inFrame) || !Number.isInteger(trim.outFrame) || trim.inFrame < 0 ||
          trim.outFrame > scene.sourceFrames || trim.outFrame <= trim.inFrame) throw new Error(t.precise);
      const candidate = item ?? { id: crypto.randomUUID(), lane, startFrame };
      if (candidate.lane && !fitsLane(cut.videoLanes?.[candidate.lane - 1] ?? [], { ...candidate, video: trim }))
        throw new Error(t.overlap);
      // Trim and variant-only edits keep the approved video, including any hosted result.
      const retain = !freeze && !fullPlayback && saved && sceneIdentity(saved) === sceneIdentity(scene);
      const media = retain ? { asset: prior.asset, frames: prior.frames, scene }
        : await renderVideo(scene, cut, freeze, signal, report, gpu, fullPlayback);
      signal.throwIfAborted();
      const video = { ...media, name: prior?.name ?? file.name.slice(0,200), fadeIn: prior?.fadeIn ?? 0, fadeOut: prior?.fadeOut ?? 0 };
      commit(candidate, trimVideo(video, trim.inFrame, trim.outFrame));
    });
  }
  return <dialog ref={dialog} className="script-dialog media-import scene-dialog" data-ready={Boolean(scene)}
    onClose={close} onCancel={e => { e.preventDefault(); cancel(); }} aria-labelledby="scene-heading">
    <form onSubmit={e => { e.preventDefault(); if (!progress && scene) submit(false); }}>
      <header className="media-import-heading scene-row"><h2 id="scene-heading">{!enabled ? t.view : item ? saved ? t.edit : t.replace : t.add}</h2>
        {online && <span className="mono">{t.ready} {model?.device}</span>}</header>
      <div className="media-import-body">
        {online && <MediaFilePicker file={file ?? (saved ? { name: prior.name } : null)} kind={t.model} inputLabel={t.file}
          icon={Box} formats={t.format} types={['model/gltf-binary']} extensions={['.glb']} disabled={!!progress} select={choose} fail={fail} />}
        {!progress && !scene && !online && <p>{saved ? t.offline : t.noRenderer}</p>}
        {saved && !scene && !progress && <><video src={hostMediaUrl('/media/videos/' + prior.asset)} muted controls />
          <p>{hosted || !enabled ? t.hostedDraft : t.draftWarning}</p></>}
        {scene && <fieldset className="scene-body" disabled={!!progress}>
          <div className="scene-left">
            <ScenePreview {...{ scene, frame, setFrame, comparison, cut, gpu }} />
            <div className="scene-options">
              {capable && <label className="scene-device"><input type="checkbox" checked={!!gpu}
                onChange={e=>useGpu(e.target.checked?draftDevice(scene.build):null)} /> {t.webgpu}</label>}
              {!hosted && <label className="scene-device"><input type="checkbox" checked={fullPlayback}
                onChange={e=>saveFull(e.target.checked)} /> {t.fullPlayback}</label>}
            </div>
            {fullPlayback && <span className="media-import-note">{t.fullPlaybackNote}</span>}
            <CameraControls {...{ scene, change, compare, comparison }} />
          </div>
          <div className="scene-stack">
            <SceneControls {...{ model, scene, change, animate, trim, setTrim, item, cut, lane, setLane }} />
            <SceneTrack track="camera" {...{scene,change,frame,setFrame}}/>
            {scene.environment==='studio' && <SceneTrack track="model" {...{scene,change,frame,setFrame}}/>}
          </div>
        </fieldset>}
      </div>
      <footer className="media-import-footer">
        {error && <p role="alert" className="media-import-error">{error}</p>}
        {saved && scene && saved.build !== scene.build && <p>{t.rendererChanged}</p>}
        <div className="dialog-actions">
          <span role="status">{progress || (scene ? t.frames(trim.outFrame - trim.inFrame) + (hosted ? ' · ' + t.hosted : '') : '')}</span>
          <button type="button" className="button" onClick={cancel}>{t.cancel}</button>
          {saved && !scene && !progress && <button type="button" className="button"
            onClick={() => run(t.freezeDraft, () => { const { scene, ...video } = prior; commit(item, video); })}>{hosted || !enabled ? t.useSaved : t.freezeDraft}</button>}
          {scene && <>{!hosted &&
            <button type="button" className="button" disabled={!!progress} onClick={() => submit(true)}>{t.freeze}</button>}
            <button type="submit" className="button primary" disabled={!!progress}>{item ? t.apply : t.insert}</button></>}
        </div>
      </footer>
    </form>
  </dialog>;
}
