// SPDX-License-Identifier: MIT
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import path from 'node:path';
import { triangle } from './fixtures/triangle.mjs';
import { sceneForModel, validateScene } from '../studio/scene-clip.mjs';
import { modelId, readModel, storeModel, verifyScenes } from '../studio/scene-store.mjs';
import { sceneInfo, sceneFrames } from './scene-provider.mjs';
import { prepareScene } from './scene-media.mjs';
import { renderedSize, readRgbaFrames } from './rendered-video.mjs';
import { freezeScenes } from './freeze-scenes.mjs';
import { slipVideo, renderVideos, validateVideo, placeVideo, videoPlacement } from '../studio/video-clips.mjs';
import { sampleExportFrames, exportCut } from './export-cut.mjs';
import { runChecked } from './child-command.mjs';

const size = {width:64,height:36};
async function setup(t) {
  const dir = await mkdtemp(path.join(os.tmpdir(),'studio-scene-'));
  const previous = process.env.STUDIO_SCENE_RENDERER;
  process.env.STUDIO_SCENE_RENDERER = fileURLToPath(new URL('./fixtures/scene-provider.mjs',import.meta.url));
  t.after(async () => {
    if (previous) process.env.STUDIO_SCENE_RENDERER = previous; else delete process.env.STUDIO_SCENE_RENDERER;
    await rm(dir,{recursive:true,force:true});
  });
  const asset = await storeModel(dir,triangle());
  const scene = sceneForModel({ ...await sceneInfo(dir,asset),asset });
  return { dir,scene };
}
const view = (scene,yawDegrees) => ({...scene,camera:{...scene.camera,yawDegrees}});
async function read(dir, scene, start, signal) {
  const frames = [];
  for await (const data of sceneFrames(dir,scene,{...size,samples:1,start,count:1},signal)) frames.push(data);
  return frames[0];
}

test('scene protocol checks ordering, exact bytes, first and last rows, build and cancellation',async t=>{
  const { dir,scene } = await setup(t);
  const a = await read(dir,scene,12);
  await read(dir,scene,0);
  assert.deepEqual(await read(dir,scene,12),a);
  assert.deepEqual([...a.pixels.subarray(0,4)],[96,0,255,255]);
  assert.deepEqual([...a.pixels.subarray(-4)],[96,255,0,255]);
  assert.notDeepEqual((await read(dir,view(scene,40),12)).pixels,a.pixels);
  await assert.rejects(read(dir,scene,30),/range/);
  await assert.rejects(read(dir,view(scene,357),0),/Unexpected/);
  await assert.rejects(read(dir,view(scene,356),0),/Incomplete/);
  for (const yaw of [355,354,353]) await assert.rejects(read(dir,view(scene,yaw),0),/Incompatible/);
  const first = yaw => sceneFrames(dir,view(scene,yaw),{...size,samples:1,start:0,count:1}).next();
  await assert.rejects(first(352),/exited with code 1/);
  await assert.rejects(first(351),/Incomplete/);
  await assert.rejects(read(dir,{...scene,build:'b'.repeat(64)},0),/changed/);
  await assert.rejects(read(dir,view(scene,358),0,AbortSignal.timeout(250)),/cancelled|aborted|timeout/);
  assert.deepEqual(await readdir(path.join(dir,'.scene-work')),['frames']);
});

test('rejects project paths, invalid settings, changed content and links',async t=>{
  const {dir,scene} = await setup(t);
  for(const patch of [{asset:'../model.glb'},{script:'/tmp/test'},{samples:3},{sourceFrames:0},{camera:{...scene.camera,zoom:Infinity}}])
    assert.throws(()=>validateScene({...scene,...patch}));
  await assert.rejects(readModel(dir,'../x.glb'));
  const external = triangle({external:true});
  await assert.rejects(sceneInfo(dir,modelId(external),null,external));
  const file = path.join(dir,'scenes',scene.asset);
  await writeFile(file,'tampered');
  await assert.rejects(readModel(dir,scene.asset),/changed/);
  const fake = 'a'.repeat(64)+'.glb';
  await symlink(file,path.join(dir,'scenes',fake));
  await assert.rejects(readModel(dir,fake),/Expected/);
});

