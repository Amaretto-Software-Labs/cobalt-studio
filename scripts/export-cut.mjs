// SPDX-License-Identifier: MIT
import { openUiReplay } from './ui-replay.mjs';
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { mkdir, readFile, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { filmDuration, renderVideos } from '../studio/video-clips.mjs';
import { TEXT_FONT_FILE } from '../studio/text-layers.mjs';
import { FPS, outputSize, validateCut, captureForCut, sourceTimeAt } from '../studio/composition.mjs';

const mp4Input = ['-protocol_whitelist', 'file', '-f', 'mov', '-enable_drefs', '0'];

function startFfmpeg(args, stdio) {
  const process = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-nostdin', ...args], { stdio });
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
  for (const name of ['composition.mjs', 'film-settings.mjs', 'film-camera.mjs', 'film-background.mjs', 'film-screen.mjs',
    'screen-gpu.mjs', 'cut-timing.mjs', 'create-cuts.mjs', 'validate-cut.mjs',
    'audio-clips.mjs', 'presentations.mjs', 'effects.mjs', 'element-animations.mjs', 'element-depth.mjs', 'video-clips.mjs', 'text-layers.mjs', 'text-shader.mjs',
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
        const bytes = Uint8Array.fromBase64 ? Uint8Array.fromBase64(data) :
          Uint8Array.from(atob(data), character => character.charCodeAt(0));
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
  const decoder = startFfmpeg(['-threads', '2', '-ss', String(firstFrame / FPS), ...mp4Input, '-i', file, '-map', '0:v:0',
    '-an', '-f', 'image2pipe', '-c:v', 'mjpeg', '-q:v', '2', '-threads', '2', 'pipe:1'], ['ignore', 'pipe', 'pipe']);
  try {
    for await (const batch of readJpegBatches(decoder.process.stdout, 1)) yield batch[0].data;
    await decoder.done;
  } finally {
    if (decoder.process.exitCode === null) decoder.process.kill();
    await decoder.done.catch(() => {});
  }
}

async function* withVideoLayers(picture, tailFrames, capture, cut, videosDir) {
  const readers = new Map();
  let frame = 0;
  try {
    for (const batches of [picture, emptyFrames(tailFrames)]) {
      for await (const batch of batches) {
        for (const item of batch) {
          const layers = renderVideos(capture, cut, frame++ / FPS);
          for (const [id, reader] of readers) {
            if (!layers.some(layer => layer.id === id)) { await reader.return(); readers.delete(id); }
          }
          item.layers = [];
          for (const layer of layers) {
            if (!readers.has(layer.id)) readers.set(layer.id, clipImages(path.join(videosDir, layer.video.asset), layer.frame));
            const { value, done } = await readers.get(layer.id).next();
            if (done) throw new Error('The imported video ended before its saved trim point.');
            item.layers.push({ id: layer.id, data: value });
          }
        }
        yield batch;
      }
    }
  } finally {
    await Promise.all([...readers.values()].map(reader => reader.return()));
  }
}

// Audio imports use 48 kHz PCM, so each film frame is exactly 2,000 samples.
function audioMixArgs(clips, audioDir, totalFrames, webm) {
  if (!clips.length) return ['-an'];
  const samples = frames => frames * (48000 / FPS);
  const inputs = [];
  const chains = [];
  const labels = [];
  for (const [index, clip] of clips.entries()) {
    inputs.push('-protocol_whitelist', 'file', '-f', 'wav', '-i', path.join(audioDir, clip.asset));
    const filters = [
      `atrim=start_sample=${samples(clip.inFrame)}:end_sample=${samples(clip.outFrame)}`,
      'asetpts=PTS-STARTPTS',
      `volume=${clip.volume}`,
    ];
    if (clip.fadeIn) filters.push(`afade=t=in:ss=0:ns=${samples(clip.fadeIn)}`);
    if (clip.fadeOut) filters.push(`afade=t=out:ss=${samples(clip.outFrame - clip.inFrame - clip.fadeOut)}:ns=${samples(clip.fadeOut)}`);
    if (clip.startFrame) filters.push(`adelay=${samples(clip.startFrame)}S:all=1`);
    const label = `[clip${index}]`;
    chains.push(`[${index + 1}:a]${filters.join(',')}${label}`);
    labels.push(label);
  }
  chains.push(`${labels.join('')}amix=inputs=${clips.length}:normalize=0,apad,atrim=end_sample=${samples(totalFrames)}[mix]`);
  return [...inputs, '-filter_complex', chains.join(';'), '-map', '[mix]', '-c:a', webm ? 'libopus' : 'aac', '-b:a', '192k'];
}

function launchRenderer() {
  return chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ['--disable-gpu-rasterization', '--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
  });
}

export async function exportCut({ videoPath, capture, cut, outputPath, onProgress, background, videosDir, audioDir }) {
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
      ...audioMixArgs(cut.audioClips ?? [], audioDir, totalFrames, webm),
      '-map', '0:v:0', '-pix_fmt', 'yuv420p', '-threads', '2',
      ...(webm ? ['-c:v', 'libvpx-vp9', '-row-mt', '1', '-cpu-used', '4', '-b:v', '0', '-crf', '28']
        : ['-c:v', 'libx264', '-preset', 'fast', '-crf', '17', '-movflags', '+faststart']),
      partial,
    ], ['pipe', 'ignore', 'pipe']);
    const { stdin } = encoder.process;
    stdin.on('error', () => {});

    let frame = 0;
    const picture = capture.uiReplaySha256 ? replayFrames(browser, videoPath, capture, cut, pictureFrames)
      : decoder ? readJpegBatches(decoder.process.stdout, 12) : editedVideoFrames(videoPath, capture.timeline, pictureFrames);
    const inputs = withVideoLayers(picture, totalFrames - pictureFrames, capture, cut, videosDir);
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

export async function sampleExportFrames({ videoPath, capture, cut, frames, background, videosDir }) {
  const browser = await launchRenderer();
  try {
    const render = await openUiReplay(browser, videoPath, capture, cut);
    const page = await openFramePage(browser, outputSize(cut), background);
    const samples = [];
    for (const frame of frames) {
      const time = frame / FPS;
      const input = await render(time);
      input.layers = [];
      for (const layer of renderVideos(capture, cut, time)) {
        const reader = clipImages(path.join(videosDir, layer.video.asset), layer.frame);
        try {
          const { value, done } = await reader.next();
          if (done) throw new Error('The imported video ended before its saved trim point.');
          input.layers.push({ id: layer.id, data: value });
        } finally { await reader.return(); }
      }
      const [data] = await page.evaluate(({ input, frame, capture, cut }) =>
        window.renderCutFrames([input], frame, capture, cut), { input, frame, capture, cut });
      samples.push(data);
    }
    return samples;
  } finally { await browser.close(); }
}
