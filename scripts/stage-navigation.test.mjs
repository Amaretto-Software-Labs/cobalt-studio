// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultView, moveCamera, moveView, zoomBy } from '../studio/stage-navigation.mjs';

test('orbit, pan and zoom stay within the editable shot and viewport ranges', () => {
  const shot = { tiltX: 0, tiltY: 0, focusX: 0.5, focusY: 0.5 };
  assert.deepEqual(moveCamera(shot, 'orbit', 2, -2), { tiltX: -55, tiltY: 55 });
  assert.deepEqual(moveCamera(shot, 'pan', -2, 2), { focusX: 0, focusY: 1 });
  assert.deepEqual(moveView(defaultView, 'pan', 2, -2), { ...defaultView, panX: 500, panY: -281 });
  assert.equal(zoomBy(1, 0.01, true), 0.65);
  assert.equal(zoomBy(1, 10, true), 10);
  assert.equal(zoomBy(1, 20, true), 16);
  assert.equal(zoomBy(1, 0.01, false), 0.5);
  assert.equal(zoomBy(1, 10, false), 2.5);
});