test('rendered media retains exact pixels across partial reads and bounds the frame size', async t => {
  const { dir } = await setup(t);
  const file = path.join(dir,'source.mp4');
  assert.equal(await renderedSize(file),null);
  const metadata = { source:'cobalt3d',width:2,height:2 };
  await writeFile(file+'.json', JSON.stringify({ ...metadata,width:4096,height:4096 }));
  await assert.rejects(renderedSize(file),/dimensions/);
  await writeFile(file+'.json', JSON.stringify(metadata));
  const size = await renderedSize(file);
  const data = Buffer.from(Array.from({length:32},(_,i)=>i));
  const decode = chunks => Array.fromAsync(readRgbaFrames(chunks,size), f => Buffer.from(f.rgba,'base64'));
  assert.deepEqual(await decode([data.subarray(0,5),data.subarray(5,27),data.subarray(27)]),
    [data.subarray(0,16),data.subarray(16)]);
  await assert.rejects(decode([data.subarray(0,31)]),/partial/);
});

test('save, slip, render, rejection and freeze all preserve the edit points',async t=>{
  const {dir,scene}=await setup(t);
  const draft = await prepareScene(dir,scene,size);
  const video = { ...draft,name:'Model',inFrame:0,outFrame:24,fadeIn:0,fadeOut:0 };
  validateVideo(video);
  assert.throws(()=>validateVideo({...video,frames:31}));
  const cut = {id:'film',title:'Film',shots:[],subtitles:false,videoLanes:[[{id:'fish',startFrame:1188,video}]]};
  const item = videoPlacement(cut,'fish');
  const moved = placeVideo(cut,item,{...item,video:slipVideo(video,6)});
  assert.deepEqual([1188,1200,1211].map(f=>renderVideos(null,moved,f/24)[0].frame),[6,18,29]);
  assert.throws(()=>slipVideo(video,7));
  const bytes = await readFile(path.join(dir,'videos',video.asset));
  await assert.rejects(prepareScene(dir,view(scene,359),size),/Rejected/);
  await verifyScenes(dir,[video]);
  await assert.rejects(verifyScenes(dir,[{...video,scene:view(scene,12)}]),/out of date/);
  assert((await readFile(path.join(dir,'videos',video.asset))).equals(bytes));
  const snapshot = {project:{ cuts:{film:moved},storyboard:{} }};
  const frozen = await freezeScenes(dir,snapshot);
  const result = videoPlacement(frozen.project.cuts.film,'fish').video;
  assert.equal(result.scene,undefined);
  assert.deepEqual(await renderedSize(path.join(dir,'videos',result.asset)),{width:1280,height:720});
  assert.equal(result.inFrame,6);
  assert.equal(result.outFrame,30);
  assert.equal(result.frames,30);
  assert.equal(videoPlacement(moved,'fish').video.scene,scene);
  const frames = await sampleExportFrames({capture:null,cut:moved,frames:[1200,1188,1200],videosDir:path.join(dir,'videos')});
  assert.equal(frames[0],frames[2]); assert.notEqual(frames[0],frames[1]);
  const framePath = path.join(dir,'sample.jpg');
  await writeFile(framePath,Buffer.from(frames[0],'base64'));
  const {stdout}=await runChecked('ffmpeg',['-v','error','-i',framePath,'-vf','scale=1:1','-frames:v','1','-pix_fmt','rgb24','-f','rawvideo','-'],
    { encoding:'buffer' });
  assert(Math.abs(stdout[0]-144)<10);
  delete process.env.STUDIO_SCENE_RENDERER;
  await assert.rejects(read(dir,scene,0),/renderer/);
  await sampleExportFrames({capture:null,cut:frozen.project.cuts.film,frames:[1188],videosDir:path.join(dir,'videos')});
});

