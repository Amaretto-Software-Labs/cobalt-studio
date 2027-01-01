// SPDX-License-Identifier: MIT
import { openUiReplay } from './ui-replay.mjs';
import { chromium } from '@playwright/test';
import { audioMixArgs } from './mix.mjs';
import { launch } from './child-command.mjs';
import { renderedSize, readRgbaFrames } from './rendered-video.mjs';
import { approvedFrames } from './scene-media.mjs';
import { sceneFit } from '../studio/scene-clip.mjs';
import { mkdir, readFile, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { filmDuration, renderVideos } from '../studio/video-clips.mjs';
import { videoColor } from './video-color.mjs';
import { TEXT_FONT_FILE } from '../studio/text-layers.mjs';
import { FPS, outputSize, validateCut, captureForCut, sourceTimeAt } from '../studio/composition.mjs';

const mp4Input = ['-protocol_whitelist', 'file', '-f', 'mov', '-enable_drefs', '0'];

function startFfmpeg(args, stdio) {
  const process = launch('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-nostdin', ...args], { stdio });
  let diagnostics = '';
  process.stderr.on('data', chunk => { diagnostics = (diagnostics + chunk).slice(-4096); });
  const done = new Promise((resolve, reject) => {
    process.once('error', reject);
    process.once('close', code => {
      if (code === 0) resolve();
      else reject(new Error(diagnostics.trim() || `FFmpeg exited with code ${code}.`));
    });
  });
  done.catch(() => {});
  return { process, done };
}

async function* readJpegBatches(stream, batchSize) {
  const endMarker = Buffer.from([0xff, 0xd9]);
  let pending = Buffer.alloc(0);
  let batch = [];
  for await (const chunk of stream) {
    pending = Buffer.concat([pending, chunk]);
    let end;
    while ((end = pending.indexOf(endMarker)) !== -1) {
      batch.push({ data: pending.subarray(0, end + 2).toString('base64') });
      pending = pending.subarray(end + 2);
      if (batch.length === batchSize) {
        yield batch;
        batch = [];
      }
    }
  }
  if (pending.length) throw new Error('FFmpeg returned an incomplete source frame.');
  if (batch.length) yield batch;
}

