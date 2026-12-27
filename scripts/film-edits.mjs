// SPDX-License-Identifier: MIT
import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';
import { captureForCut, outputSize, validateCut } from '../studio/composition.mjs';
import { getElementCut } from '../studio/element-catalog.mjs';
import { filmFrames } from '../studio/review-rules.mjs';
import { placeVideo, slipVideo, videoPlacement } from '../studio/video-clips.mjs';
import { defaultClock, linkAnchor, retime } from '../studio/film-clock.mjs';
import { defaultMix } from '../studio/audio-mix.mjs';
import { sceneDigest } from '../studio/scene-store.mjs';
import { elementRevision } from './element-edits.mjs';
import { applySchema, reviewSchema, inspectSchema } from './film-schema.mjs';
import { inspectMedia, reviewFilm } from './film-review.mjs';
import { prepareScene } from './scene-media.mjs';

function checkRevision(project, expected) {
  if (expected !== elementRevision(project)) throw Object.assign(
    new Error('The project changed. Inspect the film again before previewing or applying edits.'), {code:'stale_project'});
}

export function inspectFilm(project, body) {
  const cut = getElementCut(project,z.strictObject(inspectSchema).parse(body).cut);
  const capture = captureForCut(project.capture,cut);
  const track = (capture?.timeline ?? []).map(b => ({id:b.id,startFrame:Math.ceil(b.start*24-1e-8),
    endFrame:Math.ceil(b.end*24-1e-8),lane:0,video:b.video}));
  for (const [index,lane] of (cut.videoLanes ?? []).entries())
    for (const {id,startFrame,video} of lane)
      track.push({id,startFrame,endFrame:startFrame+video.outFrame-video.inFrame,lane:index+1,video});
  return { revision:elementRevision(project), presentations:Object.keys(project.cuts), cut:cut.id, title:cut.title,
    fps:24, total:filmFrames(capture,cut),size:outputSize(cut),track, titles:cut.titles ?? [],audio:cut.audioClips ?? [],
    clock:cut.clock,mix:cut.mix,dismissals:cut.dismissals ?? [] };
}

function editVideo(cut, edit) {
  const ref = videoPlacement(cut,edit.id);
  if (!ref) throw new Error('Unknown video clip.');
  if (edit.type === 'slip') return placeVideo(cut,ref,{ ...ref,video:slipVideo(ref.video,edit.inFrame) });
  const scene = ref.video.scene;
  if (!scene) throw new Error('This clip has no editable 3D source.');
  const saved = scene.variants?.find(v=>v.name===edit.variant);
  if (edit.variant && !saved) throw new Error('Unknown saved camera.');
  const camera = { ...(saved?.camera ?? scene.camera), ...edit.camera };
  const changed = { ...scene, camera, samples:edit.samples ?? scene.samples,
    shutterFrames:edit.shutterFrames ?? scene.shutterFrames };
  if (edit.seed!==undefined) changed.seed=edit.seed;
  if (edit.modelKeys!==undefined) changed.modelKeys=edit.modelKeys;
  if (edit.saveAs) changed.variants = [...(scene.variants ?? []).filter(v=>v.name!==edit.saveAs),{name:edit.saveAs,camera}];
  return placeVideo(cut,ref,{...ref,video:{...ref.video,scene:changed}});
}

function editLayer(cut, edit) {
  const { type,id,anchor,graphic,style,...changes } = edit;
  const audio = type === 'audio', key = audio ? 'audioClips' : 'titles';
  const layers = [...(cut[key] ?? [])], index = layers.findIndex(item => item.id === id);
  if (index < 0) throw new Error('Unknown ' + type + ' layer.');
  const layer = { ...layers[index], ...changes };
  if (style) layer.style = { ...layer.style, ...style };
  if (graphic) {
    if (!layer.graphic) throw new Error('Choose a benchmark graphic.');
    layer.graphic = { ...layer.graphic, ...graphic };
  }
  layers[index] = anchor === undefined ? layer : linkAnchor(layer,cut.clock,anchor,audio);
  return { ...cut,[key]:layers };
}

function change(cut, edit) {
  if (edit.type === 'scene' || edit.type === 'slip') return editVideo(cut,edit);
  if (edit.type === 'clock') return retime(cut,{ ...(cut.clock ?? defaultClock),...edit.clock });
  if (edit.type === 'mix') return { ...cut,mix:{ ...(cut.mix ?? defaultMix),...edit.mix } };
  if (edit.type === 'dismiss') {
    const dismissals = (cut.dismissals ?? []).filter(d=>d.fingerprint!==edit.fingerprint);
    if (edit.reason) dismissals.push({ fingerprint:edit.fingerprint,reason:edit.reason });
    return { ...cut,dismissals };
  }
  return editLayer(cut,edit);
}

function candidate(project, body) {
  checkRevision(project,body.expectedRevision);
  const base = getElementCut(project,body.cut);
  const cut = (body.edits ?? []).reduce(change,base);
  validateCut(cut,project.capture);
  return {base,cut};
}

export async function previewFilm(dir,project,input,verify,signal) {
  const body = z.strictObject(reviewSchema).parse(input);
  const {base,cut} = candidate(project,body);
  const media = await inspectMedia(dir,project.capture,base);
  const options = {revision:body.expectedRevision,frames:body.frames,media,signal};
  const before = body.compare && body.edits ? await reviewFilm(dir,project,base,options) : undefined;
  const result = await reviewFilm(dir,project,cut,{...options,verify});
  return { ...result, before, candidate:!!body.edits };
}

export async function reviewDraft(dir,project,body,signal) {
  const { cut, frames, verify, compare } = body;
  validateCut(cut,project.capture);
  const base = getElementCut(project,cut.id);
  const changed = !isDeepStrictEqual(base,cut);
  const revision = elementRevision(project);
  const baseFrames = filmFrames(captureForCut(project.capture,base),base);
  const result = await reviewFilm(dir,project,cut,{
    frames,verify:verify === true,signal,
    revision:changed ? elementRevision({...project,cuts:{...project.cuts,[cut.id]:cut}}) : revision,
  });
  const comparable = frames.filter(f=>f < baseFrames);
  if (compare && changed && comparable.length)
    result.before = await reviewFilm(dir,project,base,{frames:comparable,signal,revision});
  return { ...result, candidate:changed };
}

export async function applyFilm(dir,current,input,signal) {
  const body = z.strictObject(applySchema).parse(input);
  const {base,cut} = candidate(current,body);
  if (isDeepStrictEqual(base,cut)) return {project:current,changedCuts:[]};
  const ids = new Set(body.edits.filter(e=>e.type==='scene').map(e=>e.id));
  const rendered = new Map();
  for (const id of ids) {
    const {video} = videoPlacement(cut,id);
    const digest = sceneDigest(video.scene);
    if (digest === sceneDigest(videoPlacement(base,id).video.scene)) continue;
    if (!rendered.has(digest)) rendered.set(digest,await prepareScene(dir,video.scene,outputSize(cut),{signal}));
    video.asset = rendered.get(digest).asset;
  }
  await inspectMedia(dir,current.capture,cut);
  signal?.throwIfAborted();
  const project = { ...current,cuts:{...current.cuts,[cut.id]:cut},exports:{...current.exports} };
  delete project.exports[cut.id];
  return {project,changedCuts:[cut.id]};
}
