// SPDX-License-Identifier: MIT
import { hostMediaUrl } from './host.mjs';
import { hostFetch } from './host.mjs';
import React, { useEffect, useRef, useState } from 'react';
import { ShaderGallery } from './shader-gallery.jsx';
import { InspectorSection } from './inspector-section.jsx';
import { ColorPicker } from './color-picker.jsx';
import { ImagePlus, PaintBucket, RotateCcw } from 'lucide-react';

export function BackgroundPicker({ openGallery, image, color, change, shader, changeShader }) {
  const input = useRef(null);
  const latest = useRef(change);
  latest.current = change;
  const request = useRef(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => () => request.current?.abort(), []);
  async function upload(event) {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    const controller = new AbortController();
    request.current = controller;
    setError('');
    setLoading(true);
    try {
      if (file.size > 16 * 1024 * 1024) throw new Error('Choose an image smaller than 16 MiB.');
      const bitmap = await createImageBitmap(file);
      bitmap.close();
      const response = await hostFetch('/api/backgrounds', { method: 'POST', body: file, signal: controller.signal });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      if (!controller.signal.aborted) latest.current({ backgroundImage: result.id });
    } catch (err) {
      if (!controller.signal.aborted) setError(err.name === 'InvalidStateError' ? 'Choose a readable PNG, JPEG or WebP image.' : err.message);
    } finally { if (!controller.signal.aborted) setLoading(false); }
  }
  return <InspectorSection title="Film background">
    {(image || color) && <button type="button" className="quiet-button" aria-label="Restore default background" title="Restore default background"
        disabled={loading} onClick={() => change({})}><RotateCcw size={14} /></button>}
    {color ? <ColorPicker label="Background color" value={color}
      change={(value, group) => change({ backgroundColor: value }, group)} />
      : <button type="button" className="button target-button" disabled={loading}
          onClick={() => change({ backgroundColor: '#0f172a' })}><PaintBucket size={15} />Solid color</button>}
    <input ref={input} hidden type="file" accept="image/png,image/jpeg,image/webp" aria-label="Film background image" onChange={upload} />
    <button className="button target-button" type="button" disabled={loading} onClick={() => input.current.click()}>
      {image ? <img className="background-thumb" src={hostMediaUrl('/media/backgrounds/' + image)} alt="" /> : <ImagePlus size={15} />}
      {loading ? 'Loading image…' : image ? 'Change image' : 'Choose image'}
    </button>
    <ShaderGallery initiallyOpen={openGallery} label="Background shader" background value={shader?.preset ?? 'none'} change={preset =>
      changeShader(preset === 'none' ? undefined : { intensity: 1, speed: 1, ...shader, preset })} />
    {shader && <div className="text-style-fields">
      <label>Shader intensity<input type="range" min="0" max="1" step=".01" value={shader.intensity}
        onChange={event => changeShader({ ...shader, intensity: Number(event.target.value) })} /></label>
      <label>Shader speed<input type="range" min="0" max="4" step=".05" value={shader.speed}
        onChange={event => changeShader({ ...shader, speed: Number(event.target.value) })} /></label>
    </div>}
    {error && <p role="alert">{error}</p>}
  </InspectorSection>;
}