export async function openFramePage(browser, size, background) {
  const page = await browser.newPage({ viewport: size, serviceWorkers: 'block' });
  await page.route('**/*', route => route.abort());
  const site = 'http://127.0.0.1/author/';
  await page.route(site, route => route.fulfill({ contentType: 'text/html',
    body: '<!doctype html><meta charset="utf-8"><canvas></canvas>' }));
  for (const name of ['composition.mjs', 'film-settings.mjs', 'film-clock.mjs', 'frame-analysis.mjs', 'review-rules.mjs', 'element-poses.mjs', 'film-camera.mjs', 'film-background.mjs', 'film-screen.mjs',
    'screen-gpu.mjs', 'cut-timing.mjs', 'create-cuts.mjs', 'validate-cut.mjs',
    'audio-clips.mjs', 'audio-mix.mjs', 'sound.mjs', 'presentations.mjs', 'effects.mjs', 'element-animations.mjs', 'element-depth.mjs', 'video-clips.mjs', 'scene-clip.mjs', 'scene-motion.mjs', 'text-layers.mjs', 'text-font.mjs', 'motion.mjs', 'motion-kernel.mjs', 'benchmark.mjs', 'text-shader.mjs',
    'radiant.mjs', 'radiant-library.mjs', 'script-video.mjs', 'projection-surfaces.mjs', 'projection-renderer.mjs', 'projection-gpu.mjs', 'projection-shaders.mjs', TEXT_FONT_FILE]) {
    const body = await readFile(new URL('../studio/' + name, import.meta.url));
    await page.route(site + name, route => route.fulfill({
      contentType: name === TEXT_FONT_FILE ? 'font/woff2' : 'text/javascript', body,
    }));
  }
  await page.route(site + 'radiant/*.txt', async route => {
    const slug = new URL(route.request().url()).pathname.split('/').pop();
    if (!/^[a-z0-9-]+\.txt$/.test(slug)) return route.abort();
    const body = await readFile(new URL('../studio/radiant/' + slug, import.meta.url));
    await route.fulfill({ contentType: 'text/plain', body });
  });
  await page.goto(site);
  await page.evaluate(async ({ size, image }) => {
    const background = image ? await createImageBitmap(await (await fetch(image)).blob()) : null;
    const { FPS, renderFrame } = await import('./composition.mjs');
    const { loadTextFont } = await import('./text-layers.mjs');
    const { loadRadiantPreset, radiantPresets } = await import('./radiant.mjs');
    await loadTextFont();
    const canvas = document.querySelector('canvas');
    canvas.width = size.width;
    canvas.height = size.height;
    const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: true });
    window.renderCutFrames = async (input, frame, capture, cut) => {
      await Promise.all(radiantPresets(cut).map(loadRadiantPreset));
      const frames = [];
      async function decode(data, options) {
        const raw = typeof data === 'object' ? data : null;
        if (raw) data = raw.rgba;
        const bytes = Uint8Array.fromBase64 ? Uint8Array.fromBase64(data) :
          Uint8Array.from(atob(data), character => character.charCodeAt(0));
        if (raw) return createImageBitmap(new ImageData(new Uint8ClampedArray(bytes.buffer), raw.width, raw.height));
        return createImageBitmap(new Blob([bytes]), options);
      }
      for (const [index, { data, bounds, layers = [], depthLayers = [], projectionLayers = [], projectionPlate, projectionPlates = [] }] of input.entries()) {
        const source = data ? await decode(data) : null;
        const videos = new Map();
        const depthPictures = [];
        const projection = { layers: [], plates: [], bounds: projectionPlate?.bounds };
        try {
          for (const layer of layers) videos.set(layer.id, await decode(layer.data));
          // WebGL samples straight alpha here. ImageBitmap controls premultiplication at decode time.
          for (const { data, ...layer } of depthLayers) {
            depthPictures.push({ ...layer, image: await decode(data, { premultiplyAlpha: 'none' }) });
          }
          if (projectionPlate) projection.image = projectionPlate.data === data ? source : await decode(projectionPlate.data);
          for (const { data, ...layer } of projectionLayers) projection.layers.push({ ...layer, image: await decode(data) });
          for (const { data, ...plate } of projectionPlates) projection.plates.push({ ...plate, image: await decode(data) });
          renderFrame(ctx, source, capture, cut, (frame + index) / FPS, bounds, background, videos, depthPictures, projection);
          frames.push(canvas.toDataURL('image/jpeg', 0.96).split(',')[1]);
        } finally {
          source?.close();
          for (const video of videos.values()) video.close();
          if (projection.image !== source) projection.image?.close();
          for (const layer of [...depthPictures, ...projection.layers, ...projection.plates]) layer.image.close();
        }
      }
      return frames;
    };
  }, { size, image: background ? "data:application/octet-stream;base64," + background.toString("base64") : null });
  return page;
}

async function* replayFrames(browser, videoPath, capture, cut, total) {
  const render = await openUiReplay(browser, videoPath, capture, cut);
  for (let frame = 0; frame < total; frame++) {
    const time = frame / FPS;
    const beat = capture.timeline.findLast(b => b.start <= time);
    yield [beat?.video || (!beat && cut.pictureStartFrame) ? {} : await render(time)];
  }
}

