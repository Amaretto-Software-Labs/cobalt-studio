import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);

test('capture an independently running app across a document navigation', async t => {
  const dir = await mkdtemp(path.join(tmpdir(), 'studio-app-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const pages = {
    '/start': '<h1>Draft</h1><a href="/finished">Finish</a>',
    '/finished': '<h1>Finished</h1>',
  };
  const server = createServer((req, res) => {
    res.writeHead(pages[req.url] ? 200 : 404, { 'Content-Type': 'text/html' });
    res.end(pages[req.url]);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const script = path.join(dir, 'story.json');
  await writeFile(script, JSON.stringify({
    version: 1, title: 'Finish a draft', viewport: { width: 640, height: 360 },
    start: '/start', ready: { role: 'heading', name: 'Draft' },
    beats: [
      { action: 'click', role: 'link', name: 'Finish' },
      { action: 'expect', role: 'heading', name: 'Finished' },
    ],
  }));
  const take = path.join(dir, 'take');
  await run(process.execPath, ['scripts/record.mjs', script, take], {
    env: { ...process.env, STUDIO_STAGE_DIR: '', STUDIO_CAPTURE_MODE: 'dom',
      STUDIO_APP_URL: 'http://127.0.0.1:' + server.address().port },
    timeout: 30000,
  });
  const result = JSON.parse(await readFile(path.join(take, 'manifest.json'), 'utf8'));
  assert.equal(result.target, 'app');
  assert.equal(result.uiReplaySha256, undefined);
  assert.equal(result.timeline.at(-1).caption, 'Finished');
});
