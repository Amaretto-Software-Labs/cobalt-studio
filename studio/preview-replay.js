// SPDX-License-Identifier: MIT
import { useEffect, useRef, useState } from 'react';
import { hostFetch } from './host.mjs';

const cacheBytes = 64 * 1024 * 1024;
const noFrames = [];
const pixelBytes = picture => picture.image.width * picture.image.height * 4;

async function requestPicture(captureId, cut, frame, signal) {
  const response = await hostFetch('/api/replay-frame', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ captureId, cut, frame }), signal,
  });
  if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error ?? 'Could not render the recorded UI.');
  const bounds = JSON.parse(response.headers.get('X-Studio-Frame-Bounds'));
  if (!bounds) throw new Error('The recorded UI frame is unavailable.');
  const url = URL.createObjectURL(await response.blob());
  const image = new Image();
  try {
    image.src = url;
    await image.decode();
    return { image, bounds };
  } finally { URL.revokeObjectURL(url); }
}

export function useReplayPictures(captureId, cut, frames) {
  const [, refresh] = useState(0);
  const state = useRef(null);

  useEffect(() => {
    if (!captureId) {
      state.current = null;
      return;
    }
    const controller = new AbortController();
    const cache = new Map();
    const session = { captureId, cut, cache, desired: noFrames, error: '', pump };
    state.current = session;
    let pending = false;
    let bytes = 0;

    async function pump() {
      if (pending || controller.signal.aborted) return;
      const frame = session.desired.find(frame => !cache.has(frame));
      if (frame === undefined) return;
      pending = true;
      if (session.error) {
        session.error = '';
        refresh(value => value + 1);
      }
      try {
        const picture = await requestPicture(captureId, cut, frame, controller.signal);
        if (controller.signal.aborted) return;
        bytes += pixelBytes(picture);
        cache.set(frame, picture);
        for (const [oldFrame, oldPicture] of cache) {
          if (bytes <= cacheBytes) break;
          if (session.desired.includes(oldFrame)) continue;
          bytes -= pixelBytes(oldPicture);
          cache.delete(oldFrame);
        }
        refresh(value => value + 1);
      } catch (error) {
        if (controller.signal.aborted) return;
        if (session.desired.includes(frame)) {
          session.error = error.message;
          refresh(value => value + 1);
          return;
        }
      } finally { pending = false; }
      void pump();
    }

    return () => controller.abort();
  }, [captureId, cut]);

  useEffect(() => {
    const session = state.current;
    if (!session) return;
    session.desired = frames;
    for (const frame of frames) {
      const current = session.cache.get(frame);
      if (!current) continue;
      session.cache.delete(frame);
      session.cache.set(frame, current);
    }
    void session.pump();
  }, [captureId, cut, frames]);

  return state.current?.captureId === captureId && state.current.cut === cut ? state.current : null;
}
