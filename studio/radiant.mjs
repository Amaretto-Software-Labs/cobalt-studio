// SPDX-License-Identifier: MIT
import { radiantLibrary } from './radiant-library.mjs';
export { radiantLibrary };

const entries = new Map(radiantLibrary.map(entry => [entry.id, entry]));
export const isRadiantPreset = id => entries.has(id);

export function validateBackgroundShader(value) {
  if (value !== undefined && (!value || !isRadiantPreset(value.preset) ||
      !Number.isFinite(value.intensity) || value.intensity < 0 || value.intensity > 1 ||
      !Number.isFinite(value.speed) || value.speed < 0 || value.speed > 4)) {
    throw new Error('Invalid Radiant background shader.');
  }
}

const programs = new Map();
export function radiantPresets(cut) {
  const styles = [cut?.backgroundShader, cut?.captionStyle, ...(cut?.titles ?? []).map(t => t.style),
    ...(cut?.shots ?? []).map(s => s.captionStyle)];
  return [...new Set(styles.map(s => s?.preset).filter(isRadiantPreset))].sort();
}

export async function loadRadiantPreset(id) {
  const entry = entries.get(id);
  if (!entry) throw new Error('Unknown Radiant shader.');
  if (!programs.has(id)) {
    const source = fetch(new URL('./radiant/' + entry.slug + '.txt', import.meta.url)).then(async response => {
      if (!response.ok) throw new Error('Could not load ' + entry.name + '.');
      const html = await response.text();
      if (!html.includes('<canvas')) throw new Error('Missing shader program for ' + entry.name + '.');
      return html;
    }).catch(error => { programs.delete(id); throw error; });
    programs.set(id, source);
  }
  sources.set(id, await programs.get(id));
}

const sources = new Map();

function start(entry, width, height) {
  const html = sources.get(entry.id);
  if (!html) throw new Error('Load the Radiant shader before drawing.');
  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.tabIndex = -1;
  iframe.style.cssText = 'position:fixed;left:-100000px;top:0;border:0;pointer-events:none;width:' + width + 'px;height:' + height + 'px';
  document.body.append(iframe);
  const win = iframe.contentWindow;
  const doc = win.document;
  doc.open();
  const callbacks = new Map();
  let time = 0, nextId = 0, seed = 0x47ac31;
  Object.defineProperty(win, 'devicePixelRatio', {value:1});
  win.performance.now = () => time;
  win.Date.now = () => 1700000000000 + time;
  win.Math.random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  win.requestAnimationFrame = fn => { callbacks.set(++nextId, fn); return nextId; };
  win.cancelAnimationFrame = id => callbacks.delete(id);
  // Embedded gallery pages normally pause offscreen. Studio advances them explicitly.
  win.IntersectionObserver = class { observe() {} disconnect() {} unobserve() {} };
  win.matchMedia = () => ({ matches:false, addEventListener() {}, removeEventListener() {} });
  const original = win.HTMLCanvasElement.prototype.getContext;
  let context;
  win.HTMLCanvasElement.prototype.getContext = function(type, options) {
    if (!type.includes('webgl')) return original.call(this, type, options);
    context = original.call(this, type, { ...options, preserveDrawingBuffer: true });
    return context;
  };
  doc.write(html);
  doc.close();
  const canvas = doc.querySelector('canvas');
  function close() {
    context?.getExtension('WEBGL_lose_context')?.loseContext();
    iframe.remove();
  }
  if (!canvas || !callbacks.size) { close(); throw new Error('Could not initialize ' + entry.name + '.'); }
  return { canvas, close, frame:-1, step(frame) {
    time = 1 + frame * 1000 / 24;
    const batch = [...callbacks.values()];
    callbacks.clear();
    for (const fn of batch) fn(time);
    this.frame = frame;
  } };
}

export function createRadiantRenderer() {
  const instances = new Map();
  const activeKeys = new Set();

  function release() {
    for (const instance of instances.values()) instance.close();
    instances.clear();
    activeKeys.clear();
  }

  function draw(id, seconds, width, height, layerKey) {
    const entry = entries.get(id);
    activeKeys.add(layerKey);
    const frame = Math.max(0, Math.floor(seconds * 24 + 1e-7));
    const signature = [id, width, height].join('/');
    let instance = instances.get(layerKey);
    if (!instance || instance.signature !== signature || (entry.stateful && frame < instance.frame)) {
      instance?.close();
      instance = start(entry, width, height);
      instance.step(0);
      instance.signature = signature;
      instances.set(layerKey, instance);
    }
    if (entry.stateful) {
      for (let i = instance.frame + 1; i <= frame; i++) instance.step(i);
    } else if (frame !== instance.frame) instance.step(frame);
    return instance.canvas;
  }

  // Remove documents for layers that ended while retaining simulations on active layers.
  function finish() {
    for (const [key, instance] of instances) {
      if (!activeKeys.has(key)) { instance.close(); instances.delete(key); }
    }
    activeKeys.clear();
  }

  return { draw, finish, release };
}

export const { draw: radiantFrame, finish: finishRadiantFrame, release: releaseRadiant } = createRadiantRenderer();
