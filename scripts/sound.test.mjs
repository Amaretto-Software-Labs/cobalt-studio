// SPDX-License-Identifier: MIT
import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { stereoMeter, step } from '../studio/signal-meter.mjs';
import { inspectPlaybackMix } from '../studio/browser-mix.mjs';
import { defaultSound, soundWave } from '../studio/sound.mjs';
import { defaultMix, levelAt, duckEnvelopes } from '../studio/audio-mix.mjs';
import { defaultClock, linkAnchor } from '../studio/film-clock.mjs';
import { uploadAudio, verifyAudio } from '../studio/audio-store.mjs';
import { runChecked } from './child-command.mjs';
import { audioMixArgs, inspectMix, parseLoudnessSummary } from './mix.mjs';

test('seeded effect bytes are stable, stereo, bounded and versioned by their input', () => {
  for (const kind of ['click','impact','sweep']) {
    const sound = { ...defaultSound,kind,pan:-1 };
    const wave = Buffer.from(soundWave(sound));
    assert(wave.equals(soundWave(sound)));
    assert(!wave.equals(soundWave({ ...sound, seed:17 })));
    assert.equal(wave.readUInt32LE(24),48000);
    assert.equal(wave.length,8044);
    for (let n=46;n<wave.length;n+=4) assert.equal(wave.readInt16LE(n),0);
    assert.equal(wave.readInt16LE(44),0);
    assert.equal(wave.readInt16LE(wave.length-4),0);
  }
  assert.throws(() => soundWave({ ...defaultSound,release:2001 }));
  assert.throws(() => soundWave({ ...defaultSound,frames:600 }));
});

async function fixture(t) {
  const dir = await mkdtemp(path.join(tmpdir(),'studio-mix-'));
  t.after(() => rm(dir,{recursive:true,force:true}));
  const sound = { ...defaultSound, kind:'impact', frames:12, pan:-1 };
  const src = soundWave(sound);
  const media = await uploadAudio(Readable.from([Buffer.from(src)]),dir);
  const clip = { ...media,id:'one',name:'Impact',inFrame:0,outFrame:media.frames,volume:1,fadeIn:0,fadeOut:0,startFrame:0,sound };
  const pcm = async (clips,frames,mix) => {
    const args = audioMixArgs(clips,path.join(dir,'audio'),frames,false,mix,'pcm');
    const { stdout } = await runChecked('ffmpeg',['-nostdin','-v','error',...args,'-c:a','pcm_s16le','-ar','48000','-ac','2','-f','s16le','-'],
      { encoding:'buffer',maxBuffer:24<<20 });
    return stdout;
  };
  return { dir,clip,src,pcm };
}

test('Koi cue is sample 2,376,000, honors a subframe offset, and survives a decoded PCM mix',async t => {
  const { dir,clip,src,pcm } = await fixture(t);
  const clock = { ...defaultClock,cues:[{ id:'koi',name:'Koi',frame:1188 }] };
  const cue = linkAnchor(clip,clock,{cue:'koi'},true);
  assert.equal(cue.startFrame*2000+cue.sampleOffset,2376000);
  await verifyAudio(dir,{audioClips:[cue]});
  await assert.rejects(verifyAudio(dir,{audioClips:[{...cue,sound:{...cue.sound,seed:0}}]}),/settings/);
  const a = await pcm([cue],1200);
  assert.equal(a.length,1200*2000*4);
  assert.deepEqual(a.subarray(2376000*4),Buffer.from(src).subarray(44));
  assert.equal(a.findIndex(b => b !== 0),2376001*4);
  const offset = linkAnchor(clip,clock,{cue:'koi',offsetSamples:127},true);
  const b = await pcm([offset],1201);
  assert(a.subarray(2376000*4).equals(b.subarray(2376127*4,(2376127+24000)*4)));
  assert(a.equals(await pcm([cue],1200)));
});

