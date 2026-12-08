// SPDX-License-Identifier: MIT
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import { assetPattern, VIDEO_FPS } from '../studio/video-clips.mjs';

const run = promisify(execFile);

export async function clipThumbnail(dir, capture, query) {
  const asset = query.get('asset');
  let file, frame;
  if (asset && assetPattern.test(asset) && /^\d{1,8}$/.test(query.get('frame') ?? '')) {
    file = path.join(dir, 'videos', asset);
    frame = Number(query.get('frame'));
  } else {
    if (!capture || query.get('take') !== capture.id) return null;
    const beat = capture.timeline.find(item => item.id === query.get('clip'));
    if (!beat) return null;
    // The last frame in the recorded clip includes the result of its action.
    frame = Math.max(0, Math.ceil(Math.min(beat.end, capture.duration) * VIDEO_FPS - 1e-8) - 1);
    file = path.join(dir, 'takes', capture.id, 'demo.mp4');
  }
  const { stdout } = await run('ffmpeg', ['-nostdin', '-v', 'error', '-threads', '1', '-ss', (frame / VIDEO_FPS).toFixed(6),
    '-i', file, '-map', '0:v:0', '-frames:v', '1', '-filter_threads', '1',
    '-vf', 'scale=256:144:force_original_aspect_ratio=decrease', '-threads', '1', '-c:v', 'mjpeg', '-q:v', '4',
    '-f', 'image2pipe', 'pipe:1'], { encoding: 'buffer', timeout: 15000 });
  return stdout.length ? stdout : null;
}
