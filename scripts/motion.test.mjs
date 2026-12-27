// SPDX-License-Identifier: MIT
import test from 'node:test';
import assert from 'node:assert/strict';
import { atTick, nearestTick, anchorAt, defaultClock, validateAnchors, retime, TICKS } from '../studio/film-clock.mjs';
import { raceAt, validateGraphic } from '../studio/benchmark.mjs';
import { sampleBenchmark } from '../studio/motion-text.mjs';
import { motion, editKey, titlePose } from '../studio/motion.mjs';
import { defaultTextStyle } from '../studio/text-layers.mjs';
import { sampleExportFrames } from './export-cut.mjs';

test('clock rounds once for every seek and preserves sub-frame sound placement', () => {
  const clock = { ...defaultClock, cues: [{ id:'start',name:'Start',tick:99*TICKS }] };
  assert.equal(atTick(clock,TICKS),12);
  assert.equal(atTick(clock,TICKS,48000),24000);
  assert.deepEqual(anchorAt(clock,{cue:'start'},true),{startFrame:1188,sampleOffset:0});
  const clip = {anchor:{cue:'start'},startFrame:1188};
  const videos = [[{ startFrame:87 }]];
  const cut = {titles:[clip,{startFrame:99}], audioClips:[clip], videoLanes:videos, clock};
  const slower = retime(cut,{ ...clock, milliBpm:103125 });
  assert.equal(slower.videoLanes,videos);
  assert.equal(slower.titles[1].startFrame,99);
  const a = slower.audioClips[0];
  assert.equal(a.startFrame*2000+a.sampleOffset, Math.round(99*48000*60/103.125));
  assert.equal(slower.titles[0].startFrame,Math.round(99*24*60/103.125));
  validateAnchors(slower);
  assert.throws(() => validateAnchors({ ...cut,clock:slower.clock }),/sync/);
  assert.throws(() => retime(cut,defaultClock),/cue/);
  assert.deepEqual(retime(slower,clock).titles,cut.titles);
  const odd = { ...clock,milliBpm:123457,subdivision:3,originFrame:5 };
  for (let k=0;k<=3704;k++) {
    const n = k*TICKS/3;
    const frame = atTick(odd,n);
    assert.equal(frame,5+Math.round(k*24*60/123.457/3));
    assert.equal(atTick(odd,n,48000),10000+Math.round(k*48000*60/123.457/3));
    assert.equal(nearestTick(odd,frame),n);
  }
});

test('title keys and Rime motion sample independently of the preceding frame', () => {
  const a = editKey({ x:.1, y:.5 },0,{ curve:'linear' });
  const b = editKey(a,12,{ x:.9, opacity:0 });
  assert(Math.abs(titlePose(b,6).x - .5) <= 2 ** -24);
  assert.equal(titlePose(b,12).x,.9);
  assert.equal(titlePose(b,12).opacity,0);
  assert.equal(titlePose(b,6).opacity,.5);
  assert.equal(motion.path(0,0,1,1,.5),.5);
  assert.equal(motion.mask(.5,.2,.5),.5);
  assert.equal(motion.key(1,2,1,2),2);
  assert.equal(motion.key(1,2,.75,3),1);
  assert.equal(motion.stagger(10,4,3,7),0);
  assert.throws(() => editKey(a,2,{opacity:1.5}));
});

test('benchmark data determines length, winner ties and finish time', () => {
  const g = sampleBenchmark();
  g.rows[1].ms = 10;
  validateGraphic(g);
  assert.deepEqual(raceAt(g,26,720).map(r => r.winner),[true,true,false]);
  assert.equal(raceAt(g,25,720)[0].progress < 1,true);
  assert.equal(raceAt(g,26,720)[0].progress,1);
  assert.equal(raceAt(g,26,720)[2].progress < .3,true);
  assert.throws(() => validateGraphic({...g,rows:[{label:'X',ms:NaN}]}));
  assert.throws(() => validateGraphic({...g,rows:Array(9).fill(g.rows[0])}));
});

test('capture-free graphics render with pinned Inter on tall and wide stages',async () => {
  const graphic = sampleBenchmark();
  graphic.rows[1].label = 'Generación de documentos en paralelo';
  const title = {id:'race',text:'Snapshot',graphic,lane:0,startFrame:0,durationFrames:96,x:.5,y:.5,align:'center',style:defaultTextStyle()};
  for (const aspectRatio of ['16:9','9:16']) {
    const cut = {id:'race',title:'Film',shots:[],subtitles:false,aspectRatio,titles:[title]};
    const [later,opening,replay] = await sampleExportFrames({capture:null,cut,frames:[48,0,48]});
    assert.equal(later,replay);
    assert.notEqual(opening,later);
  }
});

test('eight independent Rime rows stay inside portrait and landscape stages on backward seeks', () => {
  const g = { ...sampleBenchmark(),rows:Array.from({length:8},(_,i)=>({label:'Run ' + i,ms:10+i})) };
  for (const [w,h] of [[720,1280],[1280,720],[720,720]]) {
    const first = raceAt(g,16,h,w);
    const last = raceAt(g,84,h,w);
    assert.deepEqual(raceAt(g,16,h,w),first);
    for (let i=0;i<8;i++) {
      const row = first[i];
      assert(row.x >= 0 && row.track > row.length && row.length > 0 && row.x+row.track < w);
      assert(row.y > (first[i-1]?.y ?? 0) && row.y+row.h < h);
      assert.equal(last[i].length,last[i].track);
    }
  }
  assert.equal(motion.bar(8,9,720,1280,8,6,40,80,false),false);
  assert.throws(()=>raceAt({...g,rows:[...g.rows,g.rows[0]]},16,720),/bounds/);
});

test('motion paths interpolate two handles and a soft wipe is seekable', async () => {
  const path = {x1:.25,y1:.25,x2:.75,y2:.25};
  const source = {id:'arc',text:'Cobalt',lane:0,startFrame:0,durationFrames:32,x:.25,y:.75,align:'center',
    style:{...defaultTextStyle(),entrance:'reveal',entranceFrames:24,feather:88}};
  const title = editKey(editKey(source,0,{path,curve:'linear'}),24,{x:.75});
  assert.equal(titlePose(title,12).x,.5);
  assert.equal(titlePose(title,12).y,.375);
  assert.equal(titlePose(title,24).y,.75);
  assert.equal(titlePose(editKey(title,0,{path:null}),12).y,.75);
  assert.throws(()=>editKey(title,0,{path:{...path,x1:2}}),/points/);
  const cut = {id:'arc',title:'Film',shots:[],subtitles:false,titles:[title]};
  const [mid,last,again] = await sampleExportFrames({capture:null,cut,frames:[12,24,12]});
  assert.equal(mid,again);
  assert.notEqual(last,mid);
  title.style.feather = 0;
  const [sharp,end] = await sampleExportFrames({capture:null,cut,frames:[12,24]});
  assert.notEqual(sharp,mid);
  assert.equal(last,end);
});
