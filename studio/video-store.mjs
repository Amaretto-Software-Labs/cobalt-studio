// SPDX-License-Identifier: MIT
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createWriteStream } from 'node:fs';
import { mkdir, mkdtemp, open, readFile, rename, stat, rm, writeFile } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import path from 'node:path';
import { allVideos, assetPattern, VIDEO_FPS } from './video-clips.mjs';

const run = promisify(execFile);

export async function uploadVideo(req, dir) {
  const folder = path.join(dir, 'videos');
  await mkdir(folder, { recursive: true });
  const temp = await mkdtemp(path.join(folder, 'import-'));
  const input = path.join(temp, 'input');
  try {
    const hash = createHash('sha256');
    await pipeline(req, async function* (chunks) {
      for await (const chunk of chunks) { hash.update(chunk); yield chunk; }
    }, createWriteStream(input));
    const asset = hash.digest('hex') + '.mp4';
    const metadata = path.join(folder, asset + '.json');
    try { return JSON.parse(await readFile(metadata, 'utf8')); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    const normalized = path.join(temp, 'clip.mp4');
    // Normalize to the film clock so preview seeks and exported frames use the same time base.
    const header = Buffer.alloc(12);
    const file = await open(input);
    try { await file.read(header); } finally { await file.close(); }
    const format = header.toString('ascii', 4, 8) === 'ftyp' ? 'mov' :
      header.readUInt32BE(0) === 0x1a45dfa3 ? 'matroska' : null;
    if (!format) throw new Error('Choose an MP4, MOV or WebM video.');
    await run('ffmpeg', ['-nostdin', '-v', 'error', '-protocol_whitelist', 'file', '-f', format, '-i', input,
      '-map', '0:v:0', '-an', '-vf', 'fps=' + VIDEO_FPS + ",scale=w='max(2,round(iw*sar/2)*2)':h='max(2,round(ih/2)*2)',setsar=1,format=yuv420p",
      '-c:v', 'libx264', '-crf', '16', '-preset', 'veryfast', '-threads', '2', '-g', '24', '-movflags', '+faststart', normalized]);
    const probe = await run('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=nb_frames',
      '-of', 'json', normalized]);
    const frames = Number(JSON.parse(probe.stdout).streams?.[0]?.nb_frames);
    if (!Number.isSafeInteger(frames) || frames < 1) throw new Error('This file has no video frames.');
    const result = { asset, frames };
    await writeFile(path.join(temp, 'metadata.json'), JSON.stringify(result));
    await rename(normalized, path.join(folder, asset));
    await rename(path.join(temp, 'metadata.json'), metadata);
    return result;
  } finally { await rm(temp, { recursive: true, force: true }); }
}

export async function verifyVideos(dir, cut) {
  const known = new Map();
  for (const video of allVideos(cut)) {
    if (!assetPattern.test(video.asset)) throw new Error('Invalid video asset.');
    if (!known.has(video.asset)) {
      const file = path.join(dir, 'videos', video.asset);
      const [data, media] = await Promise.all([readFile(file + '.json', 'utf8'), stat(file)]);
      if (!media.isFile()) throw new Error('The imported video is missing.');
      known.set(video.asset, JSON.parse(data).frames);
    }
    if (known.get(video.asset) !== video.frames) throw new Error('The imported video duration has changed.');
  }
}
