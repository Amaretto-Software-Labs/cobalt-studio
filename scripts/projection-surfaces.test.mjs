// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { captureForCut, createCuts, validateCut } from '../studio/composition.mjs';
import { filmDuration, renderVideos } from '../studio/video-clips.mjs';
import { activeProjections, defaultProjectionSurface, projectionPose, validateProjectionSurfaces } from '../studio/projection-surfaces.mjs';
import { projectionInputs, projectionWorldPoint } from '../studio/projection-renderer.mjs';

const size = { width: 1280, height: 720 };
const video = { asset: 'a'.repeat(64) + '.mp4', name: 'Walkthrough', frames: 48, inFrame: 8, outFrame: 24, fadeIn: 4, fadeOut: 2 };

test('projection timing and per-axis keys are evaluated on cut frames', () => {
  const surface = { ...defaultProjectionSurface('hinge', 15, 30), pivotX: 0,
    keyframes: [{ frame: 4, x: 0.6 }, { frame: 10, rotationY: 90 }, { frame: 22, x: 1 }] };
  validateProjectionSurfaces([surface]);
  const pose = projectionPose(surface, 25);
  assert.ok(Math.abs(pose.x - (0.6 + 0.4 / 3)) < 1e-10);
  assert.equal(pose.rotationY, 90);
  assert.deepEqual(projectionWorldPoint(pose, 0, 0.5, size), projectionWorldPoint({ ...pose, rotationY: 0 }, 0, 0.5, size));
  const cut = { projectionSurfaces: [surface] };
  assert.equal(activeProjections(cut, 14 / 24).length, 0);
  assert.equal(activeProjections(cut, 15 / 24).length, 1);
  assert.equal(activeProjections(cut, 45 / 24).length, 0);
  assert.throws(() => validateProjectionSurfaces([{ ...surface, keyframes: [{ frame: 30, x: 0.3 }] }]), /duration/);
});

test('independent and linked video projections follow trims, fades, and timeline time', () => {
  const direct = { ...defaultProjectionSurface('player', 6, 16), source: { type: 'video', video } };
  const linked = { ...defaultProjectionSurface('mirror', 1, 21), source: { type: 'video', clipId: 'original' } };
  const cut = { ...createCuts().main, projectionSurfaces: [direct, linked], videoLanes: [[{ id: 'original', startFrame: 4, video }]] };
  validateCut(cut);
  const capture = captureForCut(null, cut);
  assert.equal(filmDuration(capture, cut), 22 / 24);
  const sample = renderVideos(capture, cut, 8 / 24);
  assert.deepEqual(sample.map(layer => [layer.id, layer.frame, layer.alpha]), [['original', 12, 1], ['projection:player', 10, 0.5]]);
  const image = { width: 1920, height: 1080 };
  const sources = new Map(sample.map(layer => [layer.id, image]));
  assert.deepEqual(projectionInputs(cut, 8 / 24, { videos: sample, videoSources: sources }).map(entry => [entry.surface.id, entry.alpha]),
    [['player', 0.5], ['mirror', 1]]);
  assert.throws(() => validateCut({ ...cut, videoLanes: [] }), /clip is missing/);
});

test('capture crops stay aligned and camera follows the marked projection', () => {
  const screen = { ...defaultProjectionSurface('screen'), source: { type: 'crop', crop: { x: 0.25, y: 0.25, width: 0.5, height: 0.5 } },
    x: 0.7, followCamera: true };
  const offset = { ...defaultProjectionSurface('side'), x: 0.3, z: 0.4 };
  const [focus, side] = projectionInputs({ projectionSurfaces: [screen, offset] }, 0, { source: { width: 1280, height: 720 },
    capture: { width: 640, height: 360 }, shot: { zoom: 1, focusX: 0.7, focusY: 0.5, depthOfField: 1 } });
  assert.deepEqual(focus.region, { x: 320, y: 180, width: 640, height: 360 });
  assert.equal(focus.surface.x, 0.5);
  assert.equal(focus.surface.focusBlur, 0);
  assert.ok(Math.abs(side.surface.x - 0.1) < 1e-10);
  assert.equal(side.surface.focusBlur, 3.2);
});

