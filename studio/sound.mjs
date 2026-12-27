// SPDX-License-Identifier: MIT
import { motion } from './motion.mjs';
import { PER_FRAME, SAMPLES } from './film-clock.mjs';

export const soundKinds = ['click','impact','sweep'];
export const defaultSound = { kind: 'click', frames: 1, seed: 1, pan: 0, attack: 0, release: 200 };
export function validateSound(fx, frames = fx?.frames) {
  if (!fx || typeof fx !== 'object' || Object.keys(fx).some(k => !Object.hasOwn(defaultSound,k)) ||
      !soundKinds.includes(fx.kind) || !Number.isSafeInteger(fx.seed) || fx.seed < 0 || fx.seed > 4294967295 ||
      !Number.isInteger(fx.frames) || fx.frames < 1 || fx.frames > 120 || fx.frames !== frames ||
      !Number.isFinite(fx.pan) || Math.abs(fx.pan) > 1 ||
      ![fx.attack,fx.release].every(n => Number.isInteger(n) && n >= 0 && n <= frames * PER_FRAME) ||
      fx.attack + fx.release > frames * PER_FRAME) throw new Error('Invalid sound or envelope.');
}

// 16-bit stereo PCM. The same bytes back the audition, project asset and offline render.
export function soundWave(effect) {
  validateSound(effect);
  const { kind, frames, seed, pan, attack, release } = effect;
  const count = frames * PER_FRAME, channel = soundKinds.indexOf(kind);
  const buffer = new ArrayBuffer(44 + count*4);
  const data = new DataView(buffer);
  const text = (offset, value) => new Uint8Array(buffer,offset,value.length).set(new TextEncoder().encode(value));
  const uint = (offset, value) => data.setUint32(offset,value,true);
  text(0,'RIFF'); uint(4,36+count*4); text(8,'WAVEfmt '); uint(16,16);
  data.setUint16(20,1,true); data.setUint16(22,2,true);
  uint(24,SAMPLES); uint(28,SAMPLES*4); data.setUint16(32,4,true); data.setUint16(34,16,true);
  text(36,'data'); uint(40,count*4);
  const left = Math.sqrt((1-pan)*.5), right = Math.sqrt((1+pan)*.5);
  for (let i=0; i<count; i++) {
    const envelope = Math.min(1, attack ? i/attack : 1, release ? (count-1-i)/release : 1);
    const value = motion.fx(channel,seed,i,count) * envelope * 32767;
    data.setInt16(44+4*i,Math.round(left*value),true);
    data.setInt16(46+4*i,Math.round(right*value),true);
  }
  return new Uint8Array(buffer);
}
