// SPDX-License-Identifier: MIT
import { levelAt } from './audio-mix.mjs';
import { hostFetch } from './host.mjs';
import { VIDEO_FPS } from './video-clips.mjs';

export function createPreviewAudio(reportError) {
  let context;
  let master;
  let muted = false;
  let active;
  const buffers = new Map();
  const sources = new Set();

  function stop() {
    active = null;
    for (const source of sources) {
      source.stop();
      source.disconnect();
    }
    sources.clear();
  }

  function load(asset) {
    if (buffers.has(asset)) return buffers.get(asset).promise;
    const controller = new AbortController();
    const decoder = context;
    const entry = {
      controller,
      promise: hostFetch('/media/audio/' + encodeURIComponent(asset), { signal: controller.signal }).then(response => {
        if (!response.ok) throw new Error('Audio download failed.');
        return response.arrayBuffer();
      }).then(data => decoder.decodeAudioData(data)).catch(error => {
        if (buffers.get(asset) === entry) buffers.delete(asset);
        throw error;
      }),
    };
    buffers.set(asset, entry);
    return entry.promise;
  }

  function schedule(clip, buffer, readTime) {
    const start = clip.startFrame / VIDEO_FPS + (clip.sampleOffset ?? 0) / 48000;
    const end = start + (clip.outFrame - clip.inFrame) / VIDEO_FPS;
    const fadeInEnd = start + clip.fadeIn / VIDEO_FPS;
    const fadeOutStart = end - clip.fadeOut / VIDEO_FPS;
    const currentTime = readTime();
    const position = Math.max(start, currentTime);
    const offset = clip.inFrame / VIDEO_FPS + position - start;
    const length = Math.min(end - position, buffer.duration - offset);
    if (length <= 0) return;

    const when = context.currentTime + Math.max(0, start - currentTime);
    const level = Math.min(1,
      clip.fadeIn ? (position - start) / (fadeInEnd - start) : 1,
      clip.fadeOut ? (end - position) / (end - fadeOutStart) : 1);
    const source = context.createBufferSource();
    const envelope = context.createGain();
    source.buffer = buffer;
    let bus;
    source.connect(envelope);
    if (clip.ducks?.length) {
      bus = context.createGain();
      const p = position * 48000;
      bus.gain.setValueAtTime(levelAt(clip.ducks,p),when);
      for (const d of clip.ducks) {
        for (const n of [d.from,d.start,d.end,d.to]) {
          if (n > p) bus.gain.linearRampToValueAtTime(levelAt(clip.ducks,n),when+(n-p)/48000);
        }
      }
      envelope.connect(bus).connect(master);
    } else envelope.connect(master);
    envelope.gain.setValueAtTime(clip.volume * level, when);
    if (position < fadeInEnd) envelope.gain.linearRampToValueAtTime(clip.volume, when + fadeInEnd - position);
    if (clip.fadeOut) {
      if (position < fadeOutStart) envelope.gain.setValueAtTime(clip.volume, when + fadeOutStart - position);
      envelope.gain.linearRampToValueAtTime(0, when + end - position);
    }
    source.onended = () => {
      sources.delete(source);
      source.disconnect();
      envelope.disconnect();
      bus?.disconnect();
    };
    source.start(when, offset, length);
    sources.add(source);
  }

  function ensureContext() {
    if (context) return;
    context = new AudioContext();
    master = context.createGain();
    master.gain.value = muted ? 0 : 1;
    master.connect(context.destination);
  }

  function retain(clips) {
    const assets = new Set(clips.map(clip => clip.asset));
    for (const [asset, entry] of buffers) {
      if (assets.has(asset)) continue;
      entry.controller.abort();
      buffers.delete(asset);
    }
  }

  function prepare(clips) {
    retain(clips);
    if (!clips.length) return;
    try {
      ensureContext();
      for (const clip of clips) void load(clip.asset).catch(() => undefined);
    } catch {
      // Playback retries initialization and reports any error to the viewer.
    }
  }

  function unlock() {
    if (context?.state === 'suspended') void context.resume().catch(() => {});
  }

  function sync(clips, readTime) {
    stop();
    if (!clips.length) return;
    const session = {};
    active = session;
    try {
      ensureContext();
      const ready = context.state === 'running' ? Promise.resolve() : context.resume();
      ready.catch(() => {
        if (session === active) reportError('Could not start preview audio.');
      });
      const time = readTime();
      for (const clip of clips) {
        const endFrame = clip.startFrame + clip.outFrame - clip.inFrame;
        if (endFrame / VIDEO_FPS + (clip.sampleOffset ?? 0) / 48000 <= time || !clip.volume) continue;
        const buffer = load(clip.asset).catch(() => {
          if (session === active) reportError('Could not load preview audio for ' + clip.name + '.');
        });
        Promise.all([buffer, ready]).then(([decoded]) => {
          if (decoded && session === active) schedule(clip, decoded, readTime);
        }).catch(() => {
          if (session === active && context.state === 'running') reportError('Could not play ' + clip.name + '.');
        });
      }
    } catch {
      if (session === active) reportError('Could not start preview audio.');
    }
  }

  function mute(value) {
    muted = value;
    if (!master) return;
    const now = context.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.setTargetAtTime(muted ? 0 : 1, now, .005);
  }

  function dispose() {
    stop();
    retain([]);
    if (context) void context.close();
    context = null;
    master = null;
  }

  return { sync, stop, mute, prepare, unlock, dispose };
}
