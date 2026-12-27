// SPDX-License-Identifier: MIT
import { readFile } from 'node:fs/promises';

// Frozen and approved clips already went through an H.264 encode. Keep their
// decoded pixels intact until composition, even if the 3D provider is absent.
export async function renderedSize(file) {
  let metadata;
  try { metadata = JSON.parse(await readFile(file + '.json', 'utf8')); }
  catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
  if (metadata?.source !== 'cobalt3d' && !metadata?.approved?.jobId) return null;
  const { width, height } = metadata;
  if (![width, height].every(n => Number.isInteger(n) && n >= 2 && n <= 4096 && n % 2 === 0)
      || width * height > 8294400) throw new Error('Unsupported rendered video dimensions.');
  return { width, height };
}

export async function* readRgbaFrames(stream, { width, height }) {
  const size = width * height * 4;
  let frame, filled = 0;
  for await (let chunk of stream) {
    while (chunk.length) {
      frame ??= Buffer.allocUnsafe(size);
      const n = chunk.copy(frame, filled);
      chunk = chunk.subarray(n);
      filled += n;
      if (filled === size) {
        yield { width, height, rgba: frame.toString('base64') };
        frame = null;
        filled = 0;
      }
    }
  }
  if (filled) throw new Error('The rendered video ended in a partial frame.');
}
