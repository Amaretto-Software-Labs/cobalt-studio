// SPDX-License-Identifier: MIT
import { FPS, frameSize } from './film-settings.mjs';
import { shotAt } from './cut-timing.mjs';
import { visibleTitles, titleBounds } from './text-layers.mjs';
import { elementPoses } from './element-poses.mjs';
import { elementDepths } from './element-depth.mjs';
import { filmProjection } from './film-camera.mjs';
import { activeProjections } from './projection-surfaces.mjs';
import { meshGrid } from './projection-gpu.mjs';
import { attachProjection, projectionPoint, projectScene } from './projection-renderer.mjs';

const rect = points => {
  const x = points.map(p => p.x), y = points.map(p => p.y);
  return { x:Math.min(...x),y:Math.min(...y),width:Math.max(...x)-Math.min(...x),height:Math.max(...y)-Math.min(...y) };
};
const round = value => Math.round(value * 10) / 10;
const simple = box => Object.fromEntries(Object.entries(box).map(([k,v]) => [k,round(v)]));

function elementBounds(beat, shot, capture, cut, time) {
  const frame = Math.round(time * FPS) - Math.ceil(beat.start * FPS - 1e-8);
  const { sourceToFilm, frame:crop } = filmProjection(capture,shot,cut);
  const poses = elementPoses(shot.elementAnimations,frame);
  const depths = elementDepths(shot.elementAnimations,frame);
  const boxes = [];
  for (const e of beat.elements ?? []) {
    if (frame < e.firstFrame || frame > e.lastFrame) continue;
    const pose = poses.find(p => p.target === e.id);
    if (pose?.opacity === 0) continue;
    const transform = pose?.transform ? new DOMMatrix(pose.transform) : new DOMMatrix();
    const points = [0,1].flatMap(u => [0,1].map(v => {
      const p = transform.transformPoint({ x:(u-.5)*e.width*capture.width, y:(v-.5)*e.height*capture.height });
      return { x:(e.x+e.width/2)*capture.width+p.x, y:(e.y+e.height/2)*capture.height+p.y };
    }));
    const source = rect(points);
    const clipped = Math.max(crop.x-source.x,crop.y-source.y,source.x+source.width-crop.x-crop.width,
      source.y+source.height-crop.y-crop.height);
    const projected = points.map(p=>sourceToFilm(p.x/capture.width,p.y/capture.height,depths.get(e.id)));
    boxes.push({ subject:'element/'+beat.id+'/'+e.id, box:rect(projected), basis:'recorded-bounds',clipped,
      element:e.id, source });
  }
  return boxes;
}

function layers(ctx,capture,cut,frame,size) {
  const time = frame / FPS;
  const bodies = visibleTitles(cut,time).map(t => ({ subject:'title/'+t.id,
    box:titleBounds(ctx,t,size.width,size.height), text:!t.graphic && !!t.text.trim(), visible:t.opacity !== 0 }));
  const beat = capture.timeline.findLast(b => time >= b.start && time < b.end);
  const shot = beat && !beat.video ? shotAt(capture,cut,time) : null;
  const elements = shot ? elementBounds(beat,shot,capture,cut,time) : [];
  bodies.push(...elements);
  if (beat && cut.subtitles) {
    const source = shot ?? cut.shots.find(s => s.beatId === beat.id);
    if (source?.caption) bodies.push({ subject:'caption/'+beat.id, text:true,
      box:titleBounds(ctx,{text:source.caption,style:source.captionStyle ?? cut.captionStyle},size.width,size.height,true) });
  }
  const active = activeProjections(cut,time);
  const projections = [];
  for (let surface of active) {
    if (surface.source.type === 'element') {
      const element = elements.find(e => e.element === surface.source.target);
      const parent = active.find(p => p.id === surface.parentSurfaceId);
      const resolved = surface.parentSurfaceId ?
        attachProjection(surface,parent,element?.source,capture,size) : surface;
      if (!element || !resolved) {
        bodies.push({ subject:'surface/'+surface.id,basis:'attached' });
        continue;
      }
      surface = resolved;
    }
    projections.push({surface});
  }
  for (const {surface} of projectScene(projections,cut,time,size,shot ?? {zoom:1})) {
    const points = [];
    const {us,vs} = meshGrid(surface,size);
    for (const u of us) for (const v of vs) points.push(projectionPoint(surface,u,v,size));
    bodies.push({subject:'surface/'+surface.id,box:rect(points),basis:'mesh'});
  }
  return bodies;
}

