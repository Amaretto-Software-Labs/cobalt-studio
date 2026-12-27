// SPDX-License-Identifier: MIT
import { createHash } from 'node:crypto';
import { mkdir, lstat, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { validateScene, sceneAsset, sceneIdentity } from './scene-clip.mjs';

export const MAX_MODEL = 64 * 1024 ** 2;
const digest = value => createHash('sha256').update(value).digest('hex');
export const modelId = bytes => digest(bytes) + '.glb';

export const sceneDigest = scene => digest(sceneIdentity(scene));

export async function mediaDirectory(dir, name) {
  const folder = path.join(dir, name);
  await mkdir(folder, { recursive: true });
  if (!(await lstat(folder)).isDirectory()) throw new Error('Expected a project media directory.');
  return folder;
}

export async function readModel(dir, asset) {
  if (typeof asset !== 'string' || !sceneAsset.test(asset)) throw new Error('Invalid GLB identifier.');
  const folder = path.join(dir, 'scenes');
  if (!(await lstat(folder)).isDirectory()) throw new Error('Expected a project media directory.');
  const file = path.join(folder, asset);
  const info = await lstat(file);
  if (!info.isFile() || info.size > MAX_MODEL) throw new Error('Expected a GLB up to 64 MiB.');
  const data = await readFile(file);
  if (modelId(data) !== asset) throw new Error('The saved model has changed.');
  return data;
}

export async function storeModel(dir, bytes) {
  if (bytes.length > MAX_MODEL) throw new Error('Expected a GLB up to 64 MiB.');
  const folder = await mediaDirectory(dir, 'scenes');
  const asset = modelId(bytes);
  try { await writeFile(path.join(folder, asset), bytes, { flag: 'wx' }); }
  catch (error) {
    if (error.code !== 'EEXIST') throw error;
    await readModel(dir, asset);
  }
  return asset;
}

export async function verifyScenes(dir, videos, copyTo) {
  const checked = new Set();
  for (const { scene, asset, frames } of videos) {
    if (scene === undefined) continue;
    validateScene(scene, frames);
    if (!/^[a-f0-9]{64}\.mp4$/.test(asset)) throw new Error('Invalid scene preview.');
    const saved = JSON.parse(await readFile(path.join(dir, 'videos', asset + '.json'), 'utf8'));
    if (saved.asset !== asset || saved.frames !== frames || saved.sceneDigest !== sceneDigest(scene)) throw new Error('Scene preview is out of date. Reapply the scene.');
    if (checked.has(scene.asset)) continue;
    const bytes = await readModel(dir, scene.asset);
    checked.add(scene.asset);
    if (copyTo) await storeModel(copyTo, bytes);
  }
}