test('package verifies live bindings and freezes a shared script, draft, library and cut once',async t=>{
  const {dir,scene}=await setup(t);
  const clipScene={...scene,sourceFrames:2};
  const media=await prepareScene(dir,clipScene,size);
  const video={...media,name:'Model',inFrame:1,outFrame:2,fadeIn:0,fadeOut:0};
  const id='shared';
  const cut={id:'film',title:'Film',shots:[],subtitles:false,videoLanes:[[{id,startFrame:0,video}]]};
  const storyboard={cuts:{film:{pictureVideos:[{id,after:null,video}]}}};
  const library=[{id:'one',storyboard}];
  const project={cuts:{film:cut},storyboard,scriptDraft:storyboard,scriptLibrary:library,editorText:JSON.stringify(storyboard)};
  const json=JSON.stringify(project);
  await writeFile(path.join(dir,'project.json'),json);
  await writeFile(path.join(dir,'script-library.json'),JSON.stringify(library));
  async function archive(name,freeze=false) {
    const file=path.join(dir,name+'.zip');
    const result=await runChecked('python3',['scripts/package-project.py',dir,file,...(freeze?['--freeze']:[])]);
    const probe=await runChecked('python3',['-c',
      'import sys,json,zipfile; z=zipfile.ZipFile(sys.argv[1]); print(json.dumps([json.loads(z.read("project/project.json")),json.loads(z.read("project/script-library.json")),z.namelist()]))',file]);
    return {...result,files:JSON.parse(probe.stdout)};
  }
  const live=await archive('editable');
  assert.deepEqual(live.files[0],project);
  assert(live.files[2].includes('project/scenes/'+scene.asset));
  assert(!live.files[2].some(s=>s.includes('.scene-work')));
  const result=await archive('frozen',true);
  const [copy,scripts,files]=result.files;
  const frozen=copy.cuts.film.videoLanes[0][0].video;
  assert.equal(frozen.scene,undefined);
  assert.equal(frozen.inFrame,1);
  assert.equal((result.stderr.match(/Freezing scene/g)??[]).length,2);
  for (const script of [copy.storyboard,copy.scriptDraft,JSON.parse(copy.editorText),scripts[0].storyboard,copy.scriptLibrary[0].storyboard])
    assert.deepEqual(script.cuts.film.pictureVideos[0].video,frozen);
  assert(!files.some(s=>s.startsWith('project/scenes/')));
  assert.equal(await readFile(path.join(dir,'project.json'),'utf8'),json);
  const changed=JSON.parse(json);
  changed.cuts.film.videoLanes[0][0].video.scene.camera.zoom=2;
  await writeFile(path.join(dir,'project.json'),JSON.stringify(changed));
  await assert.rejects(archive('stale'),/out of date/);
  assert(!(await readdir(dir)).includes('stale.zip'));
});

test('the 24 fps final encode retains the scene ramp, top edge, levels and frame IDs',async t=>{
  const {dir,scene}=await setup(t);
  const media=await prepareScene(dir,{...scene,sourceFrames:3},size);
  const video={...media,name:'Ramp',inFrame:0,outFrame:3,fadeIn:0,fadeOut:0};
  const cut={id:'test',title:'Test',shots:[],subtitles:false,videoLanes:[[{id:'ramp',startFrame:0,video}]]};
  const outputPath=path.join(dir,'film.mp4');
  const indices=[], starts=[];
  await exportCut({capture:null,cut,videosDir:path.join(dir,'videos'),outputPath,
    onSceneStart:status=>starts.push({ ...status, completed: indices.length }),
    onSceneFrame:packet=>indices.push(packet.index)});
  assert.deepEqual(indices,[0,1,2]);
  assert.deepEqual(starts,[1,2,3].map(current=>({ name:'Ramp',current,total:3,completed:current-1 })));
  const {stdout}=await runChecked('ffmpeg',['-v','error','-i',outputPath,'-vf','crop=1280:12:0:0',
    '-pix_fmt','rgb24','-f','rawvideo','-'],{encoding:'buffer'});
  assert.equal(stdout.length,3*1280*12*3);
  const pixel=(f,x,y,c)=>stdout[((f*12+y)*1280+x)*3+c];
  assert(pixel(0,632,0,2)>pixel(0,632,5,2)+40);
  for(let f=0;f<3;f++) for(let x=10;x<1280;x+=100) {
    assert(Math.abs(pixel(f,x,8,1)-255*x/1279)<7);
    assert(Math.abs(pixel(f,x,8,0)-f*8)<7);
  }
});
