// SPDX-License-Identifier: MIT
import { ClipThumbnail } from './clip-thumbnail.jsx';
import React, { useRef, useState } from 'react';
import { Box, Video } from 'lucide-react';
import { clipFrames, fitsLane, trimVideo, VIDEO_FPS } from './video-clips.mjs';

export function VideoLanes({ cut, scale, selected, select, edit, busy, position }) {
  const grip = useRef(null);
  const [draft, setDraft] = useState(null), [error, setError] = useState('');
  function begin(e, item, mode) {
    if (busy || e.button !== 0 || !e.isPrimary) return;
    const node = e.currentTarget;
    select(item);
    setError('');
    grip.current = { item, mode, pointer: e.pointerId, x: e.clientX, width: node.closest('.video-lane').clientWidth };
    node.setPointerCapture(e.pointerId);
  }
  function move(e) {
    const g = grip.current;
    if (!g || g.pointer !== e.pointerId) return;
    const delta = Math.round((e.clientX - g.x) / g.width * scale * VIDEO_FPS);
    const { item } = g;
    let next;
    if (g.mode === 'move') {
      const row = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-video-lane]');
      next = { ...item, lane: Number(row?.dataset.videoLane ?? item.lane), startFrame: Math.max(0, item.startFrame + delta) };
    } else if (g.mode === 'in') {
      const trim = Math.max(-Math.min(item.startFrame, item.video.inFrame), Math.min(clipFrames(item.video) - 1, delta));
      next = { ...item, startFrame: item.startFrame + trim, video: trimVideo(item.video, item.video.inFrame + trim, item.video.outFrame) };
    } else next = { ...item, video: trimVideo(item.video, item.video.inFrame, item.video.outFrame + delta) };
    g.next = next; setDraft(next);
  }
  function finish(e) {
    const g = grip.current;
    if (!g || g.pointer !== e.pointerId) return;
    grip.current = null; setDraft(null);
    if (!g.next || busy || e.type !== 'pointerup') return;
    if (fitsLane(cut.videoLanes[g.next.lane - 1], g.next)) edit(g.item, g.next);
    else setError('That time range is occupied on this lane.');
  }
  const pointer = { onPointerMove: move, onPointerUp: finish, onPointerCancel: finish, onLostPointerCapture: finish };
  return <>{(cut.videoLanes ?? []).map((lane, i) => <React.Fragment key={i}>
    <span className="timeline-label"><Video size={13} aria-hidden="true" />Video {i + 1}</span>
    <div className="video-lane" data-video-lane={i + 1} style={{'--playhead':position + '%'}}>
      {lane.map(clip => {
        const item = { ...clip, lane: i + 1 }, shown = draft?.id === clip.id ? draft : item;
        return <div key={clip.id} className={'video-block' + (clip.id === selected ? ' selected' : '')}
          style={{left: shown.startFrame / VIDEO_FPS / scale * 100 + '%', width: clipFrames(shown.video) / VIDEO_FPS / scale * 100 + '%'}}>
          <button type="button" className="video-block-body" title={clip.video.name} disabled={busy}
            onPointerDown={e => begin(e, item, 'move')} {...pointer} onClick={e => { if (!e.detail) select(item); }}><ClipThumbnail video={clip.video} />{clip.video.scene && <Box size={12} aria-hidden="true" />}<span>{clip.video.name}</span></button>
          {['in','out'].map(edge => <span key={edge} className={'video-edge ' + edge} title={'Trim ' + edge}
            onPointerDown={e => begin(e, item, edge)} {...pointer} />)}
        </div>;
      })}
      <span className="playhead" aria-hidden="true" />
    </div></React.Fragment>).reverse()}
    {error && <span className="lane-error" role="alert">{error}</span>}
  </>;
}
