// SPDX-License-Identifier: MIT
import path from 'node:path';
import { captureForCut, FPS, validateCut } from '../studio/composition.mjs';
import { openUiReplay } from './ui-replay.mjs';

export function createReplayPreview(projectDir) {
  let browser, render, captureId, idle;
  let queue = Promise.resolve();

  async function close() {
    const current = browser;
    browser = render = captureId = undefined;
    await current?.close();
  }

  return (source, cut, frame, fullStage, response) => {
    if (!source.uiReplaySha256 || !Number.isSafeInteger(frame) || frame < 0) throw new Error('Invalid UI replay frame.');
    validateCut(cut, source);
    const capture = captureForCut(source, cut);
    const time = frame / FPS;
    if (time >= capture.duration) throw new Error('The requested frame is outside this take.');
    const job = queue.then(async () => {
      if (response.destroyed) return;
      clearTimeout(idle);
      try {
        if (captureId !== source.id || !browser?.isConnected()) {
          await close();
          // Match Publish's rasterizer so lifting and restoring a translucent layer is seek-stable.
          const { launchRenderer } = await import('./export-cut.mjs');
          browser = await launchRenderer();
          render = await openUiReplay(browser, path.join(projectDir, 'takes', source.id, 'demo.mp4'), source);
          captureId = source.id;
        }
        const { bounds, data, depthLayers, stageData, projectionLayers, projectionPlate, projectionPlates } = await render(time, capture, cut, { fullStage });
        if (!data) return response.writeHead(204).end();
        if (depthLayers?.length || projectionLayers?.length || projectionPlate) {
          response.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
          const plate = projectionPlate?.data === data ? { bounds: projectionPlate.bounds } : projectionPlate;
          return response.end(JSON.stringify({ bounds, data, depthLayers, stageData, projectionLayers, projectionPlate: plate, projectionPlates }));
        }
        response.writeHead(200, {
          'Content-Type': 'image/png', 'Cache-Control': 'no-store', 'X-Studio-Frame-Bounds': JSON.stringify(bounds),
        });
        response.end(Buffer.from(data, 'base64'));
      } catch (error) {
        await close();
        throw error;
      } finally {
        idle = setTimeout(() => { void close().catch(() => {}); }, 20000);
        idle.unref();
      }
    });
    queue = job.catch(() => {});
    return job;
  };
}
