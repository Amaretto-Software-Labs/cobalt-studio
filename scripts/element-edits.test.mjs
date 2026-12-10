// SPDX-License-Identifier: MIT
import test from 'node:test';
import assert from 'node:assert/strict';
import { applyElementEdits, elementRevision, previewElementFrames } from './element-edits.mjs';
import { discoverElements, elementPromptCatalog } from '../studio/element-catalog.mjs';
import { createCuts, validateCut } from '../studio/composition.mjs';
import { applyCutEditorial, sameRecording, withCutEditorial } from '../studio/script-editorial.mjs';
import { validate } from './storyboard.mjs';

const element = (id, label) => ({ id, label, x: 0.1, y: 0.2, width: 0.15, height: 0.1 });
const animation = { id: 'second-reply-entrance', target: 'assistant-reply-2', preset: 'slide-up', startFrame: 8, durationFrames: 32 };
const storyboard = {
  version: 1, title: 'Assistant', start: '/', viewport: { width: 1280, height: 720 },
  ready: { role: 'heading', name: 'Ready' },
  clips: [{ id: 'reply-one', action: 'expectText', text: 'First reply' }, { id: 'reply-two', action: 'expectText', text: 'Second reply' }],
  cuts: { main: { title: 'Main' }, social: { title: 'Social' } },
};
const capture = {
  id: 'source', uiReplaySha256: 'present', width: 1280, height: 720, duration: 4,
  timeline: [
    { id: 'reply-one', start: 0, end: 2, caption: 'First reply', elements: [element('assistant-reply-1', 'Assistant reply 1')] },
    { id: 'reply-two', start: 2, end: 4, caption: 'Second reply', elements: [element('assistant-reply-1', 'Assistant reply 1'), element('assistant-reply-2', 'Assistant reply 2')] },
  ],
};
const edit = { cut: 'main', clip: 'reply-two', upsert: [animation] };

function project() {
  return { storyboard, capture, cuts: createCuts(capture, storyboard), exports: { main: 'main.mp4', social: 'social.mp4' } };
}

test('scoped element search identifies only the requested reply', () => {
  const found = discoverElements(project(), { clip: 'reply-two', query: 'REPLY 2' });
  assert.equal(found.cut, 'main');
  assert.equal(found.clips.length, 1);
  assert.equal(found.clips[0].durationFrames, 48);
  assert.deepEqual(found.clips[0].elements.map(item => item.id), ['assistant-reply-2']);
  assert.throws(() => discoverElements(project(), { clip: 'absent' }), /Unknown recorded clip/);
});

test('batch edits preserve unrelated shots and cuts, reject stale writes and retry idempotently', () => {
  const before = project();
  before.cuts.main.shots[1].zoom = 2;
  const expectedRevision = elementRevision(before);
  const edited = applyElementEdits(before, [edit], { expectedRevision });
  assert.deepEqual(edited.changedCuts, ['main']);
  assert.equal(edited.project.capture, capture);
  assert.equal(edited.project.cuts.social, before.cuts.social);
  assert.deepEqual(edited.project.cuts.main.shots[0], before.cuts.main.shots[0]);
  assert.equal(edited.project.cuts.main.shots[1].zoom, 2);
  assert.deepEqual(edited.project.cuts.main.shots[1].elementAnimations, [animation]);
  assert.deepEqual(edited.project.exports, { social: 'social.mp4' });
  assert.deepEqual(applyElementEdits(edited.project, [edit], { expectedRevision }).changedCuts, []);
  assert.throws(() => applyElementEdits(edited.project, [{ ...edit, remove: [animation.id], upsert: [] }], { expectedRevision }),
    { code: 'stale_project' });
  assert.throws(() => applyElementEdits(before, [edit, { ...edit, clip: 'reply-one' }]), /was not captured in this clip/);
  assert.equal(before.cuts.main.shots[1].elementAnimations, undefined);
  assert.throws(() => applyElementEdits(before, [{ ...edit, upsert: null }]), /at most 100/);
});

test('element animations round-trip through storyboard as per-clip editorial changes', async () => {
  const before = project();
  const { project: edited } = applyElementEdits(before, [edit]);
  const script = withCutEditorial(storyboard, edited.cuts, storyboard, capture);
  validate(script);
  assert.deepEqual(script.cuts.main.beatElementAnimations, { 'reply-two': [animation] });
  assert.equal(sameRecording(storyboard, script), true);
  const cuts = createCuts(capture, script);
  assert.deepEqual(cuts.main.shots[1].elementAnimations, [animation]);
  assert.doesNotThrow(() => validateCut(cuts.main, capture));
  assert.throws(() => validateCut(cuts.main, { ...capture, uiReplaySha256: undefined }), /editable UI recording/);
  assert.deepEqual(applyCutEditorial(storyboard, script, before.cuts, capture).main.shots[1].elementAnimations, [animation]);
  assert.equal(applyCutEditorial(script, storyboard, cuts, capture).main.shots[1].elementAnimations, undefined);
  script.cuts.main.beatElementAnimations['other-clip'] = [animation];
  assert.throws(() => validate(script), /Unknown clip ID/);
  await assert.rejects(previewElementFrames('/unused', edited, 'main', 'reply-two', [48]), /0 and 47/);
});