async function* editedVideoFrames(videoPath, timeline, total) {
  yield* emptyFrames(Math.min(total, Math.round((timeline[0]?.start ?? 0) * FPS)));
  for (const beat of timeline) {
    const first = Math.ceil(beat.start * FPS - 1e-8);
    const count = Math.min(total, Math.ceil(beat.end * FPS - 1e-8)) - first;
    if (count <= 0) continue;
    if (beat.video) { yield* emptyFrames(count); continue; }
    const sourceFrame = Math.floor(sourceTimeAt(beat, first / FPS) * FPS + 1e-8);
    const available = Math.max(1, Math.ceil(beat.sourceEnd * FPS - 1e-8) - sourceFrame);
    const decoder = startFfmpeg(['-threads', '2', '-ss', String(sourceFrame / FPS), ...mp4Input, '-i', path.resolve(videoPath),
      '-map', '0:v:0', '-an', '-vf', `fps=${FPS},trim=end_frame=${available},tpad=stop_mode=clone:stop=${count}`,
      '-frames:v', String(count), '-f', 'image2pipe', '-c:v', 'mjpeg', '-q:v', '2', '-threads', '2', 'pipe:1'],
    ['ignore', 'pipe', 'pipe']);
    try {
      yield* readJpegBatches(decoder.process.stdout, 12);
      await decoder.done;
    } finally {
      if (decoder.process.exitCode === null) decoder.process.kill();
      await decoder.done.catch(() => {});
    }
  }
}

function* emptyFrames(count) {
  for (let offset = 0; offset < count; offset += 12) yield Array.from({ length: Math.min(12, count - offset) }, () => ({}));
}

async function* clipImages(file, firstFrame) {
  const size = await renderedSize(file);
  const output = size
    ? ['-vf', 'scale=' + size.width + ':' + size.height, '-pix_fmt', 'rgba', '-f', 'rawvideo']
    : ['-f', 'image2pipe', '-c:v', 'mjpeg', '-q:v', '2'];
  const decoder = startFfmpeg(['-threads', '2', '-ss', String(firstFrame / FPS), ...mp4Input, '-i', file, '-map', '0:v:0',
    '-an', ...output, '-threads', '2', 'pipe:1'], ['ignore', 'pipe', 'pipe']);
  try {
    if (size) yield* readRgbaFrames(decoder.process.stdout, size);
    else for await (const batch of readJpegBatches(decoder.process.stdout, 1)) yield batch[0].data;
    await decoder.done;
  } finally {
    if (decoder.process.exitCode === null) decoder.process.kill();
    await decoder.done.catch(() => {});
  }
}

async function* layerImages(videosDir, layer, cut, { sample = false, onSceneFrame, signal } = {}) {
  const { video, frame, id } = layer;
  if (!video.scene) {
    yield* clipImages(path.join(videosDir, video.asset), frame);
    return;
  }
  const size = sceneFit(outputSize(cut));
  const count = sample ? 1 : video.outFrame - frame;
  const report = metadata => onSceneFrame?.({ id, ...metadata });
  for await (const pixels of approvedFrames(path.dirname(videosDir), video.scene, size, frame, count, signal, report))
    yield { ...size, rgba: pixels.toString('base64') };
}

async function* withVideoLayers(picture, tailFrames, capture, cut, videosDir, options) {
  const readers = new Map();
  let frame = 0;
  try {
    for (const batches of [picture, emptyFrames(tailFrames)]) {
      for await (const batch of batches) {
        let group = [];
        for (const item of batch) {
          options.signal?.throwIfAborted();
          const layers = renderVideos(capture, cut, frame++ / FPS);
          for (const [id, reader] of readers) {
            if (!layers.some(layer => layer.id === id)) { await reader.return(); readers.delete(id); }
          }
          item.layers = [];
          for (const layer of layers) {
            if (!readers.has(layer.id)) readers.set(layer.id, layerImages(videosDir, layer, cut, options));
            if (layer.video.scene) {
              const { name, inFrame, outFrame } = layer.video;
              options.onSceneStart?.({ name, current: layer.frame - inFrame + 1, total: outFrame - inFrame });
            }
            const { value, done } = await readers.get(layer.id).next();
            if (done) throw new Error('The imported video ended before its saved trim point.');
            item.layers.push({ id: layer.id, data: value });
          }
          group.push(item);
          // Keep uncompressed 4K scene pixels out of multi-frame browser messages.
          if (item.layers.some(layer => layer.data?.rgba)) { yield group; group = []; }
        }
        if (group.length) yield group;
      }
    }
  } finally {
    await Promise.all([...readers.values()].map(reader => reader.return()));
  }
}

