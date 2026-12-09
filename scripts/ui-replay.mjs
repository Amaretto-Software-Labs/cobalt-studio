// SPDX-License-Identifier: MIT
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { gzipSync, gunzipSync } from 'node:zlib';
import { cameraFrame, FPS, outputSize, shotAt, sourceTimeAt } from '../studio/composition.mjs';
import { isElementId } from '../studio/element-animations.mjs';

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

export async function beginElementCapture(page) {
  await page.evaluate(() => {
    const observed = new Map();
    const sample = () => {
      const timestamp = performance.timeOrigin + performance.now();
      const current = new Map();
      const duplicates = new Set();
      for (const element of document.querySelectorAll('[data-studio-element]')) {
        const id = element.getAttribute('data-studio-element');
        if (current.has(id)) { duplicates.add(id); continue; }
        if (!element.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
        const rect = element.getBoundingClientRect();
        const x = Math.max(0, rect.left);
        const y = Math.max(0, rect.top);
        const width = Math.min(innerWidth, rect.right) - x;
        const height = Math.min(innerHeight, rect.bottom) - y;
        if (width <= 0 || height <= 0) continue;
        const label = element.getAttribute('data-studio-label')?.trim().slice(0, 120) || id;
        current.set(id, { id, label, x: x / innerWidth, y: y / innerHeight, width: width / innerWidth, height: height / innerHeight });
      }
      for (const [id, element] of current) {
        if (duplicates.has(id)) continue;
        const previous = observed.get(id);
        if (previous) previous.lastSeen = timestamp;
        else observed.set(id, { ...element, firstSeen: timestamp, lastSeen: timestamp });
      }
    };
    const timer = setInterval(sample, 80);
    window.readStudioElements = () => {
      sample();
      const elements = [...observed.values()];
      observed.clear();
      return elements;
    };
    const stop = window.stopStudioUiRecording;
    window.stopStudioUiRecording = () => { clearInterval(timer); stop(); };
  });
}

export async function readUiElements(page, { origin, clipStart }) {
  const elements = await page.evaluate(() => window.readStudioElements?.() ?? []);
  const firstClipFrame = Math.ceil(clipStart * FPS - 1e-8);
  return elements.filter(({ id }) => isElementId(id)).slice(0, 128).map(({ firstSeen, lastSeen, ...element }) => {
    const firstFrame = Math.max(0, Math.floor((firstSeen - origin) * FPS / 1000 + 1e-8) - firstClipFrame);
    const lastFrame = Math.max(firstFrame, Math.floor((lastSeen - origin) * FPS / 1000 + 1e-8) - firstClipFrame);
    return { ...element, firstFrame, lastFrame };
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

export async function openUiReplay(browser, videoPath, sourceCapture, cut) {
  const bytes = await readFile(path.join(path.dirname(videoPath), replayFile));
  if (createHash('sha256').update(bytes).digest('hex') !== sourceCapture.uiReplaySha256) {
    throw new Error('The recorded UI has changed. Restore the original UI recording to export this take.');
  }
  const { events, assets, start } = JSON.parse(gunzipSync(bytes, { maxOutputLength: 64 * 1024 * 1024 }));
  const page = await browser.newPage({ viewport: { width: sourceCapture.width, height: sourceCapture.height },
    colorScheme: sourceCapture.colorScheme ?? 'dark', serviceWorkers: 'block' });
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
    let authored = [];
    window.seekUi = async ({ time, poses = [] }) => {
      for (const animation of authored) animation.cancel();
      authored = [];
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
      for (const pose of poses) {
        const matches = [...doc.querySelectorAll('[data-studio-element]')]
          .filter(element => element.getAttribute('data-studio-element') === pose.target &&
            element.checkVisibility({ opacityProperty: true, visibilityProperty: true }));
        if (matches.length !== 1) continue;
        const [element] = matches;
        const keyframes = [];
        if (pose.opacity !== undefined) {
          keyframes.push({ opacity: Number(doc.defaultView.getComputedStyle(element).opacity) * pose.opacity });
        }
        if (pose.transform) keyframes.push({ transform: pose.transform, composite: 'add' });
        for (const keyframe of keyframes) {
          const animation = element.animate([keyframe, keyframe], { duration: 1, fill: 'both' });
          animation.pause();
          animation.currentTime = 0;
          authored.push(animation);
        }
      }
    };
    return window.seekUi({ time: 0 });
  }, { events, start });
  const cdp = await page.context().newCDPSession(page);
  return async (time, capture = sourceCapture, activeCut = cut) => {
    const shot = shotAt(capture, activeCut, time);
    if (!shot) return {};
    const output = outputSize(activeCut);
    const frame = cameraFrame(capture, shot, activeCut);
    const x = Math.max(0, Math.floor(frame.x));
    const y = Math.max(0, Math.floor(frame.y));
    const width = Math.min(capture.width, Math.ceil(frame.x + frame.width)) - x;
    const height = Math.min(capture.height, Math.ceil(frame.y + frame.height)) - y;
    const beat = capture.timeline.findLast(beat => beat.start <= time) ?? capture.timeline[0];
    const firstFrame = Math.ceil(beat.start * FPS - 1e-8);
    const clipFrame = Math.max(0, Math.round(time * FPS) - firstFrame);
    const poses = elementPoses(shot.elementAnimations, clipFrame);
    await page.evaluate(input => window.seekUi(input), { time: sourceTimeAt(beat, time), poses });
    if (width <= 0 || height <= 0) return { data: null };
    // Chromium paints the visible CSS rectangle at this scale. Its layout viewport stays fixed.
    const perspective = shot.tiltX || shot.tiltY ? 1.5 : 1;
    const scale = perspective * Math.min(output.width / frame.width, output.height / frame.height);
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true,
      clip: { x, y, width, height, scale } });
    return { data, bounds: { x, y, width, height } };
  };
}

function elementPoses(animations = [], frame) {
  const poses = new Map();
  for (const { target, preset, startFrame, durationFrames } of animations) {
    const elapsed = frame - startFrame;
    if (elapsed < 0 || elapsed >= durationFrames) continue;
    const progress = elapsed / durationFrames;
    const eased = progress * progress * (3 - 2 * progress);
    const pose = poses.get(target) ?? { target };
    if (preset === 'fade-in' || preset === 'slide-up') pose.opacity = (pose.opacity ?? 1) * eased;
    const transform = preset === 'slide-up' ? `translateY(${(1 - eased) * 24}px)`
      : preset === 'pulse' ? `scale(${1 + 0.1 * Math.sin(Math.PI * progress) ** 2})` : '';
    if (transform) pose.transform = [pose.transform, transform].filter(Boolean).join(' ');
    poses.set(target, pose);
  }
  return [...poses.values()];
}
