import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { proposeScript } from './script-agent.mjs';

test('Claude receives the storyboard through stdin, returns a validated revision, and cannot choose a host command', async t => {
  const temp = await mkdtemp(path.join(tmpdir(), 'studio-cli-test-'));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const previous = process.env.PATH;
  process.env.PATH = temp + path.delimiter + previous;
  t.after(() => { process.env.PATH = previous; });
  const executable = path.join(temp, 'claude');
  const storyboard = JSON.parse(await readFile(new URL('../examples/style-title.json', import.meta.url)));
  const request = { provider: 'claude', instruction: 'Rename the film', storyboard };
  await writeFile(executable, `#!/usr/bin/env node
const args = process.argv.slice(2);
if (args[args.indexOf('--tools') + 1] !== '' || !args.includes('--strict-mcp-config')) process.exit(1);
let prompt = '';
process.stdin.on('data', chunk => prompt += chunk);
process.stdin.on('end', () => {
  const { storyboard, instruction } = JSON.parse(prompt.split('\\n\\n').at(-1));
  process.stdout.write(JSON.stringify({ summary: instruction, storyboard: { ...storyboard, title: 'New title' } }));
});`, { mode: 0o755 });
  const result = await proposeScript(request);
  assert.equal(result.storyboard.title, 'New title');
  assert.equal(result.summary, request.instruction);
  await writeFile(executable, '#!/bin/sh\necho invalid\n');
  await assert.rejects(proposeScript(request), /Claude Code returned an invalid script revision/);
  for (const stream of ['stdout', 'stderr']) {
    await writeFile(executable, `#!/usr/bin/env node\nprocess.${stream}.write('Failed to authenticate: OAuth session expired and could not be refreshed'); process.exitCode = 1;\n`);
    await assert.rejects(proposeScript(request), /sign-in expired.*claude auth login/);
  }
  await writeFile(executable, "#!/bin/sh\necho error: unknown option --safe-mode >&2\nexit 1\n");
  await assert.rejects(proposeScript(request), /does not support --safe-mode/);
  await assert.rejects(proposeScript({ ...request, provider: '/bin/sh' }), /Choose Codex or Claude Code/);
});
