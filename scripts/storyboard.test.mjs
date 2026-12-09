import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCuts } from '../studio/composition.mjs';
import { defaultTextStyle } from '../studio/text-layers.mjs';
import { validate } from './storyboard.mjs';
import { applyCutEditorial, sameRecording, withCutEditorial } from '../studio/script-editorial.mjs';

const gradient = defaultTextStyle('gradient');
const glow = defaultTextStyle('glow');
const title = { id: 'opening', text: 'Start here', startFrame: 0, durationFrames: 24,
  lane: 0, x: 0.5, y: 0.45, align: 'center', style: gradient };
const storyboard = {
  version: 1, title: 'Test', start: '/', viewport: { width: 1280, height: 720 },
  ready: { role: 'heading', name: 'Ready' },
  clips: [{ action: 'expect', role: 'heading', name: 'Ready', captionStyle: glow }],
  cuts: { tutorial: { title: 'Tutorial' }, showcase: { title: 'Showcase', cameraStyle: 'angled', titles: [title], captionStyle: gradient, subtitles: true, pictureStartFrame: 24,
    beatCaptions: { 'beat-1': 'Showcase caption' }, beatCaptionStyles: { 'beat-1': null } } },
};
const capture = { width: 1280, height: 720, duration: 2,
  timeline: [{ id: 'beat-1', start: 0, end: 2, caption: 'Start here' }] };

test('storyboards require the canonical clips array', () => {
  const { clips, ...withoutClips } = storyboard;
  assert.throws(() => validate({ ...withoutClips, beats: clips }), /1–100 clips/);
  assert.throws(() => validate({ ...storyboard, beats: clips }), /1–100 clips/);
});

test('storyboards validate and load a cut title, cut caption style and per-clip caption style', () => {
  validate(storyboard);
  const cuts = createCuts(capture, storyboard);
  assert.deepEqual(cuts.showcase.titles, [title]);
  assert.deepEqual(createCuts(null, storyboard).showcase.titles, [title]);
  assert.notEqual(cuts.showcase.titles[0].style, title.style);
  assert.deepEqual(cuts.showcase.captionStyle, gradient);
  assert.equal(cuts.showcase.subtitles, true);
  assert.equal(cuts.showcase.pictureStartFrame, 24);
  assert.equal(cuts.showcase.shots[0].captionStyle, undefined);
  assert.equal(cuts.showcase.shots[0].caption, 'Showcase caption');
  assert.equal(cuts.tutorial.shots[0].caption, 'Start here');
  assert.deepEqual(cuts.tutorial.shots[0].captionStyle, glow);
  assert.equal(cuts.tutorial.titles, undefined);
  const invalid = structuredClone(storyboard);
  invalid.cuts.showcase.beatCaptionStyles.missing = glow;
  assert.throws(() => validate(invalid), /Unknown clip ID/);
  invalid.cuts.showcase.beatCaptionStyles = {};
  invalid.cuts.showcase.beatCaptions = { 'beat-1': 'x'.repeat(301) };
  assert.throws(() => validate(invalid), /Invalid cut caption/);
  delete invalid.cuts.showcase.beatCaptions;
  invalid.cuts.showcase.titles[0].style.speed = -1;
  assert.throws(() => validate(invalid), /Invalid text style/);
});

test('title revisions use manual edits as their base and preserve unrelated cut state', () => {
  const cuts = createCuts(capture, storyboard);
  const shot = { ...cuts.showcase.shots[0], zoom: 2.5, captionStyle: glow };
  cuts.showcase = { ...cuts.showcase, shots: [shot], outputHeight: 2160,
    titles: [{ ...title, x: 0.72, text: 'Set by hand' }] };
  const draft = withCutEditorial(storyboard, cuts);
  assert.equal(draft.cuts.showcase.titles[0].text, 'Set by hand');
  const revision = structuredClone(draft);
  revision.cuts.showcase.titles[0].style.entranceFrames = 24;
  validate(revision);
  assert.equal(sameRecording(revision, draft), true);
  const edits = applyCutEditorial(draft, revision, cuts);
  assert.deepEqual(Object.keys(edits), ['showcase']);
  assert.equal(edits.showcase.shots[0], shot);
  assert.equal(edits.showcase.outputHeight, 2160);
  assert.equal(edits.showcase.titles[0].x, 0.72);
  assert.equal(edits.showcase.titles[0].style.entranceFrames, 24);
  assert.equal(sameRecording({ ...revision, start: '/another-page' }, draft), false);
});

test('Radiant fills and backgrounds can be applied and removed on an existing take', () => {
  const script = structuredClone(storyboard);
  const background = { preset: 'radiant-feedback-loop', intensity: .4, speed: 0 };
  script.cuts.showcase.backgroundShader = background;
  script.cuts.showcase.titles[0].style.preset = 'radiant-gilt-thread';
  validate(script);
  assert.equal(sameRecording(script, storyboard), true);
  const cuts = createCuts(capture, script);
  assert.deepEqual(cuts.showcase.backgroundShader, background);
  assert.deepEqual(withCutEditorial(script, cuts).cuts.showcase.backgroundShader, background);
  assert.equal(applyCutEditorial(script, storyboard, cuts).showcase.backgroundShader, undefined);
  script.cuts.showcase.backgroundShader = { ...background, preset: 'unknown' };
  assert.throws(() => validate(script), /Invalid Radiant/);
});
