// SPDX-License-Identifier: MIT
import { z } from 'zod';
import { curves } from '../studio/motion.mjs';
import { buses } from '../studio/audio-mix.mjs';

const obj = z.strictObject;
const frame = z.number().int().nonnegative();
const unit = z.number().min(0).max(1);
const id = z.string().min(1).max(200);
const digest = z.string().regex(/^[a-f0-9]{64}$/);
const angle = z.number().min(-360).max(360);
const scale = z.number().min(.25).max(4), offset = z.number().min(-8).max(8);
const sceneKey = {frame,curve:z.enum(curves),yawDegrees:angle};
const modelKeys = z.array(obj({...sceneKey,x:offset,y:offset,z:offset,scale})).max(128);
const camera = obj({ yawDegrees:angle, endYawDegrees:angle, zoom:scale,
  keys:z.array(obj({...sceneKey,zoom:scale})).max(128) });
const key = obj({ frame, x:unit, y:unit, opacity:unit, curve:z.enum(curves),
  path:obj({x1:unit,y1:unit,x2:unit,y2:unit}).optional() });
const anchor = obj({ tick:frame.optional(), cue:id.optional(), offsetSamples:z.int().optional() }).nullable();
const style = obj({ color:z.string(),color2:z.string(),preset:id,intensity:unit,speed:z.number(),scrim:z.boolean(),
  weight:z.int(),fontSize:z.int(),feather:frame.max(180),entrance:z.enum(['fade','reveal','stagger']),entranceFrames:frame }).partial();
const graphic = obj({ subtitle:z.string(),note:z.string(),opaque:z.boolean(),slowdown:z.number(),delay:frame,
  rows:z.array(obj({label:z.string().max(64),ms:z.number().positive()})).min(1).max(8) }).partial();
const cue = obj({id,name:z.string(),tick:frame.optional(),frame:frame.optional()});
const clock = obj({ milliBpm:z.int(), originFrame:frame, snap:z.boolean(), subdivision:z.int(), cues:z.array(cue).max(256) }).partial();
const mix = obj({main:unit,voice:unit,music:unit,effects:unit,duck:unit,attackFrames:frame,releaseFrames:frame}).partial();

export const filmEdits = z.array(z.discriminatedUnion('type',[
  obj({ type:z.literal('scene'), id, camera:camera.partial().optional(), variant:id.optional(), saveAs:id.optional(),
    seed:frame.max(65535).optional(),modelKeys:modelKeys.optional(),samples:z.int().optional(), shutterFrames:unit.optional() }),
  obj({ type:z.literal('slip'), id, inFrame:frame }),
  obj({ type:z.literal('title'), id, text:z.string().max(300).optional(),x:unit.optional(),y:unit.optional(),
    align:z.enum(['left','center','right']).optional(),startFrame:frame.optional(),durationFrames:frame.optional(),
    lane:frame.optional(),anchor:anchor.optional(),style:style.optional(),graphic:graphic.optional(),
    keys:z.array(key).max(128).optional() }),
  obj({ type:z.literal('clock'), clock }),
  obj({ type:z.literal('mix'), mix }),
  obj({ type:z.literal('audio'),id,bus:z.enum(buses).optional(),volume:unit.optional(),anchor:anchor.optional() }),
  obj({ type:z.literal('dismiss'),fingerprint:digest,reason:z.string().trim().min(1).max(200).nullable() }),
])).min(1).max(100);

export const inspectSchema = { cut:id.optional() };
export const applySchema = { cut:id, expectedRevision:digest, edits:filmEdits };
export const reviewSchema = { cut:id, expectedRevision:digest, frames:z.array(frame).min(1).max(16),
  edits:filmEdits.optional(), compare:z.boolean().optional() };