test('new animations must fit their clip and existing animations survive a later trim', () => {
  const fortyFrames = project();
  const shot = fortyFrames.cuts.main.shots[1];
  shot.durationSeconds = 40 / 24;
  const badStart = { ...animation, startFrame: 1000000 };
  const overflow = { ...animation, startFrame: 39, durationFrames: 2 };
  for (const candidate of [badStart, overflow]) {
    assert.throws(() => applyElementEdits(fortyFrames, [{ ...edit, upsert: [candidate] }]), /clip has 40 frames/);
    const draft = structuredClone(storyboard);
    draft.cuts.main.beatElementAnimations = { 'reply-two': [candidate] };
    assert.throws(() => applyCutEditorial(storyboard, draft, fortyFrames.cuts, capture), /clip has 40 frames/);
  }
  const invalidScript = structuredClone(storyboard);
  invalidScript.cuts.main.beatElementAnimations = { 'reply-two': [badStart] };
  assert.throws(() => createCuts(capture, invalidScript), /clip has 48 frames/);
  const { project: edited } = applyElementEdits(fortyFrames, [edit]);
  edited.cuts.main.shots[1].durationSeconds = 16 / 24;
  assert.doesNotThrow(() => validateCut(edited.cuts.main, capture));
  assert.deepEqual(applyElementEdits(edited, [edit]).changedCuts, []);
  assert.deepEqual(applyElementEdits(edited, [{ ...edit, upsert: [{ ...animation, preset: 'fade-in' }] }])
    .project.cuts.main.shots[1].elementAnimations[0], { ...animation, preset: 'fade-in' });
});

test('Lift and Explode preserve ordered targets and phase timing through cut and storyboard edits', () => {
  const before = project();
  const targets = ['assistant-reply-2', 'assistant-reply-1'];
  const lift = { id: 'lift-reply', preset: 'lift', targets: targets.slice(0, 1), depth: 0.6,
    startFrame: 0, durationFrames: 8, liftFrames: 2, returnFrames: 2 };
  const explode = { id: 'explode-replies', preset: 'explode', targets, depth: 0.8,
    startFrame: 8, durationFrames: 32, liftFrames: 8, returnFrames: 8 };
  const upsert = [lift, explode];
  const editDepth = { ...edit, upsert };
  const { project: edited } = applyElementEdits(before, [editDepth]);
  assert.equal(edited.capture, before.capture);
  assert.equal(edited.cuts.social, before.cuts.social);
  assert.deepEqual(discoverElements(edited, { clip: edit.clip }).clips[0].animations, upsert);
  const script = withCutEditorial(storyboard, edited.cuts, storyboard, capture);
  validate(script);
  assert.equal(sameRecording(storyboard, script), true);
  assert.deepEqual(createCuts(capture, script).main.shots[1].elementAnimations, upsert);
  assert.deepEqual(applyCutEditorial(storyboard, script, before.cuts, capture).main.shots[1].elementAnimations, upsert);
  for (const [invalid, error] of [
    [{ targets: targets.slice(0, 1) }, /Explode requires/],
    [{ targets: [targets[0], targets[0]] }, /distinct captured element IDs/],
    [{ targets: [targets[0], 'missing'] }, /was not captured/],
    [{ depth: 1.1 }, /depth must be/],
    [{ liftFrames: 25 }, /fit inside the animation duration/],
    [{ startFrame: 17 }, /clip has 48 frames/],
  ]) assert.throws(() => applyElementEdits(before, [{ ...editDepth, upsert: [{ ...explode, ...invalid }] }]), error);
});

test('agent catalog reuses target names and prioritizes relevant items in oversized takes', () => {
  const repeated = { id: 'assistant-reply-2', label: 'Assistant reply 2', firstFrame: 4, lastFrame: 20 };
  const clips = Array.from({ length: 20 }, (_, index) => ({ id: `clip-${index}`, durationFrames: 32, actionFrame: 2,
    elements: Array.from({ length: 24 }, (_, i) => ({ id: `item-${index}-${i}`, label: `Item ${index} ${i}` })) }));
  clips[18].elements.push(repeated);
  clips[19].elements.push(repeated);
  const catalog = elementPromptCatalog({ clips }, 'Animate the assistant reply');
  assert.equal(catalog.names.length, 256);
  assert.equal(catalog.truncated, true);
  assert.deepEqual(catalog.names[0], [repeated.id, repeated.label]);
  assert.deepEqual(catalog.clips.at(-2).targets[0], [0, 4, 20]);
  assert.deepEqual(catalog.clips.at(-1).targets[0], [0, 4, 20]);
});
