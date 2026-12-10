// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { validate } from './storyboard.mjs';
import { createCuts, validateCut } from '../studio/composition.mjs';
import { defaultProjectionSurface } from '../studio/projection-surfaces.mjs';
import { applyCutEditorial, sameRecording, withCutEditorial } from '../studio/script-editorial.mjs';
import { uploadVideo, copyScriptVideos, verifyVideos } from '../studio/video-store.mjs';
import { uploadAudio } from '../studio/audio-store.mjs';
import { exportCut } from './export-cut.mjs';
import { inspectProjections, editProjections } from './projection-edits.mjs';

const script = {
  version: 1,
  title: 'Screening room',
  start: '/',
  viewport: { width: 640, height: 360 },
  ready: { role: 'button', name: 'Save' },
  clips: [{ id: 'save', action: 'click', role: 'button', name: 'Save' }],
};
const capture = {
  id: 'source',
  width: 640,
  height: 360,
  duration: 1,
  timeline: [{ id: 'save', start: 0, end: 1, caption: 'Save' }],
};
const video = {
  asset: 'a'.repeat(64) + '.mp4',
  name: 'Screen recording',
  frames: 24,
  inFrame: 2,
  outFrame: 18,
  fadeIn: 0,
  fadeOut: 0,
};

test('linked projections in a saved script restore imported sources on both timeline lanes', () => {
  const cut = createCuts(capture, script).main;
  cut.shots.unshift({ beatId: 'insert', video, caption: 'Desktop' });
  cut.videoLanes = [[{ id: 'overlay', startFrame: 4, video }]];
  cut.projectionSurfaces = ['insert', 'overlay'].map((id) => ({
    ...defaultProjectionSurface(id + '-screen', 4, 8),
    source: { type: 'video', clipId: id },
  }));
  const saved = withCutEditorial(script, { main: cut }, script, capture);
  validate(saved);
  assert.ok(sameRecording(saved, script));
  const restored = createCuts(capture, saved).main;
  validateCut(restored, capture);
  assert.deepEqual(restored, cut);
  assert.deepEqual(applyCutEditorial(script, saved, createCuts(capture, script), capture).main, cut);
  assert.deepEqual(applyCutEditorial(saved, script, { main: cut }, capture).main, createCuts(capture, script).main);
  const base = { cuts: { main: cut }, capture, storyboard: script, exports: { main: 'old.mp4' } };
  const scene = inspectProjections(base, 'main');
  assert.deepEqual(scene.videos.map((clip) => clip.id).sort(), ['insert', 'overlay']);
  const patch = { cut: 'main', expectedRevision: scene.revision, upsert: [{ ...cut.projectionSurfaces[0], x: 0.8 }] };
  const edited = editProjections(base, patch);
  assert.deepEqual(edited.changedCuts, ['main']);
  assert.deepEqual(edited.project.exports, {});
  assert.deepEqual(editProjections(edited.project, patch).changedCuts, []);
  assert.throws(() => editProjections(edited.project, { ...patch, remove: ['overlay-screen'] }), /project changed/);
});

test('a project with only projected desktop video publishes picture and one imported audio track, and packages its media', async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), 'studio-project-video-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const movie = path.join(root, 'desktop.mp4');
  execFileSync('ffmpeg', [
    '-v',
    'error',
    '-f',
    'lavfi',
    '-i',
    'color=c=red:size=160x90:rate=24',
    '-f',
    'lavfi',
    '-i',
    'sine=frequency=440:sample_rate=48000',
    '-t',
    '0.5',
    '-pix_fmt',
    'yuv420p',
    '-c:v',
    'libx264',
    '-c:a',
    'aac',
    movie,
  ]);
  const media = await uploadVideo(createReadStream(movie), root);
  const audio = await uploadAudio(createReadStream(movie), root);
  const asset = { ...video, ...media, inFrame: 0, outFrame: 12 };
  const cut = createCuts().main;
  cut.projectionSurfaces = [
    {
      ...defaultProjectionSurface('left', 0, 12),
      width: 0.34,
      height: 0.5,
      x: 0.24,
      source: { type: 'video', video: asset },
    },
    {
      ...defaultProjectionSurface('right', 0, 12),
      width: 0.34,
      height: 0.5,
      x: 0.76,
      source: { type: 'video', video: asset },
    },
  ];
  cut.audioClips = [
    {
      ...audio,
      id: 'sine',
      name: 'Soundtrack',
      startFrame: 0,
      inFrame: 0,
      outFrame: 12,
      volume: 1,
      fadeIn: 0,
      fadeOut: 0,
    },
  ];
  const saved = withCutEditorial(script, { main: cut });
  const fresh = path.join(root, 'new');
  await copyScriptVideos(saved, root, fresh);
  await verifyVideos(fresh, cut);
  const output = path.join(root, 'show.mp4');
  await exportCut({
    capture: null,
    cut,
    outputPath: output,
    videosDir: path.join(fresh, 'videos'),
    audioDir: path.join(root, 'audio'),
  });
  const streams = JSON.parse(
    execFileSync('ffprobe', [
      '-v',
      'error',
      '-show_entries',
      'stream=codec_name,nb_frames,duration',
      '-of',
      'json',
      output,
    ])
  ).streams;
  assert.equal(streams.find((s) => s.codec_name === 'h264').nb_frames, '12');
  assert.equal(streams.filter((s) => s.codec_name === 'aac').length, 1);
  const rgb = execFileSync('ffmpeg', [
    '-v',
    'error',
    '-i',
    output,
    '-vf',
    'scale=100:50',
    '-frames:v',
    '1',
    '-pix_fmt',
    'rgb24',
    '-f',
    'rawvideo',
    'pipe:1',
  ]);
  for (const x of [24, 76]) {
    const n = (25 * 100 + x) * 3;
    assert.ok(rgb[n] > 200 && rgb[n + 1] < 30 && rgb[n + 2] < 30, 'Projected screen should be red');
  }
  assert.ok(rgb[(25 * 100 + 50) * 3] < 100, 'Gap between the two screens');
  await writeFile(
    path.join(root, 'project.json'),
    JSON.stringify({ storyboard: saved, cuts: { main: cut }, exports: {}, capture: null })
  );
  execFileSync('python3', ['scripts/package-project.py', root, path.join(root, 'p.zip')]);
  const names = execFileSync('unzip', ['-Z1', path.join(root, 'p.zip')], { encoding: 'utf8' }).split('\n');
  assert.equal(names.filter((n) => n === 'project/videos/' + media.asset).length, 1);
});
