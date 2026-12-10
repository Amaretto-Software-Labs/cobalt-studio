// SPDX-License-Identifier: MIT
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { open } from 'node:fs/promises';
import path from 'node:path';
import { scriptVideos } from './script-video.mjs';
import { copyMedia, storeMedia, verifyMedia } from './media-store.mjs';
import { allVideos, assetPattern, VIDEO_FPS } from './video-clips.mjs';

const run = promisify(execFile);

export function uploadVideo(req, dir) {
  return storeMedia(req, path.join(dir, 'videos'), '.mp4', async (input, normalized) => {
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
    return frames;
  });
}

export function verifyVideos(dir, cut) {
  return verifyMedia(path.join(dir, 'videos'), allVideos(cut), assetPattern, 'video');
}

export function verifyScriptVideos(dir, cut) {
  return verifyMedia(path.join(dir, 'videos'), scriptVideos(cut), assetPattern, 'video');
}

export function copyScriptVideos(storyboard, sourceDir, projectDir) {
  const clips = Object.values(storyboard.cuts ?? {}).flatMap(scriptVideos);
  return copyMedia(path.join(sourceDir, 'videos'), path.join(projectDir, 'videos'), clips, assetPattern, 'video');
}
