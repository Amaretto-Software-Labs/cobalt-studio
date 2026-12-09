// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict';
import test from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { createPreviewAudio } from '../studio/preview-audio.js';

test('preview audio schedules overlapping clips, seeks into fades, and mutes the mix', async t => {
  const sources = [];
  const gains = [];
  let resumes = 0;
  let closed = false;
  const mockContext = {
    currentTime: 10,
    state: 'suspended',
    destination: {},
    async resume() { resumes++; this.state = 'running'; },
    async decodeAudioData() { return { duration: 8 }; },
    async close() { closed = true; },
    createGain() {
      const events = [];
      const node = {
        gain: {
          value: 1,
          setValueAtTime(...args) { events.push(['set', ...args]); },
          linearRampToValueAtTime(...args) { events.push(['ramp', ...args]); },
          cancelScheduledValues(...args) { events.push(['cancel', ...args]); },
          setTargetAtTime(...args) { events.push(['target', ...args]); },
        },
        connect() {}, disconnect() {},
      };
      gains.push(events);
      return node;
    },
    createBufferSource() {
      const node = {
        connect(gain) { return gain; },
        disconnect() {},
        start(...args) { this.started = args; },
        stop() { this.stopped = true; },
      };
      sources.push(node);
      return node;
    },
  };
  t.mock.method(globalThis, 'fetch', async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(16) }));
  globalThis.AudioContext = function () { return mockContext; };
  t.after(() => { delete globalThis.AudioContext; });
  const errors = [];
  const audio = createPreviewAudio(error => errors.push(error));
  const first = { asset: 'music.wav', name: 'Music', startFrame: 0, inFrame: 24, outFrame: 120, volume: .8, fadeIn: 24, fadeOut: 24 };
  const second = { ...first, name: 'Accent', startFrame: 24, inFrame: 0, outFrame: 72, volume: .5, fadeIn: 0 };
  const clips = [first, second];
  audio.prepare(clips);
  audio.sync(clips, () => .5);
  await setImmediate();
  assert.equal(fetch.mock.callCount(), 1);
  assert.equal(resumes, 1);
  assert.deepEqual(sources.map(source => source.started), [[10, 1.5, 3.5], [10.5, 0, 3]]);
  assert.deepEqual(gains[1], [['set', .4, 10], ['ramp', .8, 10.5], ['set', .8, 12.5], ['ramp', 0, 13.5]]);

  audio.mute(true);
  assert.deepEqual(gains[0], [['cancel', 10], ['target', 0, 10, .005]]);
  audio.sync(clips, () => 3.5);
  await setImmediate();
  assert.ok(sources.slice(0, 2).every(source => source.stopped));
  assert.deepEqual(sources.slice(2).map(source => source.started), [[10, 4.5, .5], [10, 2.5, .5]]);
  assert.deepEqual(gains[3], [['set', .4, 10], ['ramp', 0, 10.5]]);
  assert.deepEqual(errors, []);
  audio.dispose();
  assert.equal(closed, true);
  assert.ok(sources.every(source => source.stopped));
});
