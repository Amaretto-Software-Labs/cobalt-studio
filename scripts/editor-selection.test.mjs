// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveSelection, timelineSelection } from '../studio/timeline-selection.js';
import { changeSurface, changeSurfaceKey } from '../studio/surface-edits.mjs';
import { MAX_SURFACE_KEYS } from '../studio/projection-surfaces.mjs';

test('timeline selection switches inspectors even when tracks share an id', () => {
  const item = { id: 'same', startFrame: 0, durationFrames: 24 };
  const timeline = [{ id: 'clip', start: 0, end: 1 }];
  const cut = { titles: [item], projectionSurfaces: [item], shots: [{ beatId: 'clip', effects: [item] }] };
  let active;
  const playback = { time: .4, pause() {}, seek() {} };
  const layout = { panels: { inspector: { open: true, tab: 'Inspector' } } };
  const controls = timelineSelection(layout, playback, timeline, (kind, id) => {
    active = resolveSelection(cut, timeline, playback.time, { kind, id });
  });
  controls.selectTitle(item);
  assert.equal(active.title, item);
  controls.selectCaption(timeline[0]);
  assert.equal(active.captionSelection.beatId, 'clip');
  assert.ok(!active.title);
  controls.inspect('surface', item.id);
  assert.equal(active.surface, item);
  assert.ok(!active.captionSelection);
  controls.selectEffect(timeline[0], item);
  assert.equal(active.effect, item);
  assert.ok(!active.surface);
});

test('moving and deleting a surface preserves independent focus keys and detaches children', () => {
  const parent = { id: 'panel', startFrame: 10, durationFrames: 20, source: { type: 'capture' } };
  const child = { id: 'child', parentSurfaceId: parent.id };
  const keys = [{ frame: 12, surfaceId: 'panel' }, { frame: 20, surfaceId: 'child' }];
  const cut = { projectionSurfaces: [parent, child], projectionCamera: { focusKeys: keys } };
  const { updated } = changeSurface(cut, parent, { startFrame: 25 });
  assert.deepEqual(updated.projectionCamera.focusKeys, [keys[1], { frame: 27, surfaceId: 'panel' }]);
  const removed = changeSurface(updated, updated.projectionSurfaces[0], null).updated;
  assert.deepEqual(removed.projectionCamera.focusKeys, [keys[1]]);
  assert.equal(removed.projectionSurfaces[0].parentSurfaceId, undefined);
  assert.equal(child.parentSurfaceId, 'panel');
  assert.equal(keys[0].frame, 12);
});

test('editing at the surface key limit allows updating an existing frame only', () => {
  const keyframes = Array.from({ length: MAX_SURFACE_KEYS }, (_, frame) => ({ frame, x: .5 }));
  assert.equal(changeSurfaceKey({ keyframes }, MAX_SURFACE_KEYS, { y: .2 }), undefined);
  const updated = changeSurfaceKey({ keyframes }, 10, { y: .2 });
  assert.deepEqual(updated.keyframes[10], { frame: 10, x: .5, y: .2 });
  assert.equal(updated.keyframes.length, MAX_SURFACE_KEYS);
});
