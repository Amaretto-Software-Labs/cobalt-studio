// SPDX-License-Identifier: MIT
import path from 'node:path';
import { launch, watchChild } from './child-command.mjs';
import { validateAudioClips } from '../studio/audio-clips.mjs';
import { verifyAudio } from '../studio/audio-store.mjs';
import { audioStart, mixClips } from '../studio/audio-mix.mjs';
import { PER_FRAME } from '../studio/film-clock.mjs';

function automation(clip) {
  if (!clip.ducks?.length) return [];
  // The expression consists only of validated numbers and fixed operators.
  const factors = clip.ducks.map(({from,start,end,to,depth}) => {
    const x = '(n+' + audioStart(clip) + ')';
    const ramp = start === from ? 'gte(' + x + ',' + start + ')' : '(' + x + '-' + from + ')/' + (start-from);
    return '(' + depth + '*clip(min(' + ramp + ',(' + to + '-' + x + ')/' + (to-end) + '),0,1))';
  });
  const volume = '(1-' + factors.join('-') + ')';
  return ["aeval=exprs='val(0)*" + volume + '|val(1)*' + volume + "':channel_layout=stereo"];
}

export function audioMixArgs(clips, audioDir, totalFrames, webm, mix, mode = 'film') {
  if (!clips.length) return ['-an'];
  validateAudioClips(clips);
  const samples = frames => frames * PER_FRAME;
  const inputs = [], chains = [], labels = [];
  const first = mode === 'film' ? 1 : 0;
  for (const [index, clip] of mixClips(clips,mix).entries()) {
    inputs.push('-protocol_whitelist', 'file', '-f', 'wav', '-i', path.join(audioDir, clip.asset));
    const filters = [
      `atrim=start_sample=${samples(clip.inFrame)}:end_sample=${samples(clip.outFrame)}`,
      'asetpts=PTS-STARTPTS', `volume=${clip.volume}`, ...(mix ? automation(clip) : []),
    ];
    if (clip.fadeIn) filters.push(`afade=t=in:ss=0:ns=${samples(clip.fadeIn)}`);
    if (clip.fadeOut) filters.push(`afade=t=out:ss=${samples(clip.outFrame - clip.inFrame - clip.fadeOut)}:ns=${samples(clip.fadeOut)}`);
    const delay = audioStart(clip);
    if (delay) filters.push(`adelay=${delay}S:all=1`);
    const label = `[clip${index}]`;
    chains.push(`[${index + first}:a]${filters.join(',')}${label}`);
    labels.push(label);
  }
  // FFmpeg 6 can lose the stereo layout after aeval and amix. The meter needs it for channel weighting.
  const meter = mode === 'meter' ? ',aformat=channel_layouts=stereo,ebur128=peak=true:framelog=verbose' : '';
  chains.push(`${labels.join('')}amix=inputs=${clips.length}:normalize=0,apad,atrim=end_sample=${samples(totalFrames)}${meter}[mix]`);
  const result = [...inputs, '-filter_complex', chains.join(';'), '-map', '[mix]'];
  if (mode === 'film') result.push('-c:a', webm ? 'libopus' : 'aac', '-b:a', '192k');
  return result;
}

export async function inspectMix(dir, { audioClips, mix, frames }, signal) {
  if (!Number.isSafeInteger(frames) || frames < 1 || frames > 24*60*60*4 || !audioClips?.length || audioClips.length > 256)
    throw new Error('Choose a nonempty audio mix of up to four hours and 256 clips.');
  const args = audioMixArgs(audioClips,path.join(dir,'audio'),frames,false,mix,'meter');
  await verifyAudio(dir,{ audioClips });
  const child = launch('ffmpeg',['-hide_banner','-nostats','-nostdin',...args,'-f','null','-'],
    { detached:process.platform !== 'win32', stdio:['ignore','ignore','pipe'] });
  const job = watchChild(child,signal,120000);
  let log = '';
  child.stderr.on('data', chunk => { log = (log+chunk).slice(-4096); });
  await job.done;
  return parseLoudnessSummary(log);
}

export function parseLoudnessSummary(log) {
  // FFmpeg 5 also prints an empty summary when it initializes the filter graph.
  const summary = log.slice(log.lastIndexOf('Summary:'));
  const value = re => {
    const match = summary.match(re);
    if (!match) throw new Error('FFmpeg did not return a loudness summary.');
    return match[1] === '-inf' ? null : Number(match[1]);
  };
  const peak = value(/Peak:\s*(-inf|-?[\d.]+) dB/);
  const lufs = value(/Integrated loudness:\s*I:\s*(-inf|-?[\d.]+) LUFS/);
  return { peak, lufs, clipping:peak !== null && peak >= 0 };
}
