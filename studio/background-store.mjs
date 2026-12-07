// SPDX-License-Identifier: MIT
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

export async function uploadBackground(req, dir) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 16 * 1024 * 1024) throw new Error('Choose a background image smaller than 16 MiB.');
    chunks.push(chunk);
  }
  const bytes = Buffer.concat(chunks);
  let ext;
  if (bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) ext = 'png';
  else if (bytes.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex'))) ext = 'jpg';
  else if (bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') ext = 'webp';
  else throw new Error('Choose a PNG, JPEG or WebP background.');
  const id = createHash('sha256').update(bytes).digest('hex') + '.' + ext;
  const folder = path.join(dir, 'backgrounds');
  await mkdir(folder, { recursive: true });
  const temp = path.join(folder, randomUUID() + '.tmp');
  try {
    await writeFile(temp, bytes);
    await rename(temp, path.join(folder, id));
  } finally { await rm(temp, { force: true }); }
  return id;
}

export function readBackground(dir, id) {
  if (!/^[a-f0-9]{64}\.(?:jpg|png|webp)$/.test(id)) throw new Error('Invalid background image.');
  return readFile(path.join(dir, 'backgrounds', id));
}
