// SPDX-License-Identifier: MIT
import { arenaBytes, create, meterOffset, pcmOffset } from './meter-kernel.mjs';

export const step = 4800;
function channel() {
  const arena = new ArrayBuffer(arenaBytes);
  const api = create(arena);
  api.reset();
  const samples = new Float32Array(arena,pcmOffset + 31*4,step);
  const state = new Float32Array(arena,meterOffset,5);
  return {
    add(values) {
      samples.set(values);
      return api.analyze(values.length);
    },
    peak() {
      samples.fill(0,0,31);
      api.analyze(31);
      return state[4];
    },
  };
}

function meanAbove(values,threshold) {
  let total=0, count=0;
  for (const value of values) if (value>threshold) { total+=value; count++; }
  return count ? total/count : 0;
}

const tenth = n => Math.round(n*10)/10;

// 400 ms windows at a 100 ms hop. Filter the powers in linear space before
// converting the gated mean to integrated loudness. See ITU-R BS.1770-5 §1.
export function stereoMeter() {
  const left = channel(), right = channel();
  const recent = [], powers = [];
  let ended = false;
  return {
    add(l,r) {
      if (ended || l.length>step || l.length!==r.length || !l.length) throw new RangeError('Invalid meter block.');
      const energy = left.add(l)+right.add(r);
      if (l.length<step) { ended=true; return; }
      recent.push(energy);
      if (recent.length<4) return;
      powers.push((recent[0]+recent[1]+recent[2]+recent[3])/(4*step));
      recent.shift();
    },
    finish() {
      ended=true;
      const absolute = 10 ** ((-70+.691)/10);
      const relative = meanAbove(powers,absolute)/10;
      const power = meanAbove(powers,Math.max(absolute,relative));
      const peak = Math.max(left.peak(),right.peak());
      return {
        lufs:power ? tenth(-.691 + 10*Math.log10(power)) : null,
        peak:peak ? tenth(20*Math.log10(peak)) : null,
        clipping:peak>=1,
      };
    },
  };
}
