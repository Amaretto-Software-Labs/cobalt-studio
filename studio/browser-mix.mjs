// SPDX-License-Identifier: MIT
import { mixClips, audioStart, levelAt } from './audio-mix.mjs';
import { validateAudioClips } from './audio-clips.mjs';
import { PER_FRAME, SAMPLES } from './film-clock.mjs';
import { step, stereoMeter } from './signal-meter.mjs';
import { soundText as t } from './sound-text.mjs';

// Imports and synthesized clips both use 16-bit stereo PCM. Skip FFmpeg's
// optional metadata chunks. Read active spans in blocks, never a four-hour mix.
async function wav(response, expectedFrames) {
  if (!response.ok) throw new Error(t.measureFailed);
  const file=await response.blob();
  const view=new DataView(await file.slice(0,65536).arrayBuffer());
  const tag=offset=>view.getUint32(offset);
  const word=offset=>view.getUint32(offset,true);
  const half=offset=>view.getUint16(offset,true);
  if (view.byteLength<44 || tag(0)!==0x52494646 || tag(8)!==0x57415645 || word(4)+8!==file.size)
    throw new Error(t.measureFailed);
  let normalized=false;
  for (let i=12;i+8<=view.byteLength;) {
    const size=word(i+4),start=i+8;
    if (tag(i)===0x666d7420 && size>=16 && start+16<=view.byteLength)
      normalized=half(start)===1 && half(start+2)===2 && word(start+4)===SAMPLES &&
        half(start+12)===4 && half(start+14)===16;
    if (tag(i)===0x64617461 && normalized && start+size<=file.size && size%4===0 &&
        Math.ceil(size/(PER_FRAME*4))===expectedFrames) return file.slice(start,start+size);
    i=start+size+(size%2);
  }
  throw new Error(t.measureFailed);
}

async function mixSpan(clip,file,blockStart,left,right) {
  const start = audioStart(clip);
  const length = (clip.outFrame-clip.inFrame)*PER_FRAME;
  const from = Math.max(0,blockStart-start);
  const until = Math.min(length,blockStart+left.length-start);
  const offset = clip.inFrame*PER_FRAME;
  const bytes = await file.slice((offset+from)*4,(offset+until)*4).arrayBuffer();
  const samples = new Int16Array(bytes);
  const fadeIn=clip.fadeIn*PER_FRAME, fadeOut=clip.fadeOut*PER_FRAME;
  for (let i=0;i<samples.length;i+=2) {
    const local=from+i/2, time=start+local;
    const fade=local<fadeIn ? local/fadeIn : local>length-fadeOut ? (length-local)/fadeOut : 1;
    const gain=clip.volume*fade*(clip.ducks?.length ? levelAt(clip.ducks,time) : 1)/32768;
    left[time-blockStart]+=gain*samples[i];
    right[time-blockStart]+=gain*samples[i+1];
  }
}

export async function inspectPlaybackMix({ audioClips,mix,frames },signal,fetchMedia) {
  if (!Number.isSafeInteger(frames) || frames<1 || frames>345600 || !audioClips?.length || audioClips.length>256)
    throw new Error(t.measureFailed);
  validateAudioClips(audioClips);
  const clips=mixClips(audioClips,mix);
  const files=new Map(), meter=stereoMeter();
  const length=frames*PER_FRAME;
  const left=new Float32Array(SAMPLES),right=new Float32Array(SAMPLES);
  const ends = c=>audioStart(c)+(c.outFrame-c.inFrame)*PER_FRAME;
  for (let pos=0;pos<length;pos+=SAMPLES) {
    signal.throwIfAborted();
    left.fill(0); right.fill(0);
    for (const clip of clips) {
      if (audioStart(clip)>=Math.min(pos+SAMPLES,length) || ends(clip)<=pos) continue;
      if (!files.has(clip.asset)) {
        const response=await fetchMedia('/media/audio/'+clip.asset,{signal});
        files.set(clip.asset,await wav(response,clip.frames));
      }
      signal.throwIfAborted();
      await mixSpan(clip,files.get(clip.asset),pos,left,right);
    }
    const n=Math.min(SAMPLES,length-pos);
    for (let i=0;i<n;i+=step)
      meter.add(left.subarray(i,Math.min(i+step,n)),right.subarray(i,Math.min(i+step,n)));
    for (const key of files.keys()) if (!clips.some(c=>c.asset===key && ends(c)>pos+SAMPLES)) files.delete(key);
    await new Promise(resolve=>setTimeout(resolve,0));
  }
  signal.throwIfAborted();
  return meter.finish();
}
