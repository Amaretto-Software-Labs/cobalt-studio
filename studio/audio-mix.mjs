// SPDX-License-Identifier: MIT
import { PER_FRAME } from './film-clock.mjs';

export const buses = ['main','voice','music','effects'];
export const defaultMix = { main: 1, voice: 1, music: 1, effects: 1, duck: 0, attackFrames: 3, releaseFrames: 6 };
export function validateMix(mix) {
  if (mix === undefined) return;
  if (!mix || typeof mix !== 'object' || Object.keys(mix).some(k => !Object.hasOwn(defaultMix,k)) ||
      ![...buses,'duck'].every(k => Number.isFinite(mix[k]) && mix[k] >= 0 && mix[k] <= 1) ||
      ![mix.attackFrames,mix.releaseFrames].every(n => Number.isInteger(n) && n >= 1 && n <= 120))
    throw new Error('Invalid audio bus volume or ducking envelope.');
}

export const audioStart = clip => clip.startFrame * PER_FRAME + (clip.sampleOffset ?? 0);
const audioEnd = clip => audioStart(clip) + (clip.outFrame-clip.inFrame)*PER_FRAME;

// Merge adjacent dialogue spans before emitting automation. All positions are in film samples.
export function duckEnvelopes(clips, mix) {
  if (!mix?.duck || !mix.voice) return [];
  const a = mix.attackFrames*PER_FRAME, r = mix.releaseFrames*PER_FRAME;
  const spans = [];
  for (const clip of clips.filter(c => c.bus === 'voice' && c.volume).sort((a,b) => audioStart(a)-audioStart(b))) {
    const start = audioStart(clip), end = audioEnd(clip);
    const previous = spans.at(-1);
    if (previous && start-a <= previous.end+r) previous.end = Math.max(end,previous.end);
    else spans.push({ start,end });
  }
  return spans.map(({start,end}) => ({ from:Math.max(0,start-a), start,end,to:end+r, depth:mix.duck }));
}

export function levelAt(spans, n) {
  const d = spans.find(s => n >= s.from && n < s.to);
  if (!d) return 1;
  if (n < d.start) return 1 - d.depth*(n-d.from)/(d.start-d.from);
  if (n > d.end) return 1 - d.depth*(d.to-n)/(d.to-d.end);
  return 1 - d.depth;
}

export function mixClips(clips, mix) {
  if (!mix) return clips;
  validateMix(mix);
  const spans = duckEnvelopes(clips,mix);
  return clips.map(c => ({ ...c, volume:c.volume * mix.main * (c.bus && c.bus !== 'main' ? mix[c.bus] : 1),
    ducks:c.bus === 'music' ? spans.filter(s => s.to > audioStart(c) && s.from < audioEnd(c)) : [] }));
}
