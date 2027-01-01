// SPDX-License-Identifier: MIT
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdtemp, writeFile, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { launch, watchChild } from './child-command.mjs';
import { videoColor } from './video-color.mjs';
import { sceneFrames } from './scene-provider.mjs';
import { sceneFit, validateScene } from '../studio/scene-clip.mjs';
import { mediaDirectory, sceneDigest } from '../studio/scene-store.mjs';

export async function* approvedFrames(dir, scene, size, start, count, signal, report) {
  const settings = { ...sceneFit(size), start, count, samples: scene.samples };
  for await (const { pixels, ...info } of sceneFrames(dir, scene, settings, signal)) {
    report?.(info);
    yield pixels;
  }
}

async function encode(dir, target, scene, size, final, signal, progress, profile) {
  const { width, height } = size;
  const encoder = launch('ffmpeg', ['-nostdin', '-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba',
    '-s', width + 'x' + height, '-framerate', '24', '-i', 'pipe:0', '-an', '-c:v', 'libx264', '-threads', '2',
    ...videoColor(), '-crf', final ? '9' : '18', '-preset', 'veryfast', '-g', '24', '-movflags', '+faststart', target],
    { env: { PATH:process.env.PATH,HOME:process.env.HOME,TMPDIR:process.env.TMPDIR }, detached: process.platform !== 'win32', stdio: ['pipe', 'ignore', 'pipe'] });
  // The host can have a stricter deadline. The encoder must allow cold shader setup
  // and a full-quality source to finish while it waits on the frame producer.
  const job = watchChild(encoder, signal, Math.max(90000, scene.sourceFrames * 60000 + 15000));
  const options = { ...size, samples: final ? scene.samples : 1, start: 0, count: scene.sourceFrames };
  try {
    for await (const { pixels, index } of sceneFrames(dir, scene, options, signal, profile)) {
      await new Promise((resolve, reject) => encoder.stdin.write(pixels, e => e ? reject(e) : resolve()));
      progress?.(index + 1, scene.sourceFrames);
    }
    encoder.stdin.end();
    await job.done;
  } catch (e) {
    if (e.code === 'EPIPE') await job.done;
    throw e;
  } finally {
    job.stop();
    await job.done.catch(() => {});
  }
}

// Only publish complete, immutable media. Selecting the result is a separate undoable edit.
export async function prepareScene(dir, scene, size, { final = false, fullPlayback = false, signal, progress, profile } = {}) {
  validateScene(scene);
  const full = final || fullPlayback;
  const dimensions = sceneFit(size, full ? 4096 : 640);
  const folder = await mediaDirectory(dir, 'videos');
  const temp = await mkdtemp(path.join(folder, 'scene-'));
  try {
    const target = path.join(temp, 'clip.mp4');
    await encode(dir, target, scene, dimensions, full, signal, progress, profile);
    const hash = createHash('sha256');
    const binding = sceneDigest(scene);
    if (!final) hash.update(binding);
    for await (const bytes of createReadStream(target)) hash.update(bytes);
    const asset = hash.digest('hex') + '.mp4';
    const result = { asset, frames: scene.sourceFrames };
    const metadata = { ...result, ...dimensions };
    if (full) metadata.source = 'cobalt3d';
    if (!final) metadata.sceneDigest = binding;
    await writeFile(path.join(temp, 'meta.json'), JSON.stringify(metadata));
    signal?.throwIfAborted();
    await rename(target, path.join(folder, asset));
    await rename(path.join(temp, 'meta.json'), path.join(folder, asset + '.json'));
    return final ? result : { ...result, scene };
  } finally { await rm(temp, { recursive: true, force: true }); }
}
