import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { openProject } from '../studio/project-store.mjs';
import { validate } from './storyboard.mjs';

const run = promisify(execFile);

test('portable project includes the selected target, library and current media only', async t => {
  const temp = await mkdtemp(path.join(tmpdir(), 'portable-studio-'));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const project = path.join(temp, 'project');
  await openProject(project, 'examples/style-title.json');
  await mkdir(path.join(project, 'takes/unused'), {recursive: true});
  await writeFile(path.join(project, 'takes/unused/old.txt'), 'old');
  const stage = path.join(temp, 'stage');
  await mkdir(stage);
  await writeFile(path.join(stage, 'index.html'), '<h1>Test app</h1>');
  await writeFile(path.join(stage, '.env'), 'excluded');
  const output = path.join(temp, 'project.zip');
  const args = ['scripts/package-project.py', project, output, '--stage', stage, '--library', 'examples', '--default-script', 'timeline-title.json'];
  await run('python3', args);
  await assert.rejects(run('python3', args), /File exists/);
  const {stdout} = await run('python3', ['-c', 'import sys,zipfile,json; z=zipfile.ZipFile(sys.argv[1]); print(json.dumps(z.namelist())); z.extractall(sys.argv[2])', output, path.join(temp, 'opened')]);
  const entries = JSON.parse(stdout);
  for (const file of ['project/project.json', 'LICENSE', 'licenses/LICENSE-Radiant.txt', 'package-lock.json',
    'studio/main.jsx', 'docs/studio-scenes.md', 'studio/meter-kernel.mjs', 'scripts/meter.rime', 'scripts/export-cut.mjs', 'scripts/portable.mjs', 'stage/index.html', 'library/starter.json']) assert.ok(entries.includes(file), file);
  assert.ok(!entries.includes('stage/.env'));
  assert.ok(!entries.some(entry => entry.includes('unused')));
  const starter = await readFile(path.join(temp, 'opened/library/starter.json'));
  assert.deepEqual(starter, await readFile('examples/timeline-title.json'));
  const archived = JSON.parse(await readFile(path.join(temp, 'opened/project/project.json'), 'utf8'));
  validate(archived.storyboard);
  validate(JSON.parse(starter));
  for (const entry of entries.filter(name => /^library\/(?!samples\.json$).+\.json$/.test(name))) {
    validate(JSON.parse(await readFile(path.join(temp, 'opened', entry), 'utf8')));
  }
});
