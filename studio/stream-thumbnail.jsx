// SPDX-License-Identifier: MIT
import React, { useEffect, useRef } from 'react';

// Limit media decoders on long timelines. Read the same authenticated URL as Film.
const waiting = new Set();
let active = 0;
function pump() {
  while (active < 2 && waiting.size) {
    const next = waiting.values().next().value;
    waiting.delete(next);
    active++;
    next(() => { active--; pump(); });
  }
}

function enqueue(canvas, src, time) {
  let cancel;
  function open(release) {
    const video = document.createElement('video');
    const timer = setTimeout(() => close(false), 15000);
    function close(success) {
      clearTimeout(timer);
      video.onerror = video.onloadedmetadata = video.onseeked = null;
      video.removeAttribute('src');
      video.load();
      if (!success) canvas.hidden = true;
      cancel = null;
      release();
    }
    cancel = () => close(true);
    video.muted = video.playsInline = true;
    video.preload = 'auto';
    video.onloadedmetadata = () => {
      video.currentTime = Math.max(0, Math.min(time, video.duration - .001));
    };
    video.onerror = () => close(false);
    video.onseeked = () => {
      if (!video.videoWidth || !video.videoHeight) return close(false);
      const scale = 136 / Math.max(video.videoWidth, video.videoHeight);
      canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
      canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
      try {
        canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
        canvas.dataset.ready = 'true';
        close(true);
      } catch { close(false); }
    };
    video.src = src;
  }
  waiting.add(open);
  pump();
  return () => { waiting.delete(open); cancel?.(); };
}

export function StreamThumbnail({ src, time }) {
  const ref = useRef(null);
  useEffect(() => {
    const canvas = ref.current;
    canvas.hidden = false;
    delete canvas.dataset.ready;
    canvas.width = 120;
    let cancel;
    const visible = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      visible.disconnect();
      cancel = enqueue(canvas, src, time);
    }, { rootMargin:'120px' });
    visible.observe(canvas);
    return () => { visible.disconnect(); cancel?.(); };
  }, [src,time]);
  return <canvas ref={ref} className="clip-thumbnail" aria-hidden="true" width="120" height="68" />;
}