test('preview and FFmpeg use the same ducking envelope and the meter detects clipping',async t => {
  const { dir,clip,pcm } = await fixture(t);
  const voice = { ...clip,id:'voice',bus:'voice',volume:.3,startFrame:3,outFrame:3 };
  const music = { ...clip,bus:'music' };
  const clips = [music,voice];
  const mix = { ...defaultMix,duck:.75,attackFrames:2,releaseFrames:3 };
  const spans = duckEnvelopes(clips,mix);
  assert.equal(levelAt(spans,4000),.625);
  assert.equal(levelAt(spans,6000),.25);
  assert.equal(levelAt(spans,18000),1);
  const a = await pcm(clips,12,mix);
  const v = await pcm([voice],12);
  const m = await pcm([music],12);
  for (let i=0;i<24000;i+=41) {
    const expected = v.readInt16LE(i*4) + levelAt(spans,i) * m.readInt16LE(i*4);
    assert(Math.abs(a.readInt16LE(i*4) - expected) < 3, 'automation at ' + i);
  }
  const audioClips = Array.from({length:4},(_,i) => ({...clip,id:String(i)}));
  const result = await inspectMix(dir,{audioClips,mix,frames:12});
  assert(result.clipping && result.peak > 0);
  assert(Number.isFinite(result.lufs));
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(inspectMix(dir,{audioClips,mix,frames:12},controller.signal),/cancelled/);
});

test('the loudness meter reads only the final FFmpeg summary', () => {
  const empty = 'Summary:\n  Integrated loudness:\n    I: -70.0 LUFS\n  True peak:\n    Peak: -inf dBFS\n';
  const measured = 'Summary:\n  Integrated loudness:\n    I: -15.9 LUFS\n  True peak:\n    Peak: 0.1 dBFS\n';
  assert.deepEqual(parseLoudnessSummary(empty + measured), { peak:0.1, lufs:-15.9, clipping:true });
  assert.deepEqual(parseLoudnessSummary(measured + empty), { peak:null, lufs:-70, clipping:false });
  assert.throws(() => parseLoudnessSummary(empty + 'Summary:\n  Integrated loudness:\n    I: -16 LUFS'), /summary/);
});

test('browser meter preserves gate and peak across block edges, silence and partial input',()=>{
  const analyze = stereoMeter(), silence = new Float32Array(step);
  const input = new Float32Array(step);
  for (let group=0;group<20;group++) {
    for (let i=0;i<step;i++) input[i]=Math.sin((group*step+i)*2*Math.PI*997/48000);
    analyze.add(input,silence);
  }
  for (let i=0;i<20;i++) analyze.add(silence,silence);
  const result=analyze.finish();
  assert(result.lufs < -2.95 && result.lufs > -3.5,JSON.stringify(result));
  assert(result.peak >= 0);
  assert.throws(()=>analyze.add(input,input));
  const short=stereoMeter();
  short.add(silence,silence);
  const edge=Float32Array.from([0,0,.98,.98,0,0]);
  short.add(silence.subarray(0,edge.length),edge);
  const reading=short.finish();
  assert.equal(reading.lufs,null);
  assert(reading.peak>0 && reading.clipping);
  assert.deepEqual(stereoMeter().finish(),{lufs:null,peak:null,clipping:false});
});

test('browser mix follows FFmpeg for gain, trims, offsets, fades, ducking and clipping', async t=>{
  const {dir,clip} = await fixture(t);
  const media=async url=>new Response(await readFile(path.join(dir,url.slice(7))));
  const bg={...clip,bus:'music',volume:.6,startFrame:23,sampleOffset:1557,fadeIn:1,fadeOut:3};
  const voice={...clip,bus:'voice',id:'voice',volume:.7,inFrame:2,startFrame:24,outFrame:10,fadeOut:1};
  const mix={...defaultMix,duck:.75,attackFrames:2,releaseFrames:3};
  const signal=new AbortController().signal;
  for (const audioClips of [[clip],[bg,voice],Array.from({length:4},(_,i)=>({...clip,id:String(i)}))]) {
    const input={audioClips,mix,frames:40};
    const ref=await inspectMix(dir,input,signal);
    const got=await inspectPlaybackMix(input,signal,media);
    assert.equal(got.clipping,ref.clipping,JSON.stringify({got,ref}));
    assert(Math.abs(got.lufs-ref.lufs)<.21,JSON.stringify({got,ref}));
    assert(Math.abs(got.peak-ref.peak)<.51,JSON.stringify({got,ref}));
  }
  const input={audioClips:[clip],frames:36};
  await assert.rejects(inspectPlaybackMix(input,signal,async()=>new Response('bad audio')),/48 kHz/);
  await assert.rejects(inspectPlaybackMix(input,AbortSignal.abort(),media),{name:'AbortError'});
});
