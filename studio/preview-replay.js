// SPDX-License-Identifier: MIT
import { useEffect, useRef, useState } from 'react';
import { hostFetch } from './host.mjs';

const cacheBytes = 64 * 1024 * 1024;
const noFrames = [];
const imageBytes = image => image.width * image.height * 4;
const pixelBytes = picture => imageBytes(picture.image) + (picture.stageImage ? imageBytes(picture.stageImage) : 0) +
  (picture.projection?.image && picture.projection.image !== picture.image ? imageBytes(picture.projection.image) : 0) +
  [...(picture.depthLayers ?? []), ...(picture.projection?.layers ?? []), ...(picture.projection?.plates ?? [])].reduce((sum, layer) => sum + imageBytes(layer.image), 0);

async function decode(blob) {
  const url = URL.createObjectURL(blob);
  const image = new Image();
  try {
    image.src = url;
    await image.decode();
    return image;
  } finally { URL.revokeObjectURL(url); }
}

function decodePng(data) {
  const bytes = Uint8Array.fromBase64 ? Uint8Array.fromBase64(data) :
    Uint8Array.from(atob(data), character => character.charCodeAt(0));
  return decode(new Blob([bytes], { type: 'image/png' }));
}

async function requestPicture(captureId, cut, frame, fullStage, signal) {
  const response = await hostFetch('/api/replay-frame', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ captureId, cut, frame, ...(fullStage ? { fullStage: true } : {}) }), signal,
  });
  if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error ?? 'Could not render the recorded UI.');
  if (response.headers.get('Content-Type')?.startsWith('application/json')) {
    const { bounds, data, depthLayers = [], stageData, projectionLayers = [], projectionPlate, projectionPlates = [] } = await response.json();
    const decodeLayers = layers => Promise.all(layers.map(async ({ data, ...layer }) => ({ ...layer, image: await decodePng(data) })));
    const [image, stageImage, decoded, layers, plate, plates] = await Promise.all([
      decodePng(data),
      stageData ? decodePng(stageData) : undefined,
      decodeLayers(depthLayers), decodeLayers(projectionLayers),
      projectionPlate?.data ? decodePng(projectionPlate.data) : undefined, decodeLayers(projectionPlates),
    ]);
    return { image, bounds, depthLayers: decoded, stageImage,
      projection: { image: plate ?? (projectionPlate ? image : undefined), bounds: projectionPlate?.bounds, layers, plates } };
  }
  const bounds = JSON.parse(response.headers.get('X-Studio-Frame-Bounds'));
  if (!bounds) throw new Error('The recorded UI frame is unavailable.');
  return { image: await decode(await response.blob()), bounds };
}

export function useReplayPictures(captureId, cut, frames, fullStage) {
  const [, refresh] = useState(0);
  const state = useRef(null);

  useEffect(() => {
    if (!captureId) {
      state.current = null;
      return;
    }
    const controller = new AbortController();
    const cache = new Map();
    const session = { captureId, cut, fullStage, cache, desired: noFrames, error: '', pump };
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
        const picture = await requestPicture(captureId, cut, frame, fullStage, controller.signal);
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
  }, [captureId, cut, fullStage]);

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
  }, [captureId, cut, frames, fullStage]);

  return state.current?.captureId === captureId && state.current.cut === cut && state.current.fullStage === fullStage ? state.current : null;
}
