// SPDX-License-Identifier: MIT
import React from 'react';
import { Music } from 'lucide-react';
import { VIDEO_FPS } from './video-clips.mjs';
import './audio-track.css';

const clipLength = clip => clip.outFrame - clip.inFrame;

export function audioLanes(clips) {
  const lanes = [];
  for (const clip of clips.toSorted((a, b) => a.startFrame - b.startFrame)) {
    const lane = lanes.find(lane => {
      const previous = lane.at(-1);
      return previous.startFrame + clipLength(previous) <= clip.startFrame;
    });
    if (lane) lane.push(clip);
    else lanes.push([clip]);
  }
  return lanes;
}

export function AudioTracks({ lanes, scale, position, selected, select, busy }) {
  const frames = scale * VIDEO_FPS;
  return lanes.map((lane, index) => <React.Fragment key={index}>
    <span className="timeline-label"><Music size={13} aria-hidden="true" />{index ? 'Audio ' + (index + 1) : 'Audio'}</span>
    <div className="audio-track" style={{ '--playhead': position + '%' }}>
      {lane.map(clip => <button key={clip.id} type="button" className="audio-clip" title={clip.name}
        aria-label={'Select audio: ' + clip.name} aria-pressed={selected === clip.id} disabled={busy}
        style={{ left: clip.startFrame / frames * 100 + '%', width: clipLength(clip) / frames * 100 + '%' }}
        onClick={() => select(clip)}>{clip.name}</button>)}
      <span className="playhead" aria-hidden="true" />
    </div>
  </React.Fragment>);
}
