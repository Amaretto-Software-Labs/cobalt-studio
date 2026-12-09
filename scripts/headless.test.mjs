// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { chromium } from '@playwright/test';
import { headless } from './headless.mjs';
import { previewStartUrl } from './record-preview.mjs';
import { openProject } from '../studio/project-store.mjs';

test('managed capture uses the selected page and saves an editable project with native segment timing', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'studio-preview-test-'));
  t.after(() => rm(root, { force: true, recursive: true }));
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
  await page.route('http://preview.test/**', route => route.fulfill({ contentType: 'text/html',
    body: '<button onclick="this.textContent=\'Saved\'">Save</button>' }));
  const previewRoot = 'http://preview.test/api/previews/chosen-preview/content/';
  await page.goto(previewRoot + 'previous');
  const script = path.join(root, 'story.json');
  const plan = { version: 1, title: 'Save', cuts: { release: { title: 'Release notes', format: 'webm', aspectRatio: '9:16', outputHeight: 1080 } }, start: '/', viewport: { width: 1280, height: 720 },
    ready: { role: 'button', name: 'Save' }, clips: [
      { id: 'click', action: 'click', role: 'button', name: 'Save', caption: '', hold: 0 },
      { id: 'check', action: 'expectText', text: 'Saved', caption: 'Saved <on screen>', hold: 0 },
    ] };
  await writeFile(script, JSON.stringify(plan));
  const source = path.join(root, 'native.mp4'), nativeVtt = path.join(root, 'native.vtt');
  execFileSync('ffmpeg', ['-nostdin', '-v', 'error', '-f', 'lavfi', '-i', 'color=size=640x360:rate=24',
    '-t', '1', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', source]);
  const cues = 'WEBVTT\n\n00:00:00.010 --> 00:00:00.500\nclick\n\n00:00:00.520 --> 00:00:01.000\ncheck\n';
  await writeFile(nativeVtt, cues);
  let disconnects = 0;
  const session = {
    page, step: async (id, callback) => callback(page),
    run: async (callback, options) => {
      assert.equal(options.record, true);
      await callback(page);
      return { execution: { status: 'passed' }, recording: { status: 'ready', value: { path: source, captionsPath: nativeVtt } } };
    },
    disconnect: async () => { disconnects++; },
  };
  const connectPreview = async options => {
    assert.equal(options.previewId, 'chosen-preview');
    assert.equal(options.recording, true);
    return session;
  };
  const dir = path.join(root, 'new-project');
  const args = [script, dir, '--preview-id', 'chosen-preview', '--cut', 'release'];
  const result = await headless(args, { connectPreview });
  assert.equal(page.url(), previewRoot);
  assert.equal(await page.getByText('Saved').count(), 1);
  assert.equal(disconnects, 1);
  assert.match(result.film, /release-headless\.webm$/);
  const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0',
    '-show_entries', 'stream=codec_name,width,height', '-of', 'json', result.film]));
  assert.deepEqual(probe.streams[0], { codec_name: 'vp9', width: 1080, height: 1920 });
  const reopened = await openProject(dir);
  assert.deepEqual(reopened.storyboard.viewport, { width: 640, height: 360 });
  assert.deepEqual(reopened.capture.timeline.map(b => [b.id, b.start, b.end, b.caption]),
    [['click', 0.01, 0.5, ''], ['check', 0.52, 1, 'Saved <on screen>']]);
  assert.ok(reopened.capture.timeline[0].target.width > 0);
  assert.match(await readFile(result.captions, 'utf8'), /Saved &lt;on screen&gt;/);
  assert.doesNotMatch(await readFile(result.captions, 'utf8'), /click/);
  await assert.rejects(() => headless(args, { connectPreview }), { code: 'EEXIST' });
  assert.equal(disconnects, 1);
  await page.reload();
  await writeFile(nativeVtt, cues.replace('\ncheck\n', '\nwrong\n'));
  await assert.rejects(() => headless([script, path.join(root, 'broken'), '--preview-id', 'chosen-preview', '--capture-only'],
    { connectPreview }), /Invalid Enclave recording segment/);
  assert.equal(disconnects, 2);
});

test('headless help and invalid invocations work without a task browser or editor', async () => {
  assert.match(await headless(['--help']), /--capture-only/);
  await assert.rejects(() => headless([]), /Usage:/);
  await assert.rejects(() => headless(['script', 'output', '--cut', '../other']), /Invalid --cut/);
  await assert.rejects(() => headless(['script', 'output', '--preview-id', ' ']), /requires a preview ID/);
});

test('storyboard routes stay within the mounted app and also work on dedicated hosts', () => {
  const origin = 'https://preview.example';
  for (const mount of ['/api/previews/abc/content', '/api/previews/abc/proxy', '']) {
    assert.equal(previewStartUrl(origin + mount + '/previous?old=1', '/settings?tab=team#people', 'abc'),
      origin + mount + '/settings?tab=team#people');
  }
  assert.throws(() => previewStartUrl(origin, '//other.example', 'abc'), /selected preview origin/);
});