export function launchRenderer() {
  return chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ['--disable-gpu-rasterization', '--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
  });
}

export async function exportCut({ videoPath, capture, cut, outputPath, onProgress, background, videosDir, audioDir, onSceneFrame, onSceneStart, signal }) {
  const trimTop = capture?.trimTop ?? 0;
  if (capture && (!Array.isArray(capture.timeline) || !capture.timeline.length || !Number.isFinite(capture.duration) || capture.duration <= 0 ||
      !Number.isInteger(capture.width) || capture.width <= 0 || !Number.isInteger(capture.height) || capture.height <= 0 ||
      !Number.isFinite(trimTop) || trimTop < 0 || trimTop >= capture.height)) {
    throw new Error('Record a valid source before exporting a cut.');
  }
  validateCut(cut, capture);
  const sourceCapture = capture;
  capture = captureForCut(sourceCapture, cut);
  if (!capture || !filmDuration(capture, cut)) throw new Error('Add a title, video or recorded take before exporting.');
  const output = path.resolve(outputPath);
  await mkdir(path.dirname(output), { recursive: true });
  const format = cut.format ?? 'mp4';
  const webm = format === 'webm';
  const partial = `${output}.${randomUUID()}.partial.${format}`;
  let browser;
  let decoder;
  let encoder;
  try {
    signal?.throwIfAborted();
    browser = await launchRenderer();
    const page = await openFramePage(browser, outputSize(cut), background);
    // Manifests round video durations to microseconds. Avoid adding a frame when
    // decimal rounding places an exact source frame count just above an integer.
    const expectedFrames = filmDuration(capture, cut) * FPS;
    const nearest = Math.round(expectedFrames);
    const totalFrames = nearest > 0 && Math.abs(expectedFrames - nearest) < FPS / 1e6 ? nearest : Math.ceil(expectedFrames);
    const pictureFrames = Math.min(totalFrames, Math.ceil(capture.duration * FPS - 1e-8));
    // Sequential decoding avoids repeatedly seeking to earlier keyframes inside the source GOP.
    if (!capture.uiReplaySha256 && capture === sourceCapture) decoder = startFfmpeg([
      '-threads', '2', ...mp4Input, '-i', path.resolve(videoPath), '-map', '0:v:0', '-an',
      '-vf', `fps=${FPS},tpad=stop_mode=clone:stop_duration=0.1`, '-frames:v', String(pictureFrames),
      '-f', 'image2pipe', '-c:v', 'mjpeg', '-q:v', '2', '-threads', '2', 'pipe:1',
    ], ['ignore', 'pipe', 'pipe']);
    encoder = startFfmpeg([
      '-f', 'image2pipe', '-framerate', String(FPS), '-vcodec', 'mjpeg', '-i', 'pipe:0',
      ...audioMixArgs(cut.audioClips ?? [], audioDir, totalFrames, webm, cut.mix),
      '-map', '0:v:0', ...videoColor(), '-threads', '2',
      ...(webm ? ['-c:v', 'libvpx-vp9', '-row-mt', '1', '-cpu-used', '4', '-b:v', '0', '-crf', '28']
        : ['-c:v', 'libx264', '-preset', 'fast', '-crf', '17', '-movflags', '+faststart']),
      partial,
    ], ['pipe', 'ignore', 'pipe']);
    const { stdin } = encoder.process;
    stdin.on('error', () => {});

    let frame = 0;
    const picture = capture.uiReplaySha256 ? replayFrames(browser, videoPath, capture, cut, pictureFrames)
      : decoder ? readJpegBatches(decoder.process.stdout, 12) : editedVideoFrames(videoPath, capture.timeline, pictureFrames);
    const inputs = withVideoLayers(picture, totalFrames - pictureFrames, capture, cut, videosDir, { onSceneFrame, onSceneStart, signal });
    for await (const input of inputs) {
      const encodedFrames = await page.evaluate(
        ({ input, frame, capture, cut }) => window.renderCutFrames(input, frame, capture, cut),
        { input, frame, capture, cut },
      );
      const batch = Buffer.concat(encodedFrames.map(value => Buffer.from(value, 'base64')));
      await new Promise((resolve, reject) => stdin.write(batch, error => error ? reject(error) : resolve()));
      frame += input.length;
      onProgress?.(frame / totalFrames);
    }
    await decoder?.done;
    if (frame !== totalFrames) throw new Error(`Expected ${totalFrames} frames, decoded ${frame}.`);
    stdin.end();
    await encoder.done;
    signal?.throwIfAborted();
    await rename(partial, output);
    return output;
  } finally {
    for (const job of [decoder, encoder]) {
      if (job?.process.exitCode === null && job.process.signalCode === null) {
        // Release blocked pipe reads and writes before waiting for a failed render to terminate.
        job.process.stdin?.destroy();
        job.process.stdout?.destroy();
        job.process.kill();
      }
    }
    await Promise.allSettled([decoder?.done, encoder?.done, browser?.close()]);
    await rm(partial, { force: true });
  }
}

