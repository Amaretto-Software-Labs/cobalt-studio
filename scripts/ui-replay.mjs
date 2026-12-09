// SPDX-License-Identifier: MIT
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { gzipSync, gunzipSync } from 'node:zlib';
import { cameraFrame, outputSize, shotAt, sourceTimeAt } from '../studio/composition.mjs';

const require = createRequire(import.meta.url);
const bundle = path.join(path.dirname(require.resolve('rrweb')), 'rrweb.umd.min.cjs');
export const replayFile = 'ui-replay.json.gz';

// Keep the loaded fonts and images with the take. The original stage has a temporary URL.
export function collectAssets(page) {
  const assets = {};
  const pending = [];
  page.on('response', response => {
    const type = response.headers()['content-type'] ?? '';
    if (response.ok() && /^(image\/|font\/|application\/(?:font|woff)|text\/css)/i.test(type)) {
      pending.push(response.body().then(bytes => {
        assets[response.url()] = { type, data: bytes.toString('base64') };
      }).catch(() => {})); // Chromium can discard a response when navigation cancels it.
    }
  });
  return async () => { await Promise.all(pending); return assets; };
}

export async function beginUiRecording(page) {
  await page.addScriptTag({ path: bundle });
  await page.evaluate(() => {
    window.studioUiEvents = [];
    window.stopStudioUiRecording = rrweb.record({
      emit: event => window.studioUiEvents.push(event),
      inlineStylesheet: true, collectFonts: true,
    });
  });
}

export async function saveUiRecording(page, take, start, getAssets) {
  const events = await page.evaluate(() => {
    window.stopStudioUiRecording();
    return window.studioUiEvents;
  });
  if (!events.some(event => event.type === 2)) throw new Error('The UI recording is missing its initial document.');
  const bytes = gzipSync(JSON.stringify({ start, events, assets: await getAssets() }));
  await writeFile(path.join(take, replayFile), bytes);
  return createHash('sha256').update(bytes).digest('hex');
}

export async function openUiReplay(browser, videoPath, capture, cut) {
  const bytes = await readFile(path.join(path.dirname(videoPath), replayFile));
  if (createHash('sha256').update(bytes).digest('hex') !== capture.uiReplaySha256) {
    throw new Error('The recorded UI has changed. Restore the original UI recording to export this take.');
  }
  const { events, assets, start } = JSON.parse(gunzipSync(bytes, { maxOutputLength: 64 * 1024 * 1024 }));
  const page = await browser.newPage({ viewport: { width: capture.width, height: capture.height },
    colorScheme: capture.colorScheme ?? 'dark', serviceWorkers: 'block' });
  await page.context().route('**/*', route => {
    const asset = assets[route.request().url()];
    return asset && ['image', 'stylesheet', 'font'].includes(route.request().resourceType())
      ? route.fulfill({ contentType: asset.type, body: Buffer.from(asset.data, 'base64'), headers: { 'Access-Control-Allow-Origin': '*' } })
      : route.abort();
  });
  await page.setContent('<!doctype html><style>body{margin:0}iframe{display:block;border:0}</style>');
  await page.addStyleTag({ path: require.resolve('rrweb/dist/style.css') });
  await page.addStyleTag({ content: `
    .replayer-mouse { z-index: 1; pointer-events: none; transition: none; }
    .replayer-mouse:not([style*="left"]), .replayer-mouse::after { display: none; }
  ` });
  await page.addScriptTag({ path: bundle });
  await page.evaluate(({ events, start }) => {
    const player = new rrweb.Replayer(events, { mouseTail: false, useVirtualDom: false, pauseAnimation: false });
    const animationStarts = new WeakMap();
    window.seekUi = async time => {
      player.pause(Math.max(1, start - events[0].timestamp + time * 1000));
      const doc = document.querySelector('iframe').contentDocument;
      await doc.fonts.ready;
      for (const animation of doc.getAnimations()) {
        if (!animationStarts.has(animation)) {
          animationStarts.set(animation, time);
          animation.pause();
        }
        animation.currentTime = (time - animationStarts.get(animation)) * 1000;
      }
    };
    return window.seekUi(0);
  }, { events, start });
  const output = outputSize(cut);
  const cdp = await page.context().newCDPSession(page);
  return async time => {
    const shot = shotAt(capture, cut, time);
    const frame = cameraFrame(capture, shot, cut);
    const x = Math.max(0, Math.floor(frame.x));
    const y = Math.max(0, Math.floor(frame.y));
    const width = Math.min(capture.width, Math.ceil(frame.x + frame.width)) - x;
    const height = Math.min(capture.height, Math.ceil(frame.y + frame.height)) - y;
    const beat = capture.timeline.findLast(beat => beat.start <= time);
    await page.evaluate(time => window.seekUi(time), sourceTimeAt(beat, time));
    if (width <= 0 || height <= 0) return { data: null };
    // Chromium paints the visible CSS rectangle at this scale. Its layout viewport stays fixed.
    const perspective = shot.tiltX || shot.tiltY ? 1.5 : 1;
    const scale = perspective * Math.min(output.width / frame.width, output.height / frame.height);
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true,
      clip: { x, y, width, height, scale } });
    return { data, bounds: { x, y, width, height } };
  };
}
