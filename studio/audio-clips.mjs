// SPDX-License-Identifier: MIT
import { buses } from './audio-mix.mjs';
import { validateSound } from './sound.mjs';

export const audioAssetPattern = /^[a-f0-9]{64}\.wav$/;

export function validateAudioClips(clips) {
  if (clips === undefined) return;
  if (!Array.isArray(clips)) throw new Error('Provide a list of audio clips.');
  const ids = new Set();
  for (const clip of clips) {
    if (!clip || typeof clip.id !== 'string' || !clip.id || ids.has(clip.id) ||
        typeof clip.name !== 'string' || !clip.name.trim() || clip.name.length > 200 ||
        typeof clip.asset !== 'string' || !audioAssetPattern.test(clip.asset)) throw new Error('Invalid audio clip.');
    if (clip.bus !== undefined && !buses.includes(clip.bus)) throw new Error('Invalid audio bus.');
    if (clip.sound !== undefined) validateSound(clip.sound, clip.frames);
    ids.add(clip.id);
    const { frames, startFrame, inFrame, outFrame, volume, fadeIn, fadeOut } = clip;
    if ((clip.sampleOffset !== undefined && (!Number.isSafeInteger(clip.sampleOffset) || clip.sampleOffset < 0 || clip.sampleOffset >= 2000)) ||
        ![frames, startFrame, inFrame, outFrame, fadeIn, fadeOut].every(Number.isSafeInteger) ||
        startFrame < 0 || inFrame < 0 || outFrame > frames || outFrame <= inFrame || fadeIn < 0 || fadeOut < 0 ||
        fadeIn + fadeOut > outFrame - inFrame || !Number.isFinite(volume) || volume < 0 || volume > 1)
      throw new Error('Invalid audio placement, trim, volume or fade duration.');
  }
}
