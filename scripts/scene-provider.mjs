// SPDX-License-Identifier: MIT
import path from 'node:path';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { launch, watchChild } from './child-command.mjs';
import { mediaDirectory, modelId, readModel } from '../studio/scene-store.mjs';
import { validateScene } from '../studio/scene-clip.mjs';

export function configuredProvider() {
  const file = process.env.STUDIO_SCENE_RENDERER;
  return file && path.isAbsolute(file) ? file : null;
}

// Each header is one JSON line, followed by exactly width × height × 4 bytes for a picture.
async function* packets(stream, request) {
  let header, pending = Buffer.alloc(0), pixels, filled = 0, index = 0;
  for await (let chunk of stream) {
    while (chunk.length) {
      if (!header) {
        const nl = chunk.indexOf(10);
        pending = Buffer.concat([pending, nl < 0 ? chunk : chunk.subarray(0, nl)]);
        if (pending.length > 131072) throw new Error('Oversized renderer response.');
        if (nl < 0) break;
        header = JSON.parse(pending.toString());
        if (header?.version !== 1 || header.provider !== 'cobalt3d' || header.fps !== 24 ||
            header.space !== 'srgb' || header.alpha !== 'opaque' || header.rowOrder !== 'top-down' ||
            !/^[a-f0-9]{64}$/.test(header.build) || !/^[a-f0-9]{64}$/.test(header.deviceBuild))
          throw new Error('Incompatible scene renderer.');
        pending = Buffer.alloc(0);
        chunk = chunk.subarray(nl + 1);
        const draft = ['program','packed'].includes(request.op);
        if (!draft && request.op !== 'render') {
          if (index++) throw new Error('Unexpected renderer metadata.');
          yield header;
          header = null;
          continue;
        }
        if (request.scene && header.build !== request.scene.build)
          throw new Error('The renderer changed. Reapply the scene with this renderer.');
        if (request.op !== 'program' && (header.index !== request.start + index || index >= request.count ||
            header.width !== request.width || header.height !== request.height)) throw new Error('Unexpected scene frame.');
        if (draft) {
          const max = request.op === 'program' ? 8 * 1024 ** 2 : 64 * 1024 ** 2;
          if (index || header.format !== request.op || !Number.isSafeInteger(header.bytes) || header.bytes<1 || header.bytes>max)
            throw new Error('Unexpected draft data.');
        } else if (header.format !== 'rgba8' || header.bytes !== request.width * request.height * 4)
          throw new Error('Unexpected scene frame.');
        pixels = Buffer.allocUnsafe(header.bytes);
        filled = 0;
      }
      const bytes = chunk.copy(pixels, filled);
      chunk = chunk.subarray(bytes);
      filled += bytes;
      if (filled === pixels.length) {
        index++;
        yield { ...header, pixels };
        header = pixels = null;
      }
    }
  }
  if (pending.length || header || index !== (request.count ?? 1)) throw new Error('Incomplete scene response.');
}

async function* run(dir, request, signal, model, profile) {
  signal?.throwIfAborted();
  const provider = configuredProvider();
  if (!provider) throw new Error('Connect a local Cobalt3D renderer or use a frozen clip.');
  const folder = await mediaDirectory(path.resolve(dir), '.scene-work');
  const cache = await mediaDirectory(folder, 'frames');
  const cwd = await mkdtemp(path.join(folder, 'frame-'));
  let job;
  try {
    if (request.asset) await writeFile(path.join(cwd, 'model.glb'), model ?? await readModel(dir, request.asset), { flag: 'wx' });
    signal?.throwIfAborted();
    const env = { PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: process.env.TMPDIR,
      OUT: process.env.STUDIO_SCENE_ENGINE, STUDIO_SCENE_CACHE: cache, STUDIO_COMMAND_GUARD: process.env.STUDIO_COMMAND_GUARD,
      STUDIO_SCENE_DEVICE: profile?.device ?? process.env.STUDIO_SCENE_DEVICE };
    // Only the trusted host may supply a farm allocation. The project and HTTP routes cannot.
    if (profile?.device === 'farm') {
      if (!profile.allocation || !path.isAbsolute(profile.config)) throw new Error('Missing farm allocation.');
      env.STUDIO_SCENE_FARM = profile.config;
      env.STUDIO_SCENE_ALLOCATION = JSON.stringify(profile.allocation);
    }
    const child = launch(process.execPath, ['--max-old-space-size=768', provider],
      { cwd, env, detached: process.platform !== 'win32', stdio: ['pipe', 'pipe', 'pipe'] });
    job = watchChild(child, signal, Math.max(75000, (request.count ?? 1) * 60000), profile?.device === 'farm' ? 35000 : 2000);
    child.stdin.end(JSON.stringify({ version: 1, ...request }));
    // A one-frame consumer can stop after its first next(). Verify EOF and exit before handing off the last packet.
    let last, remaining = request.count ?? 1;
    for await (const packet of packets(child.stdout, request)) {
      if (profile && (packet.device !== profile.device || packet.deviceBuild !== profile.deviceBuild ||
        packet.build !== profile.build)) throw new Error('Scene renderer profile changed.');
      if (--remaining === 0) last = packet;
      else yield packet;
    }
    await job.done;
    signal?.throwIfAborted();
    yield last;
  } catch (error) {
    if (signal?.aborted || error.message === 'Incomplete scene response.') await job?.done;
    throw error;
  } finally {
    job?.stop();
    await job?.done.catch(() => {});
    await rm(cwd, { force: true, recursive: true });
  }
}

export async function draftPayload(dir, scene, size, frame, signal) {
  const request = scene ? { op:'packed', asset:scene.asset, scene:validateScene(scene), ...size,
    samples:1,depth:scene.environment==='pond'?4:2,start:frame,count:1 } : { op:'program' };
  let result;
  for await (const packet of run(dir,request,signal)) result=packet;
  return result;
}

export async function sceneInfo(dir, asset, signal, model, profile) {
  if (model && modelId(model) !== asset) throw new Error('Model digest mismatch.');
  let result;
  for await (const data of run(dir, asset ? { op: 'inspect', asset } : { op: 'capabilities' }, signal, model, profile)) result = data;
  return result;
}

export function sceneFrames(dir, scene, { width, height, samples, start, count }, signal, profile) {
  validateScene(scene);
  if (![width, height, samples, start, count].every(Number.isSafeInteger) || start < 0 || count < 1 ||
      start + count > scene.sourceFrames || samples < 1 || samples > 64 ||
      width < 1 || height < 1 || width > 4096 || height > 4096 || width * height > 8294400)
    throw new Error('Unsupported render range or size.');
  return run(dir, { op: 'render', asset: scene.asset, scene, width, height, start, count, samples, depth: scene.environment === 'pond' ? 4 : 2 }, signal, undefined, profile);
}