export function inspectLayout(canvas,capture,cut,first,end) {
  const size = frameSize(cut), ctx = canvas.getContext('2d');
  const findings = [], last = new Map(), skipped = new Set(), measured = new Set();
  for (let frame=first;frame<end;frame++) {
    for (const {subject,box,basis,visible,clipped} of layers(ctx,capture,cut,frame,size)) {
      if (!box) { skipped.add(subject); continue; }
      if (visible === false) continue;
      measured.add(subject);
      const invalid = Object.values(box).some(v => !Number.isFinite(v)) || box.width <= 0 || box.height <= 0;
      const overflow = Math.max(clipped ?? 0,-box.x,-box.y,box.x+box.width-size.width,box.y+box.height-size.height);
      if (!invalid && overflow <= .5) continue;
      const rule = invalid ? 'invalid-transform' : 'overflow';
      const prior = last.get(rule+subject);
      const evidence = { box:simple(box),stage:size,basis:basis ?? 'text',overflow:round(overflow),
        ...(clipped > .5 ? { sourceCrop:round(clipped) } : {}) };
      if (prior?.end === frame) {
        prior.end++;
        if (evidence.overflow > prior.evidence.overflow) { prior.evidence=evidence; prior.worst=frame; }
      } else {
        const item = { rule,subject,start:frame,end:frame+1,worst:frame,severity:invalid?'error':'warning',evidence };
        findings.push(item); last.set(rule+subject,item);
      }
    }
  }
  return { findings, skipped:[...skipped], measured:[...measured], frames:end-first };
}

function luminance(pixels,i) {
  const linear = byte => byte <= 10 ? byte/3294.6 : ((byte/255+.055)/1.055)**2.4;
  return .2126*linear(pixels[i])+.7152*linear(pixels[i+1])+.0722*linear(pixels[i+2]);
}

export function inspectPixels(canvas,capture,cut,frame) {
  const size = frameSize(cut);
  const thumb = document.createElement('canvas');
  const scale = 480 / Math.max(canvas.width,canvas.height);
  thumb.width = Math.round(canvas.width*scale); thumb.height = Math.round(canvas.height*scale);
  const ctx=thumb.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(canvas,0,0,thumb.width,thumb.height);
  const contrast = [];
  for (const layer of layers(ctx,capture,cut,frame,size)) {
    if (!layer.text || layer.visible === false) continue;
    const b = layer.box;
    const x = Math.max(0,Math.floor(b.x/size.width*thumb.width)), y=Math.max(0,Math.floor(b.y/size.height*thumb.height));
    const w=Math.min(thumb.width,Math.ceil((b.x+b.width)/size.width*thumb.width))-x;
    const h=Math.min(thumb.height,Math.ceil((b.y+b.height)/size.height*thumb.height))-y;
    if (w<1 || h<1) continue;
    const data=ctx.getImageData(x,y,w,h).data;
    const levels=[];
    for (let i=0;i<data.length;i+=4) levels.push(luminance(data,i));
    levels.sort((a,b)=>a-b);
    const ratio = (levels[Math.floor(levels.length*.97)]+.05)/(levels[Math.floor(levels.length*.03)]+.05);
    contrast.push({subject:layer.subject,ratio:round(ratio)});
  }
  const data = thumb.toDataURL('image/jpeg',.91).split(',')[1];
  thumb.width=32; thumb.height=18;
  ctx.drawImage(canvas,0,0,32,18);
  const pixels=ctx.getImageData(0,0,32,18).data;
  const light=Array.from({length:576},(_,i) => Math.round(luminance(pixels,4*i)*255));
  return {frame,data,contrast,light,mimeType:'image/jpeg'};
}

export async function contactSheet(frames, title) {
  const canvas = document.createElement('canvas');
  const cols = Math.min(3,frames.length), rows = Math.ceil(frames.length/cols);
  const w = 366, h = 244;
  canvas.width=cols*w+16;canvas.height=rows*h+64;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#0c1015';ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.fillStyle='#e7edf5';ctx.font='650 18px "Studio Inter"';
  ctx.fillText(title,18,32,canvas.width-36);
  for (const [i,f] of frames.entries()) {
    const img = new Image();
    img.src='data:image/jpeg;base64,'+f.data;
    await img.decode();
    const scale=Math.min((w-16)/img.width,198/img.height);
    const x=(i%cols)*w+16, y=Math.floor(i/cols)*h+51;
    ctx.fillStyle='#030609';ctx.fillRect(x,y,w-16,198);
    ctx.drawImage(img,x+(w-16-img.width*scale)/2,y+(198-img.height*scale)/2,img.width*scale,img.height*scale);
    ctx.fillStyle='#b8d5ef';ctx.font='500 13px "Studio Inter"';
    ctx.fillText(f.frame+'    '+f.seconds.toFixed(3)+'s    '+f.sources.map(s=>s.id+' · '+s.frame).join('   '),x,y+220,w-16);
  }
  return canvas.toDataURL('image/jpeg',.94).split(',')[1];
}
