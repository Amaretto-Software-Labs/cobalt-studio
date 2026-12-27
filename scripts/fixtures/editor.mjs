// SPDX-License-Identifier: MIT
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import path from 'node:path';
import { chromium, expect } from '@playwright/test';
import { launch } from '../child-command.mjs';
import { triangle } from './triangle.mjs';

export const root = fileURLToPath(new URL('../../',import.meta.url));
export async function editor(t,options={}) {
  const temp = await mkdtemp(path.join(os.tmpdir(),'studio-editor-'));
  const dir = path.join(temp,'project');
  const env = {...process.env, STUDIO_SCENE_RENDERER:options.renderer ?? path.join(root,'scripts/fixtures/scene-provider.mjs')};
  const child = launch(process.execPath,['scripts/author.mjs','--port','0','--project',dir],
    {cwd:root,env,stdio:['ignore','pipe','pipe']});
  let output='',browser;
  const exited = once(child,'close');
  t.after(async ()=>{
    await browser?.close();
    child.kill(); await exited;
    await rm(temp,{recursive:true,force:true});
  });
  const origin = await new Promise((resolve,reject)=>{
    const timer = setTimeout(()=>reject(new Error(output)),20000);
    child.once('error',reject);
    child.once('close',()=>{ clearTimeout(timer); reject(new Error(output)); });
    child.stderr.on('data',data=>{output+=data;});
    child.stdout.on('data',data=>{
      output+=data;
      const match = output.match(/Cobalt Studio: (http:\/\/127\.0\.0\.1:\d+)/);
      if (match) { clearTimeout(timer); resolve(match[1]); }
    });
  });
  browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--enable-unsafe-swiftshader']});
  const page = await browser.newPage({viewport:{width:1440,height:950},colorScheme:'dark'});
  page.setDefaultTimeout(7500);
  const errors=[];
  page.on('pageerror',e=>{errors.push(e.message); t.diagnostic(e.stack?.slice(0,540));});
  const button = name=>page.getByRole('button',{name,exact:true});
  const field = name=>page.getByLabel(name,{exact:true});
  const add = async name=>{
    await button('Add').click();
    await page.getByRole('menuitem',{name,exact:true}).click();
  };
  const slider = (name,n)=>page.getByRole('slider',{name,exact:true}).evaluate((e,n)=>{
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,n);
    e.dispatchEvent(new Event('input',{bubbles:true}));
  },n);
  async function addScene() {
    await add('3D scene');
    await field('GLB file').setInputFiles({name:'Triangle.glb',mimeType:'model/gltf-binary',buffer:triangle()});
    await expect(field('Source length')).toHaveAttribute('max','30');
    await field('Source length').fill('6');
    await expect(field('Out (exclusive)')).toHaveValue('6');
    await field('Source length').fill('40');
    await expect(field('Source length')).toHaveValue('30');
    await slider('Source frame',12);
    await page.locator('figure[aria-busy=false] canvas[data-frame="12"]').waitFor();
    await field('Camera name').fill('Neutral');
    await button('Save view').click();
    await slider('Start yaw',27);
    await button('Compare').click();
    await expect(page.locator('figure[aria-busy=false] canvas[data-frame="12"]')).toHaveCount(2);
    await field('Out (exclusive)').fill('24');
    await button('Insert scene').click();
    await button('Edit 3D scene').waitFor();
  }
  async function getCut() { return (await (await fetch(origin+'/api/project')).json()).cuts.main; }
  await page.goto(origin);
  await button('Add').waitFor();
  return {page,origin,dir,addScene,button,field,slider,add,getCut,errors};
}