async function sampleSource(render, videoPath, capture, time) {
  const beat = capture.timeline.findLast(b => b.start <= time + 1e-8);
  if (!beat || beat.video || time >= capture.duration) return {};
  if (render) return render(time);
  const frame = Math.floor(sourceTimeAt(beat, time) * FPS + 1e-8);
  const reader = clipImages(videoPath, frame);
  try {
    const { value, done } = await reader.next();
    if (done) throw new Error('The recorded source ended early.');
    return { data: value };
  } finally { await reader.return(); }
}

// Accept the edited timeline, as used by the element preview API.
export async function sampleExportFrames({ videoPath, capture, cut, frames, background, videosDir, onSceneFrame, signal, reviewPage }) {
  capture ??= captureForCut(null, cut);
  const total = Math.ceil(filmDuration(capture, cut) * FPS - 1e-8);
  if (!capture || frames.some(f => !Number.isSafeInteger(f) || f < 0 || f >= total))
    throw new Error('Frame outside presentation.');
  const browser = reviewPage?.context().browser() ?? await launchRenderer();
  try {
    const render = capture.uiReplaySha256 ? await openUiReplay(browser, videoPath, capture, cut) : null;
    const page = reviewPage ?? await openFramePage(browser, outputSize(cut), background);
    const samples = [];
    for (const frame of frames) {
      const time = frame / FPS;
      signal?.throwIfAborted();
      const input = await sampleSource(render, videoPath, capture, time);
      input.layers = [];
      for (const layer of renderVideos(capture, cut, time)) {
        const reader = layerImages(videosDir, layer, cut, { sample: true, signal, onSceneFrame });
        try {
          const { value, done } = await reader.next();
          if (done) throw new Error('The imported video ended before its saved trim point.');
          input.layers.push({ id: layer.id, data: value });
        } finally { await reader.return(); }
      }
      const [data] = await page.evaluate(({ input, frame, capture, cut }) =>
        window.renderCutFrames([input], frame, capture, cut), { input, frame, capture, cut });
      samples.push(reviewPage ? await page.evaluate(async ({ capture,cut,frame }) => {
        const { inspectPixels } = await import('./frame-analysis.mjs');
        return inspectPixels(document.querySelector('canvas'),capture,cut,frame);
      },{capture,cut,frame}) : data);
    }
    return samples;
  } finally { if (!reviewPage) await browser.close(); }
}
