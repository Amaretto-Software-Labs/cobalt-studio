// SPDX-License-Identifier: MIT
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import { copyMedia, storeMedia, verifyMedia } from './media-store.mjs';
import { VIDEO_FPS } from './video-clips.mjs';
import { audioAssetPattern } from './audio-clips.mjs';

const run = promisify(execFile);

// Explicit demuxers keep playlists and external media references out of audio imports.
export function uploadAudio(request, dir) {
  return storeMedia(request, path.join(dir, 'audio'), '.wav', async (input, output) => {
    try {
      await run('ffmpeg', ['-nostdin', '-v', 'error', '-protocol_whitelist', 'file',
        '-format_whitelist', 'wav,mp3,mov,aac,flac,ogg,matroska', '-i', input, '-map', '0:a:0', '-vn',
        '-ar', '48000', '-ac', '2', '-c:a', 'pcm_s16le', '-map_metadata', '-1', output]);
    } catch { throw new Error('Choose an audio file or a video recording with an audio track.'); }
    const { stdout } = await run('ffprobe', ['-v', 'error', '-select_streams', 'a:0',
      '-show_entries', 'stream=duration_ts', '-of', 'csv=p=0', output]);
    const frames = Math.ceil(Number(stdout.trim()) * VIDEO_FPS / 48000);
    if (!Number.isSafeInteger(frames) || frames < 1) throw new Error('This file has no audio samples.');
    return frames;
  });
}

export function verifyAudio(dir, cut) {
  return verifyMedia(path.join(dir, 'audio'), cut.audioClips ?? [], audioAssetPattern, 'audio');
}

export async function copyScriptAudio(storyboard, sourceDir, projectDir) {
  const clips = Object.values(storyboard.cuts ?? {}).flatMap(cut => cut.audioClips ?? []);
  return copyMedia(path.join(sourceDir, 'audio'), path.join(projectDir, 'audio'), clips, audioAssetPattern, 'audio');
}
