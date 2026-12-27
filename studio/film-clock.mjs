// SPDX-License-Identifier: MIT
// One tick is 1/960 of a beat. Never accumulate rounded frame or sample periods.
export const TICKS = 960;
export const SAMPLES = 48000;
export const PER_FRAME = 2000;
export const defaultClock = { version: 1, milliBpm: 120000, originFrame: 0, subdivision: 1, snap: true, cues: [] };
export const divisions = [1,2,3,4,6,8,12,16];
const integer = (x, lo, hi) => Number.isSafeInteger(x) && lo <= x && x <= hi;
const tick = n => integer(n, 0, 100000000);
const check = (v, keys) => v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).every(k => keys.includes(k));
function roundRatio(a,b) { return Number((a + b / 2n) / b); }

export function atTick(clock, ticks, rate = 24) {
  if (!tick(ticks) || !integer(clock.milliBpm,1000,480000) || ![24,SAMPLES].includes(rate))
    throw new Error('Invalid tempo or beat.');
  return clock.originFrame * (rate / 24) +
    roundRatio(BigInt(ticks) * 60000n * BigInt(rate), BigInt(clock.milliBpm) * BigInt(TICKS));
}

export function nearestTick(clock, frame) {
  const relative = Math.max(0, frame - clock.originFrame);
  if (!integer(relative,0,100000000)) throw new Error('Invalid frame for snapping.');
  const division = roundRatio(BigInt(relative) * BigInt(clock.milliBpm) * BigInt(clock.subdivision), 1440000n);
  return division * (TICKS / clock.subdivision);
}

export function anchorAt(clock, anchor, audio = false) {
  if (!clock || !check(anchor, ['cue','tick','offsetSamples']) ||
      (Object.hasOwn(anchor,'cue') === Object.hasOwn(anchor,'tick')) ||
      (anchor.offsetSamples !== undefined && (!audio || !integer(anchor.offsetSamples,-480000,480000))))
    throw new Error('Invalid beat or cue anchor.');
  const point = anchor.cue !== undefined ? clock.cues.find(c => c.id === anchor.cue) : anchor;
  if (!point) throw new Error('A cue is still in use. Unlink it first.');
  if (!audio) return { startFrame: point.frame ?? atTick(clock,point.tick) };
  const n = (point.frame !== undefined ? point.frame * PER_FRAME : atTick(clock,point.tick,SAMPLES)) +
    (anchor.offsetSamples ?? 0);
  if (n < 0) throw new Error('Sound starts before frame zero.');
  return { startFrame: Math.floor(n / PER_FRAME), sampleOffset: n % PER_FRAME };
}

export function validateClock(clock) {
  if (!check(clock,['version','milliBpm','originFrame','snap','subdivision','cues']) || clock.version !== 1 ||
      !integer(clock.milliBpm,1000,480000) || !integer(clock.originFrame,0,100000000) ||
      !divisions.includes(clock.subdivision) || typeof clock.snap !== 'boolean' || !Array.isArray(clock.cues) || clock.cues.length > 256)
    throw new Error('Choose a tempo between 1 and 480 BPM and a supported subdivision.');
  const ids = new Set(), names = new Set();
  for (const cue of clock.cues) {
    if (!check(cue,['id','name','tick','frame']) || typeof cue.id !== 'string' || !/^[a-zA-Z0-9_-]{1,64}$/.test(cue.id) ||
        ids.has(cue.id) || typeof cue.name !== 'string' || !cue.name.trim() || cue.name.length > 64 || names.has(cue.name.trim()) ||
        (Object.hasOwn(cue,'tick') === Object.hasOwn(cue,'frame')) ||
        !(cue.tick !== undefined ? tick(cue.tick) : integer(cue.frame,0,100000000)))
      throw new Error('Each cue needs a unique name, ID, and a frame or beat position.');
    ids.add(cue.id);
    names.add(cue.name.trim());
  }
}

export function validateAnchors(cut) {
  if (cut.clock !== undefined) validateClock(cut.clock);
  for (const list of ['titles','audioClips']) {
    const sound = list === 'audioClips';
    for (const clip of cut[list] ?? []) {
      if (clip.anchor === undefined) continue;
      const pos = anchorAt(cut.clock, clip.anchor, sound);
      if (clip.startFrame !== pos.startFrame || (sound && (clip.sampleOffset ?? 0) !== pos.sampleOffset))
        throw new Error('This position is out of sync with its cue.');
    }
  }
}

export function retime(cut, clock) {
  validateClock(clock);
  const next = { ...cut, clock };
  for (const key of ['titles','audioClips']) {
    if (cut[key]) next[key] = cut[key].map(clip => clip.anchor ?
      { ...clip, ...anchorAt(clock, clip.anchor, key === 'audioClips') } : clip);
  }
  return next;
}

export function linkAnchor(clip, clock, anchor, audio = false) {
  const { anchor: old, ...rest } = clip;
  if (!anchor) return rest;
  return { ...rest, anchor, ...anchorAt(clock,anchor,audio) };
}

export function snapTime(clock, frame) {
  if (!clock?.snap) return frame;
  return atTick(clock,nearestTick(clock,frame));
}
