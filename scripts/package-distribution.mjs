// SPDX-License-Identifier: MIT
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';

const [out, release, engine] = process.argv.slice(2);
if (!out || !/^[a-f0-9]{40}$/.test(release) ||
    !/^ghcr\.io\/amaretto-software-labs\/cobalt-studio-engine@sha256:[a-f0-9]{64}$/.test(engine)) {
  throw new Error('Usage: package-distribution OUTPUT_DIR GIT_SHA ENGINE_IMAGE@sha256:DIGEST');
}
await mkdir(out, { recursive: true });
const staging = await mkdtemp(join(tmpdir(), 'studio-release-'));
async function pack(name, entries) {
  const dir = join(staging, name);
  await mkdir(dir);
  for (const [source, dest] of entries) await cp(source, join(dir, dest), { recursive: true });
  const file = name + '.tar.gz';
  execFileSync('tar', ['-czf', resolve(out, file), '-C', dir, '.']);
  const sha256 = createHash('sha256').update(await readFile(join(out, file))).digest('hex');
  return { file, sha256 };
}
try {
  const editor = await pack('studio-editor', [['dist/embedded','embedded'],['LICENSE','LICENSE'],['licenses','licenses']]);
  const skill = await pack('studio-skill', [['.agents/skills/author-demo-storyboard','author-demo-storyboard'],['LICENSE','LICENSE']]);
  await writeFile(join(out, 'studio-release.json'), JSON.stringify({ release, hostContract: 1, projectFormat: 1, editor, skill, engine }, null, 2) + '\n');
} finally { await rm(staging, { recursive: true, force: true }); }
