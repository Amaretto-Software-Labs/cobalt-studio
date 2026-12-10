// SPDX-License-Identifier: MIT
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { gzipSync, gunzipSync } from 'node:zlib';
import { cameraFrame, FPS, outputSize, shotAt, sourceTimeAt } from '../studio/composition.mjs';
import { isDepthAnimation, isElementId } from '../studio/element-animations.mjs';
import { activeProjections } from '../studio/projection-surfaces.mjs';
import { elementDepths } from '../studio/element-depth.mjs';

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
        if (!element.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
        const rect = element.getBoundingClientRect();
        const x = Math.max(0, rect.left);
        const y = Math.max(0, rect.top);
        const width = Math.min(innerWidth, rect.right) - x;
        const height = Math.min(innerHeight, rect.bottom) - y;
        if (width <= 0 || height <= 0) continue;
        if (current.has(id)) { duplicates.add(id); continue; }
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
    .studio-depth-isolated .replayer-mouse { visibility: hidden !important; }
    .studio-depth-isolated iframe { color-scheme: var(--studio-layer-color-scheme); }
  ` });
  await page.addScriptTag({ path: bundle });
  await page.evaluate(({ events, start }) => {
    const player = new rrweb.Replayer(events, { mouseTail: false, useVirtualDom: false, pauseAnimation: false, triggerFocus: false });
    const { EventType, IncrementalSource, MouseInteractions } = rrweb;
    const focusEvents = events.filter(event => event.type === EventType.FullSnapshot ||
      (event.type === EventType.IncrementalSnapshot && event.data.source === IncrementalSource.MouseInteraction &&
      [MouseInteractions.Focus, MouseInteractions.Blur].includes(event.data.type)));
    const animationStarts = new WeakMap();
    let authored = [];
    let isolation;
    window.setDepthIsolation = (selectors, omitted) => {
      if (!isolation) return;
      const { doc, styles, targets, marker, inline } = isolation;
      for (const [element, value] of inline) element.style.setProperty('visibility', value, 'important');
      inline.clear();
      if (selectors === null) {
        doc.adoptedStyleSheets = doc.adoptedStyleSheets.filter(sheet => sheet !== styles);
        for (const { element } of targets.values()) element.removeAttribute(marker);
        document.documentElement.classList.remove('studio-depth-isolated');
        isolation = undefined;
        return;
      }
      const shown = targets.get(selectors);
      // Chromium supplies an opaque canvas color when an iframe and its host use different color schemes.
      if (shown) document.documentElement.style.setProperty('--studio-layer-color-scheme',
        doc.defaultView.getComputedStyle(doc.documentElement).colorScheme);
      document.documentElement.classList.toggle('studio-depth-isolated', Boolean(shown));
      const hidden = [...targets.entries()].filter(([id, target]) => target !== shown &&
        (shown ? shown.element.contains(target.element) && target.hideFromPlate : omitted.includes(id)))
        .map(([, target]) => target);
      // Inline important declarations outrank the masking stylesheet.
      for (const element of doc.querySelectorAll('[style*="visibility" i]')) {
        const hiddenByPass = (shown && !shown.element.contains(element)) || hidden.some(target => target.element.contains(element));
        if (!hiddenByPass || element.style?.getPropertyPriority('visibility') !== 'important') continue;
        inline.set(element, element.style.getPropertyValue('visibility'));
        element.style.setProperty('visibility', 'hidden', 'important');
      }
      const hide = selector => `${selector}, ${selector}::before, ${selector}::after`;
      const rules = hidden.map(({ selector }) => hide(`:is(${selector}, ${selector} *)`));
      if (shown) rules.push(hide(`:not(:is(${shown.selector}, ${shown.selector} *))`));
      styles.replaceSync(`${rules.join(',')} { visibility: hidden !important } ` +
        (shown ? `${shown.selector} { visibility: visible !important } html, body { background: transparent !important; }` : ''));
    };
    window.seekUi = async ({ time, poses = [], depths = [], projectionTargets = [], trimTop = 0 }) => {
      for (const animation of authored) animation.cancel();
      authored = [];
      window.setDepthIsolation(null);
      const timestamp = Math.max(events[0].timestamp + 1, start + time * 1000);
      player.pause(timestamp - events[0].timestamp);
      const doc = document.querySelector('iframe').contentDocument;
      // Restore the recorded focus even when the path to this frame removed it from the iframe.
      const focus = focusEvents.findLast(event => event.timestamp <= timestamp);
      const target = focus?.type === EventType.IncrementalSnapshot && focus.data.type === MouseInteractions.Focus
        ? player.getMirror().getNode(focus.data.id) : null;
      if (doc.activeElement !== target) {
        doc.activeElement?.blur();
        if (target?.isConnected) target.focus?.({ preventScroll: true });
      }
      await doc.fonts.ready;
      for (const animation of doc.getAnimations()) {
        // rrweb applies recorded DOM changes in batches. Let CSS resolve to the recorded
        // style without depending on which earlier frames started a native transition.
        if (animation instanceof doc.defaultView.CSSTransition) {
          animation.cancel();
          continue;
        }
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
      const targets = new Map();
      let marker;
      const layers = [];
      const depthByTarget = new Map(depths);
      for (const target of new Set([...depthByTarget.keys(), ...projectionTargets])) {
        const depth = depthByTarget.get(target);
        const selector = `[data-studio-element="${CSS.escape(target)}"]`;
        const elements = [...doc.querySelectorAll(selector)].filter(element =>
          element !== doc.documentElement && element !== doc.body &&
          element.checkVisibility({ opacityProperty: true, visibilityProperty: true }));
        if (elements.length !== 1) continue;
        const rect = elements[0].getBoundingClientRect();
        const x = Math.max(0, Math.floor(rect.left - 24));
        const y = Math.max(Math.ceil(trimTop), Math.floor(rect.top - 24));
        const width = Math.min(doc.defaultView.innerWidth, Math.ceil(rect.right + 24)) - x;
        const height = Math.min(doc.defaultView.innerHeight, Math.ceil(rect.bottom + 24)) - y;
        if (rect.width <= 0 || rect.height <= 0 || width <= 0 || height <= 0) continue;
        if (!marker) {
          do { marker = 'data-studio-depth-' + crypto.getRandomValues(new Uint32Array(1))[0]; }
          while (doc.querySelector(`[${marker}]`));
        }
        elements[0].setAttribute(marker, String(targets.size));
        targets.set(target, { selector: `[${marker}="${targets.size}"]`, element: elements[0], hideFromPlate: depth !== undefined });
        layers.push({ target, depth, bounds: { x, y, width, height },
          elementBounds: { x: rect.left, y: rect.top, width: rect.width, height: rect.height } });
      }
      if (layers.length) {
        const styles = new doc.defaultView.CSSStyleSheet();
        doc.adoptedStyleSheets = [...doc.adoptedStyleSheets, styles];
        isolation = { doc, styles, targets, marker, inline: new Map() };
      }
      return layers;
    };
    return window.seekUi({ time: 0 });
  }, { events, start });
  const cdp = await page.context().newCDPSession(page);
  return async (time, capture = sourceCapture, activeCut = cut, { fullStage = false } = {}) => {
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
    const depths = [...elementDepths(shot.elementAnimations, clipFrame)];
    const projections = activeProjections(activeCut, time);
    const named = projections.filter(surface => surface.source.type === 'element');
    const captureSurfaces = projections.filter(surface => ['capture', 'crop'].includes(surface.source.type));
    const needsProjectionPlate = captureSurfaces.length > 0;
    const projectionTargets = [...new Set(named.map(surface => surface.source.target))];
    const lifted = named.filter(surface => surface.breakout);
    const originalLift = lifted.filter(surface => !surface.parentSurfaceId).map(surface => surface.source.target);
    const layers = await page.evaluate(input => window.seekUi(input), {
      time: sourceTimeAt(beat, time), poses, depths, projectionTargets, trimTop: capture.trimTop,
    });
    if (width <= 0 || height <= 0) return { data: null };
    // Chromium paints the visible CSS rectangle at this scale. Its layout viewport stays fixed.
    const perspective = shot.tiltX || shot.tiltY ? 1.5 : 1;
    const scale = perspective * Math.min(output.width / frame.width, output.height / frame.height);
    const bounds = { x, y, width, height };
    const screenshot = async (rectangle, scale) => (await cdp.send('Page.captureScreenshot', {
      format: 'png', captureBeyondViewport: true, clip: { ...rectangle, scale },
    })).data;
    if (!layers.length && !needsProjectionPlate) return { data: await screenshot(bounds, scale), bounds };
    const depthLayers = layers.filter(layer => layer.depth !== undefined);
    const hiddenDepth = depthLayers.map(layer => layer.target);
    await page.evaluate(omitted => window.setDepthIsolation('', omitted), [...hiddenDepth, ...originalLift]);
    const data = await screenshot(bounds, scale);
    const fullBounds = { x: 0, y: 0, width: capture.width, height: capture.height };
    const cropped = width !== capture.width || height !== capture.height;
    const stageScale = Math.min(1, 1280 / capture.width);
    const stageData = fullStage && cropped ? await screenshot(fullBounds, stageScale) : undefined;
    let projectionPlate;
    const projectionPlates = [];
    if (needsProjectionPlate) {
      await page.evaluate(omitted => window.setDepthIsolation('', omitted), originalLift);
      projectionPlate = { bounds: fullBounds, data: !cropped && !hiddenDepth.length ? data : await screenshot(fullBounds, stageScale) };
      for (const { id } of captureSurfaces) {
        const attached = lifted.filter(surface => surface.parentSurfaceId === id).map(surface => surface.source.target);
        if (!attached.length) continue;
        await page.evaluate(omitted => window.setDepthIsolation('', omitted), [...originalLift, ...attached]);
        projectionPlates.push({ id, bounds: fullBounds, data: await screenshot(fullBounds, stageScale) });
      }
    }
    const layerArea = layers.reduce((sum, { bounds }) => sum + bounds.width * bounds.height, 0);
    const layerScale = Math.min(scale, Math.sqrt(2 * output.width * output.height / layerArea));
    await cdp.send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
    try {
      for (const layer of layers) {
        await page.evaluate(target => window.setDepthIsolation(target, []), layer.target);
        const { width, height } = layer.bounds;
        layer.data = await screenshot(layer.bounds, Math.min(layerScale, 4096 / Math.max(width, height)));
      }
    } finally {
      await cdp.send('Emulation.setDefaultBackgroundColorOverride');
      await page.evaluate(() => window.setDepthIsolation(null));
    }
    return { data, bounds, depthLayers, stageData, projectionPlate, projectionPlates,
      projectionLayers: layers.filter(layer => projectionTargets.includes(layer.target)) };
  };
}

function elementPoses(animations = [], frame) {
  const poses = new Map();
  for (const animation of animations) {
    if (isDepthAnimation(animation)) continue;
    const { target, preset, startFrame, durationFrames } = animation;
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
