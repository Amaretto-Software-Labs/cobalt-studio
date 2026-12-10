// SPDX-License-Identifier: MIT
import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { copyFile, mkdir, mkdtemp, readFile, rename, stat, rm, writeFile } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import path from 'node:path';

export async function storeMedia(req, folder, extension, normalize) {
  await mkdir(folder, { recursive: true });
  const temp = await mkdtemp(path.join(folder, 'import-'));
  const input = path.join(temp, 'input');
  try {
    const hash = createHash('sha256');
    await pipeline(req, async function* (chunks) {
      for await (const chunk of chunks) { hash.update(chunk); yield chunk; }
    }, createWriteStream(input));
    const asset = hash.digest('hex') + extension;
    const metadata = path.join(folder, asset + '.json');
    try { return JSON.parse(await readFile(metadata, 'utf8')); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    const normalized = path.join(temp, 'clip' + extension);
    const frames = await normalize(input, normalized);
    const result = { asset, frames };
    await writeFile(path.join(temp, 'metadata.json'), JSON.stringify(result));
    await rename(normalized, path.join(folder, asset));
    await rename(path.join(temp, 'metadata.json'), metadata);
    return result;
  } finally { await rm(temp, { recursive: true, force: true }); }
}

export async function verifyMedia(folder, clips, assetPattern, kind) {
  const known = new Map();
  for (const clip of clips) {
    if (!assetPattern.test(clip.asset)) throw new Error('Invalid ' + kind + ' asset.');
    if (!known.has(clip.asset)) {
      const file = path.join(folder, clip.asset);
      const [data, media] = await Promise.all([readFile(file + '.json', 'utf8'), stat(file)]);
      if (!media.isFile()) throw new Error('The imported ' + kind + ' is missing.');
      known.set(clip.asset, JSON.parse(data).frames);
    }
    if (known.get(clip.asset) !== clip.frames) throw new Error('The imported ' + kind + ' duration has changed.');
  }
}

export async function copyMedia(folder, destination, clips, pattern, kind) {
  if (!clips.length) return;
  await verifyMedia(folder, clips, pattern, kind);
  await mkdir(destination, { recursive: true });
  for (const asset of new Set(clips.map(clip => clip.asset))) {
    for (const name of [asset, asset + '.json']) {
      await copyFile(path.join(folder, name), path.join(destination, name));
    }
  }
}
