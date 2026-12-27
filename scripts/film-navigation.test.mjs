// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect } from '@playwright/test';
import { editor } from './fixtures/editor.mjs';
import { frameLink, readFrameLink, adjacentStart, frameSelection } from '../studio/film-navigation.mjs';

test('local frame links identify a cut and one nonnegative whole frame',()=>{
  assert.deepEqual(readFrameLink(frameLink('launch',1200)),{cut:'launch',frame:1200});
  assert.deepEqual(readFrameLink(frameLink('sample & trial',0)),{cut:'sample & trial',frame:0});
  for (const bad of ['#cut=main','#frame=1','#cut=&frame=12','#cut=a&frame=1.5','#cut=a&frame=-4','#cut=a&frame=1e6'])
    assert.equal(readFrameLink(bad),null);
});

test('sequence navigation follows video and benchmark boundaries, ignoring subtitles',()=>{
  const video = {inFrame:6,outFrame:30,scene:{}};
  const cut = {videoLanes:[[{id:'fish',startFrame:1188,video},{id:'next',startFrame:1212,video}]],
    titles:[{id:'graphic',startFrame:540,durationFrames:96,graphic:{opaque:true}},{id:'label',startFrame:1199,durationFrames:5}]};
  assert.equal(adjacentStart(cut,540,1),1188);
  assert.equal(adjacentStart(cut,1200,1),1212);
  assert.equal(adjacentStart(cut,1200,-1),540);
  assert.deepEqual(frameSelection(null,cut,1200),{kind:'video',id:'fish'});
  assert.deepEqual(frameSelection(null,cut,545),{kind:'title',id:'graphic'});
});

test('full quality playback retains scene editing, trims reuse it and undo restores the draft',async t=>{
  const { page,dir,addScene,button,field,getCut,errors } = await editor(t);
  await addScene();
  const clip = async()=> (await getCut()).videoLanes?.[0][0].video;
  await expect.poll(async()=> (await clip())?.frames).toBe(30);
  const draft = await clip();
  let prepares = 0;
  page.on('request', r=>{if(r.url().endsWith('/api/scenes/prepare')) prepares++;});
  await button('Edit 3D scene').click();
  await field('Save playback at publish quality').check();
  await button('Apply scene').click();
  await expect.poll(async()=> (await clip()).asset,{timeout:20000}).not.toBe(draft.asset);
  const saved = await clip();
  assert.deepEqual(saved.scene,draft.scene);
  const info=JSON.parse(await readFile(join(dir,'videos',saved.asset+'.json'),'utf8'));
  assert.deepEqual([info.width,info.height,info.source],[1280,720,'cobalt3d']);
  assert.match(info.sceneDigest,/^[a-f0-9]{64}$/);
  await button('Edit 3D scene').click();
  await field('Out (exclusive)').fill('21');
  await button('Apply scene').click();
  await expect.poll(async()=> (await clip()).outFrame).toBe(21);
  assert.equal((await clip()).asset,saved.asset);
  await page.route('**/api/scenes/capabilities',route=>route.fulfill({json:{available:false}}));
  await button('Edit 3D scene').click();
  await expect(page.getByText('The saved video is available.',{exact:false})).toBeVisible();
  await button('Use saved video').click();
  const {scene,...trimmed} = {...saved,outFrame:21};
  await expect.poll(clip).toEqual(trimmed);
  assert.equal(prepares,1);
  await button('Undo edit').click();
  await expect.poll(clip).toEqual({...trimmed,scene});
  await button('Undo edit').click();
  await expect.poll(clip).toEqual(saved);
  await button('Undo edit').click();
  await expect.poll(clip).toEqual(draft);
  assert.deepEqual(errors,[]);
});

test('a review link selects the actual scene source frame after slipping, without editing',async t=>{
  const { page,origin,addScene,button,field,errors,getCut } = await editor(t);
  await addScene();
  await field('Slip to frame').fill('6');
  await expect.poll(async()=> (await getCut()).videoLanes?.[0][0].video.inFrame).toBe(6);
  const saved = await getCut();
  await button('Review film').click();
  await field('Center frame').fill('12');
  const link = page.getByRole('link',{name:'Open frame in new tab'});
  await expect(link).toHaveAttribute('href','#cut=main&frame=12');
  await page.goto(origin+'/'+await link.getAttribute('href'));
  await page.reload();
  await expect(field('Playhead')).toHaveValue('0.5');
  await button('Edit 3D scene').click();
  await expect(field('Source frame')).toHaveValue('18');
  await page.locator('figure[aria-busy=false] canvas[data-frame="18"]').waitFor();
  await page.getByRole('dialog').getByRole('button',{name:'Cancel',exact:true}).click();
  await button('Previous clip').click();
  await expect(field('Playhead')).toHaveValue('0');
  await page.goto(origin+'/#cut=main&frame=8');
  await expect(field('Playhead')).toHaveValue('0.33');
  await page.goto(origin+'/#cut=main&frame=44444');
  await expect(field('Playhead')).toHaveValue('0.33');
  assert.deepEqual(await getCut(),saved);
  assert.deepEqual(errors,[]);
});
