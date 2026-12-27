// SPDX-License-Identifier: MIT
import { requestJson, json } from './author-http.mjs';
import { configuredProvider, sceneInfo, sceneFrames, draftPayload } from './scene-provider.mjs';
import { MAX_MODEL, modelId, storeModel } from '../studio/scene-store.mjs';
import { outputSize } from '../studio/film-settings.mjs';
import { sceneFit, validateScene } from '../studio/scene-clip.mjs';
import { prepareScene } from './scene-media.mjs';

async function upload(req, dir, signal) {
  const parts = [];
  let size = 0;
  for await (const bytes of req) {
    size += bytes.length;
    if (size > MAX_MODEL) throw new Error('Choose a GLB up to 64 MiB.');
    parts.push(bytes);
  }
  const bytes = Buffer.concat(parts);
  if (bytes.toString('ascii', 0, 4) !== 'glTF') throw new Error('Choose a binary glTF (.glb) model.');
  const result = await sceneInfo(dir, modelId(bytes), signal, bytes);
  signal.throwIfAborted();
  return { ...result, asset: await storeModel(dir, bytes) };
}

async function preview(res, dir, scene, size, frame, signal) {
  const settings = { ...sceneFit(size, 640), start: frame, samples: 1, count: 1 };
  let still;
  for await (const packet of sceneFrames(dir, scene, settings, signal)) still = packet;
  res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Cache-Control': 'no-store',
    'X-Frame': String(still.index), 'X-Width': String(still.width), 'X-Height': String(still.height),
    'X-Scene-Cache': still.reused ? 'hit' : 'miss' });
  res.end(still.pixels);
}

async function draft(res,dir,scene,size,frame,signal) {
  const { pixels,build,format,index,width,height,depth,spans,arenaBytes,wasmBytes } =
    await draftPayload(dir,scene,size,frame,signal);
  res.writeHead(200,{ 'Content-Type':'application/octet-stream','Cache-Control':'no-store',
    'X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin',
    'X-Draft':JSON.stringify({build,format,index,width,height,depth,spans,arenaBytes,wasmBytes}) });
  res.end(pixels);
}

let active = 0;
export async function sceneRequest(req, res, dir, op) {
  if (req.headers.origin && new URL(req.headers.origin).host !== req.headers.host)
    return json(res, 403, { error: 'Origin mismatch.' });
  const webgpu = process.env.STUDIO_SCENE_WEBGPU==='1';
  if ((op==='program' || op==='packed') && (!webgpu || req.method!=='POST'))
    return json(res,404,{error:'Browser rendering is unavailable.'});
  if (op === 'capabilities' && req.method === 'GET') {
    if (!configuredProvider()) return json(res, 200, { available: false });
  } else if (req.method !== 'POST' || !['models','inspect','preview','prepare','freeze','program','packed'].includes(op)) {
    return json(res, 404, { error: 'Unknown scene operation.' });
  } else if (op === 'models' ? !/^(application\/octet-stream|model\/gltf-binary)(;|$)/.test(req.headers['content-type']) :
    !req.headers['content-type']?.startsWith('application/json')) {
    return json(res, 415, { error: 'Expected a model upload or a JSON request.' });
  }
  if (active >= 3) return json(res, 429, { error: 'The renderer is busy. Try again shortly.' });
  active++;
  const controller = new AbortController();
  const { signal } = controller;
  res.once('close', () => { if (!res.writableEnded) controller.abort(); });
  try {
    if (op === 'capabilities') {
      const caps = await sceneInfo(dir,null,signal);
      return json(res,200,{available:true,...caps,webgpu:webgpu && !!caps.features?.includes('webgpu')});
    }
    if (op === 'models') return json(res, 200, await upload(req, dir, signal));
    const { scene, asset, aspectRatio, outputHeight, frame, fullPlayback } = await requestJson(req, 262144);
    if (op==='program') return await draft(res,dir,null,null,null,signal);
    if (op === 'inspect') return json(res, 200, { ...await sceneInfo(dir, asset, signal), asset });
    validateScene(scene);
    const size = outputSize({ aspectRatio, outputHeight });
    if (op==='packed') return await draft(res,dir,scene,sceneFit(size,640),frame,signal);
    if (op === 'preview') return await preview(res, dir, scene, size, frame, signal);
    res.writeHead(200, { 'Content-Type': 'application/x-ndjson', 'Cache-Control': 'no-store' });
    const send = value => res.write(JSON.stringify(value) + '\n');
    try {
      const video = await prepareScene(dir, scene, size, { final: op === 'freeze', fullPlayback: fullPlayback === true, signal,
        progress: (completed, total) => send({ completed, total }) });
      send({ video });
    } catch (error) { if (!signal.aborted) send({ error: error.message }); }
    res.end();
  } finally { active--; }
}
