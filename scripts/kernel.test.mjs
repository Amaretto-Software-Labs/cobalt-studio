// SPDX-License-Identifier: MIT
import test from 'node:test';
import assert from 'node:assert/strict';
import * as motion from '../studio/motion-kernel.mjs';
import * as meter from '../studio/meter-kernel.mjs';

test('a chart writes only its selected row and a rejected call preserves every row', () => {
  const arena = new ArrayBuffer(motion.arenaBytes);
  const bars = new Float32Array(arena, motion.barOffset, 80);
  const api = motion.create(arena);
  bars.fill(-1);
  for (const [width, height] of [[720, 1280], [720, 720], [1280, 720]]) {
    assert(api.bar(7, 8, width, height, 30, 6, 10, 80, true));
    assert(bars.subarray(0, 70).every(value => value === -1));
    const [x, y, length, h, track, labelY, size, top, progress, glint] = bars.subarray(70);
    assert.equal(top, api.bar_top(7, 8, height));
    assert.equal(progress, 1);
    assert.equal(length, track);
    assert(x > 0 && h > 0 && size > 0 && glint > 0);
    if (width < height) assert(top < labelY && labelY < y);
    else {
      assert.equal(y, top);
      assert.equal(labelY, Math.fround(y + h / 2));
    }
  }
  const saved = bars.slice();
  for (const [index, rows, width, height, ms, slow] of [
    [0, 0, 1, 1, 1, 1], [0, 9, 1, 1, 1, 1], [8, 8, 1, 1, 1, 1], [0xffffffff, 8, 1, 1, 1, 1],
    [0, 1, 0, 1, 1, 1], [0, 1, 1, -1, 1, 1], [0, 1, 1, 1, 0, 1], [0, 1, 1, 1, 1, 0],
  ]) {
    assert.equal(api.bar(index, rows, width, height, 30, 6, ms, slow, true), false);
    assert.deepEqual(bars, saved);
  }
});

function channel() {
  const arena = new ArrayBuffer(meter.arenaBytes);
  const api = meter.create(arena);
  assert(api.reset());
  return {
    api, words:new Uint32Array(arena),
    pcm:new Float32Array(arena, meter.pcmOffset, 4831),
    state:new Float32Array(arena, meter.meterOffset, 5),
  };
}

test('the meter retains the same filter history and peak across overlapping short blocks', () => {
  const whole = channel(), split = channel();
  const samples = Float32Array.from({ length:4800 }, (_, i) => ((i * 919) % 65536 - 32768) / 32768);
  whole.pcm.set(samples, 31);
  assert(whole.api.analyze(samples.length) > 0);
  let start = 0;
  for (const end of [1, 3, 10, 25, 41, 71, 102, 134, 167, samples.length]) {
    split.pcm.set(samples.subarray(start, end), 31);
    assert(split.api.analyze(end - start) >= 0);
    const history = new Float32Array(31);
    history.set(samples.subarray(Math.max(0, end - 31), end), Math.max(0, 31 - end));
    assert.deepEqual(split.pcm.subarray(0, 31), history);
    start = end;
  }
  assert.deepEqual(split.state, whole.state);
  assert(split.api.reset());
  assert(split.state.every(value => value === 0));
  assert(split.pcm.subarray(0, 31).every(value => value === 0));
});

test('the last window detects an intersample peak in both odd and even blocks', () => {
  for (const leadingSilence of [0, 1]) {
    const { api, pcm, state } = channel();
    const count = leadingSilence + 17;
    for (let i = 0; i < 17; i++) pcm[31 + leadingSilence + i] = i % 4 < 2 ? 0.95 : -0.95;
    pcm[31 + count] = 1234; // Stale data after this block must never contribute.
    api.analyze(count);
    // The original scalar filter first crosses full scale on the seventeenth sample.
    assert.equal(state[4], Math.fround(1.27404));
  }
});

test('empty and oversized meter blocks leave all samples, taps and state unchanged', () => {
  const { api, words, pcm } = channel();
  pcm[31] = 0.75;
  assert(api.analyze(1) > 0);
  const saved = words.slice();
  for (const count of [0, 4801, 0xffffffff]) {
    assert.equal(api.analyze(count), count === 0 ? 0 : -1);
    assert.deepEqual(words, saved);
  }
});
