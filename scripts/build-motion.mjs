// SPDX-License-Identifier: MIT
// Build only Studio-owned kernels. A project can never specify code or a backend.
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import path from 'node:path';

const temp = await mkdtemp(path.join(tmpdir(), 'studio-motion-'));
async function build(name, layout) {
  const input = fileURLToPath(new URL('./'+name+'.rime', import.meta.url));
  const destination = new URL('../studio/'+name+'-kernel.mjs', import.meta.url);
  const output = path.join(temp,name+'.mjs');
  const cmd = process.env.RIMEC || 'rimec';
  const args = ['build', input, '--profile', 'canvas', '--target', 'javascript-es2022', '-o', output];
  const guard = process.env.STUDIO_COMMAND_GUARD;
  execFileSync(guard || cmd, guard ? ['--', cmd, ...args] : args,
    { cwd: process.env.RIME_HOME, stdio: 'inherit' });
  const { buffers } = JSON.parse(await readFile(output + '.json', 'utf8'));
  let result = '// Generated from scripts/'+name+'.rime using scripts/build-motion.mjs.\n' + await readFile(output, 'utf8');
  for (const [id,words,symbol] of layout) {
    const buffer = buffers.find(b=>b.name===id);
    if (buffer?.element!=='f32' || buffer.words!==words) throw new Error('Unexpected buffer layout for '+id);
    result += '\nexport const '+symbol+' = '+buffer.offset_words*4+';\n';
  }
  if (process.argv.includes('--check')) {
    if (await readFile(destination,'utf8')!==result) throw new Error('Rebuild '+name+'-kernel.mjs with the pinned compiler.');
  } else await writeFile(destination,result);
}
try {
  await build('motion',[['bars',80,'barOffset']]);
  await build('meter',[['pcm',4831,'pcmOffset'],['meter',5,'meterOffset']]);
} finally { await rm(temp,{recursive:true,force:true}); }
