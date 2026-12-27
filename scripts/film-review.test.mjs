// SPDX-License-Identifier: MIT
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import path from 'node:path';
import { applyFilm, inspectFilm, previewFilm } from './film-edits.mjs';
import { reviewFilm } from './film-review.mjs';
import { defaultTextStyle } from '../studio/text-layers.mjs';
import { defaultProjectionSurface } from '../studio/projection-surfaces.mjs';
import { frameStrip, inspectChanges, verificationFrames, reviewSamples } from '../studio/review-rules.mjs';
import { sceneForModel } from '../studio/scene-clip.mjs';
import { storeModel } from '../studio/scene-store.mjs';
import { triangle } from './fixtures/triangle.mjs';
import { sceneInfo } from './scene-provider.mjs';
import { prepareScene } from './scene-media.mjs';
import { launchRenderer, openFramePage } from './export-cut.mjs';
import { createCuts } from '../studio/create-cuts.mjs';

const title = {id:'label',text:'Always visible',style:defaultTextStyle(),x:0,y:.5,align:'center',lane:0,startFrame:0,durationFrames:12};
const film = {id:'main',title:'Review',subtitles:false,shots:[],titles:[title]};
const project = {cuts:{main:film},capture:null,exports:{}};
async function setup(t) {
  const dir = await mkdtemp(path.join(os.tmpdir(),'studio-review-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  return dir;
}

test('discontinuity checks distinguish cuts, flashes and sparse probes',()=>{
  const pix = (frame,gray) => ({frame,light:[gray,gray],contrast:[]});
  const flash = [pix(0,0),pix(1,255),pix(2,0)];
  assert.deepEqual(inspectChanges(flash,new Set()).map(f=>f.rule),['flash']);
  assert.deepEqual(inspectChanges(flash,new Set([1,2])),[]);
  assert.deepEqual(inspectChanges([pix(0,0),pix(3,255)],new Set()),[]);
  assert.equal(inspectChanges([pix(7,0),pix(8,111)],new Set())[0].rule,'jump');
  assert.deepEqual(frameStrip(0,2),[0,1]);
});

test('both aspect ratios identify overflow and low contrast, with deterministic evidence and dismissals', async t=>{
  const dir = await setup(t);
  for (const aspectRatio of ['16:9','9:16']) {
    const cut = {...film,aspectRatio,backgroundColor:'#010101',titles:[{...title,style:{...title.style,color:'#010101'}}]};
    const run = c => reviewFilm(dir,project,c,{frames:[1,0,1],verify:true});
    const result = await run(cut);
    assert.deepEqual(result.frames.map(f=>f.frame),[1,0,1]);
    assert.equal(result.frames[0].data,result.frames[2].data);
    assert.equal(result.report.frames,12);
    const issue = result.report.findings.find(f=>f.rule==='overflow');
    assert.equal(issue.subject,'title/label');
    assert.equal(issue.start,0); assert.equal(issue.end,12);
    assert(issue.evidence.overflow>0);
    assert(result.report.findings.some(f=>f.rule==='low-contrast'));
    assert.equal(Buffer.from(result.sheet,'base64')[0],255);
    const dismissals = [{ fingerprint:issue.fingerprint,reason:'Intentional crop' }];
    const reviewed = await run({...cut,dismissals});
    assert.equal(reviewed.report.findings.find(f=>f.rule==='overflow').dismissed,'Intentional crop');
    const fixed = await run({...cut,dismissals,titles:[{...title,x:.5}]});
    assert.deepEqual(fixed.report.findings,[]);
  }
  await assert.rejects(reviewFilm(dir,project,film,{frames:[12]}),/within/);
  await assert.rejects(reviewFilm(dir,project,{...film,backgroundImage:'a'.repeat(64)+'.png'},{frames:[0]}));
});

test('UI transforms, projection mesh and captions share the Film coordinate system',async t=>{
  const browser = await launchRenderer();
  t.after(()=>browser.close());
  const page = await openFramePage(browser,{width:1280,height:720});
  const capture = {width:1280,height:720,duration:1,timeline:[{id:'one',start:0,end:1,caption:'Here',
    elements:[{id:'tag',x:.92,y:.91,width:.08,height:.09,firstFrame:0,lastFrame:23},
      {id:'other',x:.1,y:.3,width:.2,height:.1,firstFrame:0,lastFrame:10}]}]};
  const cut = createCuts(capture,{clips:[{id:'one'}]}).main;
  cut.shots[0].elementAnimations = [{preset:'slide-up',startFrame:0,durationFrames:12,target:'tag',id:'move'}];
  cut.subtitles=true;
  cut.projectionSurfaces = [{...defaultProjectionSurface('screen',0,24),x:.95,rotationY:25,desktopFrame:true},
    {...defaultProjectionSurface('attached',0,24),source:{type:'element',target:'tag'},breakout:true,
      parentSurfaceId:'screen',width:.25,height:.2,x:.9}];
  const result = await page.evaluate(async ({capture,cut})=>{
    const {inspectLayout} = await import('./frame-analysis.mjs');
    return inspectLayout(document.querySelector('canvas'),capture,cut,0,24);
  },{capture,cut});
  assert.deepEqual(new Set(result.measured),new Set(['element/one/tag','element/one/other','surface/screen','surface/attached','caption/one']));
  assert(result.findings.some(f=>f.subject==='surface/attached' && f.rule==='overflow'));
  assert(result.findings.some(f=>f.subject==='surface/screen' && f.rule==='overflow'));
  assert(result.findings.some(f=>f.subject==='element/one/tag' && f.rule==='overflow'));
  assert(!result.findings.some(f=>f.subject==='element/one/other'));
});

test('scene and label preview is isolated, validates updates and checks the revision before preparing media', async t=>{
  const dir = await setup(t);
  const old = process.env.STUDIO_SCENE_RENDERER;
  process.env.STUDIO_SCENE_RENDERER = fileURLToPath(new URL('./fixtures/scene-provider.mjs',import.meta.url));
  t.after(()=>{ if (old) process.env.STUDIO_SCENE_RENDERER=old; else delete process.env.STUDIO_SCENE_RENDERER; });
  const asset = await storeModel(dir,triangle());
  const scene = sceneForModel({ ...await sceneInfo(dir,asset),asset });
  const video = {...await prepareScene(dir,scene,{width:96,height:54}),name:'Model',inFrame:0,outFrame:24,fadeIn:0,fadeOut:0};
  const cut = {...film,videoLanes:[[{startFrame:0,id:'fish',video}]]};
  const p = { ...project,cuts:{main:cut} };
  const expectedRevision = inspectFilm(p,{}).revision;
  const edits = [{type:'scene',id:'fish',camera:{yawDegrees:72},saveAs:'Side'},{type:'slip',id:'fish',inFrame:6},
    {type:'title',id:'label',x:.5}];
  const batch = {expectedRevision,cut:'main',edits};
  const files = ()=>readdir(path.join(dir,'videos'));
  const before = await files();
  const result = await previewFilm(dir,p,{...batch,frames:[0,12,23],compare:true},true);
  assert.deepEqual(result.frames.map(f=>f.sources[0].frame),[6,18,29]);
  assert.deepEqual(result.before.frames.map(f=>f.sources[0].frame),[0,12,23]);
  assert.notEqual(result.sheet,result.before.sheet);
  assert(!result.report.findings.some(f=>f.rule==='overflow'));
  assert.equal(result.records[0].camera.yawDegrees,72);
  assert.deepEqual(await files(),before);
  await assert.rejects(applyFilm(dir,p,{...batch,edits:[{...edits[0],source:'run.js'}]}),/Unrecognized key/);
  await assert.rejects(applyFilm(dir,p,{...batch,expectedRevision:'f'.repeat(64)}),{code:'stale_project'});
  await assert.rejects(applyFilm(dir,p,{...batch,edits:[{...edits[0],camera:{yawDegrees:359}}]}),/Rejected/);
  assert.deepEqual(await files(),before);
  const applied = await applyFilm(dir,p,batch);
  assert.deepEqual(applied.changedCuts,['main']);
  assert.equal(applied.project.cuts.main.videoLanes[0][0].video.scene.variants[0].name,'Side');
  assert.equal(inspectFilm(p,{}).revision,expectedRevision);
  const next = { ...batch,expectedRevision:inspectFilm(applied.project,{}).revision,edits:[{type:'title',id:'label',text:'Edited'}] };
  const prepared = await files();
  delete process.env.STUDIO_SCENE_RENDERER;
  await applyFilm(dir,applied.project,next);
  assert.deepEqual(await files(),prepared);
  await writeFile(path.join(dir,'scenes',asset),'incorrect');
  await assert.rejects(applyFilm(dir,applied.project,next),/model has changed/);
});

test('verification samples neighborhoods of animation keys across the full cut',()=>{
  const keys=[{frame:0,curve:'spring'},{frame:48}];
  const video={inFrame:8,outFrame:68,scene:{camera:{keys:[{frame:31}]},modelKeys:[{frame:45}]}};
  const cut={...film,titles:[{...title,durationFrames:100,keys}],videoLanes:[[{startFrame:100,video}]]};
  const frames=verificationFrames({duration:160/24,timeline:[]},cut);
  for (const center of [12,24,36,48,123,137])
    assert(frameStrip(center,160,1).every(frame=>frames.includes(frame)));
  const all=Array.from({length:600},(_,i)=>i);
  const selected=reviewSamples([74,201,333],all);
  assert.equal(selected.length,240);
  for (const n of [0,1,2,74,201,333,597,598,599]) assert(selected.includes(n));
  assert.deepEqual(reviewSamples([22,22,17],[]),[17,22]);
});

test('a long issue has one frame range and dismissal across small and large batches',async ()=>{
  const {finishReview,layoutReport}=await import('../studio/review-report.mjs');
  const capture={timeline:[]};
  const cut={shots:[],dismissals:[]};
  const inspect=async (start,end)=>({skipped:[],measured:['title/long'],findings:[{
    start,end,subject:'title/long',rule:'overflow',worst:end-1,severity:'warning',evidence:{overflow:end}}]});
  const run=async batch=>{
    const report=await layoutReport(capture,cut,1201,null,inspect,batch);
    await finishReview(report,capture,cut,[],[]);
    assert.equal(report.findings.length,1);
    return report.findings[0];
  };
  const full=await run(600);
  assert.deepEqual([full.start,full.end,full.worst],[0,1201,1200]);
  cut.dismissals=[{fingerprint:full.fingerprint,reason:'Bleed'}];
  assert.deepEqual(await run(96),{...full,dismissed:'Bleed'});
});
