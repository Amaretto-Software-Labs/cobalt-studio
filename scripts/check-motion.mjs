// SPDX-License-Identifier: MIT
// Optional compiler conformance test. The public Studio test suite uses the checked-in module.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as motion from '../studio/motion-kernel.mjs';
import * as meter from '../studio/meter-kernel.mjs';

const file = name => fileURLToPath(new URL(name,import.meta.url));
const dir = await mkdtemp(path.join(tmpdir(),'studio-conformance-'));
const out = name => path.join(dir,name);
const targets = {
  'darwin-arm64':'aarch64-apple-darwin',
  'linux-arm64':'aarch64-unknown-linux-gnu',
  'linux-x64':'x86_64-unknown-linux-gnu',
};
const target = targets[process.platform + '-' + process.arch];
const { STUDIO_COMMAND_GUARD: guard, RIME_HOME: cwd, RIMEC: compiler = 'rimec' } = process.env;
function run(cmd,...args) {
  return execFileSync(guard || cmd,guard ? ['--',cmd,...args] : args,
    {cwd,stdio:['ignore','pipe','inherit'],maxBuffer:2**21});
}

// Equal samples across targets cannot detect a field reorder that breaks Studio's readers.
function checkLayout(source, type, names) {
  const { layouts } = JSON.parse(run(compiler,'interface',...source,'--target','javascript-es2022','--format','json'));
  const { element, stride, fields } = layouts?.[type] ?? {};
  assert.deepEqual({element,stride,fields}, {
    element:'f32', stride:names.length,
    fields:Object.fromEntries(names.map((field,i)=>[field,i])),
  }, type+' no longer matches the Studio reader');
}

async function compile(name,kernel,type,fields) {
  const source = [file(name+'.rime'),'--profile','canvas'];
  checkLayout(source,type,fields);
  run(compiler,'build',...source,'--target','wasm32-unknown-unknown','-o',out(name+'.wasm'));
  const wasm = (await WebAssembly.instantiate(await readFile(out(name+'.wasm')))).instance.exports;
  const {buffers} = JSON.parse(await readFile(out(name+'.wasm.json'),'utf8'));
  const arena = new ArrayBuffer(kernel.arenaBytes);
  const js = kernel.create(arena);
  function views(id,offset) {
    const b = buffers.find(b=>b.name===id);
    return [new Float32Array(arena,offset,b.words),new Float32Array(wasm.memory.buffer,b.offset_words*4,b.words)];
  }
  let native;
  if (target) {
    await writeFile(out(name+'.h'),run(compiler,'interface',...source,'--format','c'));
    run(compiler,'build',...source,'--target',target,'-o',out(name+'.o'));
    run(process.env.CC || 'cc','-I',dir,file('fixtures/'+name+'-vectors.c'),out(name+'.o'),'-o',out(name+'-vectors'));
    const bytes = run(out(name+'-vectors'));
    native = new Float32Array(bytes.buffer,bytes.byteOffset,bytes.byteLength/4);
  }
  let count = 0;
  function compare(name,x,y) {
    assert.equal(x,y,name+' differs in Wasm at '+count);
    if (native) assert.equal(native[count],x,name+' differs in native at '+count);
    count++;
  }
  function sample(name,...a) { compare(name,js[name](...a),wasm[name](...a)); }
  function finish() {
    if (native) assert.equal(count,native.length);
    console.log(name,count,'identical f32 samples across JavaScript, Wasm and',target ?? 'no native target on this platform');
  }
  return {js,wasm,sample,compare,views,finish};
}

async function checkMotion() {
  const {js,wasm,sample,compare,views,finish} = await compile('motion',motion,'Bar',[
    'x','y','length','height','track','label_y','label_size','top','progress','glint',
  ]);
  const [jb,wb] = views('bars',motion.barOffset);
  for (let kind=0;kind<3;kind++) for (let i=0;i<48000;i++) sample('fx',kind,91827,i,48000);
  for (let i=0;i<9600;i++) {
    const q=Math.fround(i/9599);
    sample('race',q*96,6,10.376,80);
    sample('key',-15,50,q,2);
    sample('stagger',q*240,19,3,7);
    sample('path',-100,150,80,2,q);
    sample('mask',q,.2,.5);
    sample('bar_top',i%5,5,721);
    const args = [i%5,5,i%2?720:1280,i%2?1280:720,q*96,6,10.376,80,i%3===0];
    assert(js.bar(...args) && wasm.bar(...args));
    for (let k=i%5*10;k<i%5*10+10;k++) compare('bar',jb[k],wb[k]);
  }
  finish();
}

async function checkMeter() {
  const {js,wasm,compare,views,finish} = await compile('meter',meter,'Meter',[
    'shelf_1','shelf_2','highpass_1','highpass_2','peak',
  ]);
  const [ja,wa] = views('pcm',meter.pcmOffset);
  const [jm,wm] = views('meter',meter.meterOffset);
  assert(js.reset() && wasm.reset());
  for (let group=0;group<100;group++) {
    const count = group%3===0 ? 4800 : group*37+1;
    for (let i=0;i<count;i++) ja[31+i]=wa[31+i]=((i*919+group*7)%65536-32768)/32768;
    compare('energy',js.analyze(count),wasm.analyze(count));
    for (let i=0;i<5;i++) compare('weighting',jm[i],wm[i]);
    for (let i=0;i<31;i++) compare('history',ja[i],wa[i]);
  }
  finish();
}
try {
  run(process.execPath,file('build-motion.mjs'),'--check');
  await checkMotion();
  await checkMeter();
} finally { await rm(dir,{recursive:true,force:true}); }
