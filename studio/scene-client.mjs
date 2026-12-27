// SPDX-License-Identifier: MIT
import { outputSize } from './film-settings.mjs';
import { sceneFit, sceneIdentity } from './scene-clip.mjs';
import { hostCapability, hostFetch } from './host.mjs';
import { sceneText as t } from './scene-text.mjs';

export const filmSize = ({ aspectRatio, outputHeight }) => ({ aspectRatio, outputHeight });

export async function sceneApi(op, body, signal, gpu) {
  const browser = hostCapability('sceneRender')?.browserPreview;
  let renderDraft;
  if (browser && ['preview','prepare','packed'].includes(op)) {
    const size = sceneFit(outputSize(body), op==='prepare' && !gpu ? 320 : 640);
    body = { ...body, ...size };
    if (op === 'prepare') {
      body.identity = sceneIdentity(body.scene);
      if (gpu) renderDraft = frame => gpu.render({ ...filmSize(body), scene:body.scene, frame }, signal).catch(()=>null);
    }
  }
  const file = op === 'models';
  const init = body ? { method: 'POST', headers: { 'Content-Type': file ? 'model/gltf-binary' : 'application/json' },
    body: file ? body : JSON.stringify(body), signal } : { signal };
  if (renderDraft) init.renderDraft = renderDraft;
  const response = await hostFetch('/api/scenes/' + op, init);
  if (!response.ok) throw new Error((await response.json()).error || t.failed);
  if (['prepare','preview','freeze','program','packed'].includes(op)) return response;
  return response.json();
}

export async function renderVideo(scene, cut, freeze, signal, progress, gpu, fullPlayback = false) {
  const response = await sceneApi(freeze ? 'freeze' : 'prepare', { scene, ...filmSize(cut), ...(fullPlayback ? {fullPlayback} : {}) }, signal, gpu);
  const stream = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let pending = '', result;
  while (true) {
    const { value, done } = await stream.read();
    if (done) break;
    const lines = (pending + value).split('\n');
    pending = lines.pop();
    for (const line of lines) {
      const row = JSON.parse(line);
      if (row.error) throw new Error(row.error);
      if (row.video) result = row.video;
      else progress(t.progress(row.completed, row.total));
    }
  }
  if (!result || pending) throw new Error(t.failed);
  return result;
}
