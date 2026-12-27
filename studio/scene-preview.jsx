// SPDX-License-Identifier: MIT
import React, { useEffect, useRef, useState } from 'react';
import { sceneApi, filmSize } from './scene-client.mjs';
import { sceneText as t } from './scene-text.mjs';

function Still({ scene, frame, cut, label, gpu }) {
  const canvas = useRef(null);
  const [backend, show] = useState('');
  const [loading, setLoading] = useState(true), [error, fail] = useState('');
  const key = JSON.stringify({ ...filmSize(cut), scene: { ...scene, variants: undefined }, frame });
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setLoading(true);
    fail('');
    const timer = setTimeout(async () => {
      try {
        let picture;
        if (gpu) picture = await gpu.render(JSON.parse(key),signal).catch(()=>null);
        signal.throwIfAborted();
        const mode = picture ? 'webgpu' : 'provider';
        if (!picture) {
          const response = await sceneApi('preview',JSON.parse(key),signal);
          picture = { width:Number(response.headers.get('X-Width')),height:Number(response.headers.get('X-Height')),
            index:Number(response.headers.get('X-Frame')),pixels:new Uint8ClampedArray(await response.arrayBuffer()) };
        }
        signal.throwIfAborted();
        const {width:w,height:h,pixels:rgba,index} = picture;
        if (index!==frame || rgba.length !== w*h*4) throw new Error(t.failed);
        show(mode);
        canvas.current.dataset.backend=mode;
        canvas.current.width = w;
        canvas.current.height = h;
        canvas.current.getContext('2d').putImageData(new ImageData(rgba, w, h), 0, 0);
        canvas.current.dataset.frame = String(frame);
      } catch (e) { if (!signal.aborted) fail(e.message || t.previewFailed); }
      finally { if (!signal.aborted) setLoading(false); }
    }, 140);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [key,gpu]);
  return <figure aria-busy={loading}>
    <canvas aria-label={label} ref={canvas} />
    <figcaption>{error || (loading ? t.rendering : label + (gpu ? (backend==='webgpu' ? t.gpu : t.fallback) : ''))}</figcaption>
  </figure>;
}

export function ScenePreview({ scene, cut, frame, setFrame, comparison, gpu }) {
  return <div className="scene-picture">
    <div className="scene-views">
      {comparison && <Still gpu={gpu} label={comparison.name} scene={{ ...scene, camera: comparison.camera }} frame={frame} cut={cut} />}
      <Still gpu={gpu} label={comparison ? t.current : t.preview} scene={scene} frame={frame} cut={cut} />
    </div>
    <div className="scene-seek">
      <label>{t.frame}<input type="range" value={frame} min={0} max={scene.sourceFrames - 1}
        onChange={event => setFrame(Number(event.target.value))} /></label>
      <output className="mono">{frame} / {scene.sourceFrames - 1}</output>
    </div>
  </div>;
}
