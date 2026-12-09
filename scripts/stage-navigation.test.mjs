// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cameraGeometry, projection } from '../studio/stage-renderer.mjs';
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

test('changing camera height follows projected Z at off-center targets and tilted angles', () => {
  const capture = { width: 1440, height: 900, trimTop: 16 };
  for (const cut of [{ id: 'tutorial' }, { id: 'showcase' }]) {
    const shot = { focusX: 0.04, focusY: 0.95, panX: 0.13, panY: -0.07, tiltX: 27, tiltY: -34 };
    const position = zoom => cameraGeometry(capture, cut, { ...shot, zoom }).camera;
    const low = position(5), high = position(0.9);
    assert.deepEqual(high.slice(0, 2), low.slice(0, 2));
    assert.ok(high[2] > low[2]);
    for (const yaw of [0, -1.2, 1.7]) {
      const { project } = projection({ ...defaultView, yaw });
      const from = project(low), to = project(high), axis = project([low[0], low[1], low[2] + 1]);
      const dx = to[0] - from[0], dy = to[1] - from[1];
      assert.ok(dy < 0);
      assert.ok(Math.abs(dx * (axis[1] - from[1]) - dy * (axis[0] - from[0])) < 1e-8);
    }
  }
});

test('XY dragging unprojects to the camera height at different stage angles and magnifications', () => {
  for (const [yaw, pitch, zoom] of [[0, 0, 1], [-1, 0.45, 2], [1.4, -0.75, 0.7]]) {
    const { project, pointOnPlane } = projection({ yaw, pitch, zoom, panX: 97, panY: -41 });
    for (const world of [[-1.6, 0.3, 1.8], [0.9, -1.7, 1.2]]) {
      const [x, y] = project(world);
      const hit = pointOnPlane({ x, y }, world[2]);
      assert.ok(hit.every((coordinate, i) => Math.abs(coordinate - world[i]) < 1e-8));
    }
  }
});

test('panning translates the rig and the film crop together on the recording plane', () => {
  const capture = { width: 1440, height: 900 };
  const cut = { id: 'tutorial' };
  const shot = { focusX: 0.1, focusY: 0.9, tiltX: 25, tiltY: -30, zoom: 2 };
  const start = cameraGeometry(capture, cut, shot);
  const end = cameraGeometry(capture, cut, { ...shot, panX: 0.2, panY: -0.3 });
  const delta = end.camera.map((coordinate, i) => coordinate - start.camera[i]);
  assert.ok(delta[0] > 0 && delta[1] > 0);
  assert.equal(delta[2], 0);
  for (const [i, corner] of start.frame.entries()) {
    assert.ok(corner.every((value, axis) => Math.abs(end.frame[i][axis] - value - delta[axis]) < 1e-8));
  }
});