test('corner pin preserves straight source diagonals and maps each corner exactly', () => {
  const cornerPin = [[0.10, 0.18], [0.98, 0.10], [0.86, 0.82], [0.22, 1]];
  const pose = { ...defaultProjectionSurface('pinned'), cornerPin };
  validateProjectionSurfaces([pose]);
  const point = (u, v) => projectionWorldPoint(pose, u, v, size);
  const [a, b, c] = [point(0, 0), point(0.5, 0.5), point(1, 1)];
  assert.ok(Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) < 1e-8);
  for (const [index, [u, v]] of [[0, 0], [1, 0], [1, 1], [0, 1]].entries()) {
    const expected = projectionWorldPoint({ ...pose, cornerPin: undefined }, ...cornerPin[index], size);
    assert.ok(point(u, v).every((value, i) => Math.abs(value - expected[i]) < 1e-8));
  }
  assert.throws(() => validateProjectionSurfaces([{ ...pose, cornerPin: [cornerPin[0], cornerPin[2], cornerPin[1], cornerPin[3]] }]), /convex/);
});

test('pull focus eases between surfaces while the camera tracks movement independently', () => {
  const near = { ...defaultProjectionSurface('near', 0, 25), x: 0.2, z: 0.5, followCamera: true,
    keyframes: [{ frame: 24, x: 0.85 }] };
  const far = { ...defaultProjectionSurface('far', 0, 25), x: 0.65, z: -0.5 };
  const projectionCamera = { depthOfField: 1, focusKeys: [{ frame: 0, surfaceId: 'near' }, { frame: 24, surfaceId: 'far' }] };
  const cut = { projectionSurfaces: [near, far], projectionCamera };
  validateProjectionSurfaces(cut.projectionSurfaces, undefined, cut.projectionCamera);
  const inputs = { source: size, capture: size, size, shot: { zoom: 1, focusX: 0.5, focusY: 0.5 } };
  const pose = frame => projectionInputs(cut, frame / 24, inputs).map(entry => entry.surface);
  const atStart = pose(0), midpoint = pose(12), atEnd = pose(24);
  assert.deepEqual(atStart.map(surface => surface.focusBlur), [0, 8]);
  assert.deepEqual(midpoint.map(surface => surface.focusBlur), [4, 4]);
  assert.deepEqual(atEnd.map(surface => surface.focusBlur), [8, 0]);
  assert.deepEqual([atStart[0].x, midpoint[0].x, atEnd[0].x], [0.5, 0.5, 0.5]);
  assert.ok(atStart[1].x > midpoint[1].x && midpoint[1].x > atEnd[1].x);
});

test('exported pull focus moves fine texture detail between video projections', async t => {
  const { execFileSync } = await import('node:child_process');
  const { mkdtemp, rm } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const path = await import('node:path');
  const { exportCut } = await import('./export-cut.mjs');
  const directory = await mkdtemp(path.join(tmpdir(), 'studio-projection-focus-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const source = { ...video, name: 'Focus chart', frames: 9, inFrame: 0, outFrame: 9, fadeIn: 0, fadeOut: 0 };
  execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', "nullsrc=size=640x360:rate=24,geq=lum='if(lt(mod(X,12),6),235,25)':cb=128:cr=128",
    '-frames:v', '9', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', path.join(directory, source.asset)]);
  const surface = { width: 0.3, height: 0.3, source: { type: 'video', video: source }, castShadow: false };
  const cut = { ...createCuts().main, backgroundColor: '#171717',
    projectionLight: { x: 0.25, y: 0.25, z: 2, intensity: 0 },
    projectionSurfaces: [{ ...defaultProjectionSurface('near', 0, 9), ...surface, x: 0.27, z: 0.85 },
      { ...defaultProjectionSurface('far', 0, 9), ...surface, x: 0.73, z: -0.5 }],
    projectionCamera: { depthOfField: 1, focusKeys: [{ frame: 0, surfaceId: 'near' }, { frame: 8, surfaceId: 'far' }] } };
  const outputPath = path.join(directory, 'focus.mp4');
  await exportCut({ cut, outputPath, videosDir: directory });
  function contrast(x, frame) {
    const clip = execFileSync('ffmpeg', ['-v', 'error', '-i', outputPath, '-vf',
      `select=eq(n\\,${frame}),format=gray,crop=60:1:${x}:360`, '-frames:v', '1', '-pix_fmt', 'gray', '-f', 'rawvideo', '-']);
    const average = clip.reduce((sum, value) => sum + value, 0) / clip.length;
    return Math.sqrt(clip.reduce((sum, value) => sum + (value - average) ** 2, 0) / clip.length);
  }
  const near = [0, 4, 8].map(frame => contrast(330, frame));
  const far = [0, 4, 8].map(frame => contrast(895, frame));
  assert.ok(near[0] > near[1] && near[1] > near[2], `Near detail should fall through the focus pull. Measured ${near}.`);
  assert.ok(far[0] < far[1] && far[1] < far[2], `Far detail should rise through the focus pull. Measured ${far}.`);
  assert.ok(near[0] - near[2] > 30 && far[2] - far[0] > 30);
});
