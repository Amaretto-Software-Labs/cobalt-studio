// SPDX-License-Identifier: MIT
import { arenaBytes, barOffset, create } from './motion-kernel.mjs';

const arena = new ArrayBuffer(arenaBytes);
const geometry = new Float32Array(arena, barOffset, 80);
export const motion = create(arena);

export function benchmarkBar(index, count, width, height, frame, delay, ms, slowdown, winner) {
  if (!motion.bar(index,count,width,height,frame,delay,ms,slowdown,winner))
    throw new Error('The benchmark row is out of bounds.');
  // Copy this row. An earlier frame must survive the next call into the arena.
  const [x,y,length,h,track,labelY,labelSize,top,progress,glint] = geometry.subarray(index*10,index*10+10);
  return {x,y,length,h,track,labelY,labelSize,top,progress,glint};
}
export const curves = ['linear', 'smooth', 'spring', 'hold'];
export function validateMotion(keys) {
  if (keys === undefined) return;
  if (!Array.isArray(keys) || keys.length > 128) throw new Error('Expected up to 128 motion keys.');
  let previous = -1;
  for (const k of keys) {
    if (k?.path !== undefined && (!k.path || typeof k.path !== 'object' ||
        Object.keys(k.path).length !== 4 || !['x1','y1','x2','y2'].every(name =>
          Number.isFinite(k.path[name]) && k.path[name] >= 0 && k.path[name] <= 1)))
      throw new Error('Use two normalized control points for the motion path.');
    if (!k || !Number.isSafeInteger(k.frame) || k.frame <= previous || k.frame > 86400 ||
        !curves.includes(k.curve) || ![k.x,k.y,k.opacity].every(v => Number.isFinite(v) && v >= 0 && v <= 1))
      throw new Error('Use increasing keyframes and normalized positions and opacity.');
    previous = k.frame;
  }
}

// Endpoints have exact authored values. Interior frames are sampled without step history.
export function titlePose(layer, frame = layer.localFrame ?? 0) {
  const keys = layer.keys;
  if (!keys?.length) return layer;
  const right = keys.findIndex(k => k.frame >= frame);
  const a = right < 0 ? keys.at(-1) : keys[Math.max(0, right - 1)];
  const b = right < 0 ? a : keys[right];
  const t = a === b ? 0 : (frame - a.frame) / (b.frame - a.frame);
  function at(k) {
    if (a === b || t <= 0) return a[k];
    if (t >= 1) return b[k];
    const curve = curves.indexOf(a.curve);
    if (!a.path || k === 'opacity') return motion.key(a[k], b[k], t, curve);
    return motion.path(a[k], a.path[k+'1'], a.path[k+'2'], b[k], motion.key(0,1,t,curve));
  }
  return { ...layer, x: at('x'), y: at('y'), opacity: Math.max(0, Math.min(1, at('opacity'))) };
}

export function editKey(layer, frame, patch) {
  const pose = titlePose(layer, frame);
  const unit = v => Math.max(0, Math.min(1,v));
  const prior = layer.keys?.find(k => k.frame === frame) ?? { frame, x: unit(pose.x), y: unit(pose.y), opacity: pose.opacity ?? 1, curve: 'smooth' };
  const keys = (layer.keys ?? []).filter(k => k.frame !== frame);
  if (patch) {
    const next = { ...prior, ...patch };
    if (next.path === null) delete next.path;
    keys.push(next);
  }
  keys.sort((a,b) => a.frame - b.frame);
  validateMotion(keys);
  return { ...layer, keys };
}
