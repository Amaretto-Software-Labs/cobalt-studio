// SPDX-License-Identifier: MIT
import { StreamThumbnail } from './stream-thumbnail.jsx';
import { VIDEO_FPS } from './video-clips.mjs';
import { hostMediaUrl } from './host.mjs';
import React, { useState } from 'react';

export function ClipThumbnail({ capture, beat, video = beat?.video }) {
  const [failed, setFailed] = useState(null);
  if (!video && (!capture?.id || !beat)) return null;
  if (globalThis.studioHost?.embedded) {
    const src = video ? hostMediaUrl('/media/videos/' + video.asset) : capture.videoUrl;
    const start = video ? video.inFrame / VIDEO_FPS : beat.sourceStart ?? beat.start;
    return src && <StreamThumbnail src={src} time={start + .25 / VIDEO_FPS} />;
  }
  const query = video ? { asset: video.asset, frame: String(video.inFrame) } : { take: capture.id, clip: beat.id };
  const src = hostMediaUrl('/media/clip-thumbnail?' + new URLSearchParams(query));
  if (failed === src) return null;
  return <img className="clip-thumbnail" src={src} alt="" draggable={false} loading="lazy"
    decoding="async" onError={() => setFailed(src)} />;
}
