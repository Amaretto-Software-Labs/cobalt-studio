// SPDX-License-Identifier: MIT
import { validateElementAnimations, validateElementAnimationTiming } from './element-animations.mjs';
import { ELEMENT_LIFT_HEIGHT, elementShadow, elementShadowMask } from './element-depth.mjs';
import { ASPECT_RATIOS, presentationSpecs, presentationTitle, validPresentationId, validateBackgroundColor, validatePublishSettings } from './presentations.mjs';
import { validateAudioClips } from './audio-clips.mjs';
import { restorePictureVideos } from './script-video.mjs';
import { drawTextLayer, validateTextStyle, validateTitles, visibleTitles } from './text-layers.mjs';
import { drawRegionEffects, filterBackground, validateEffects } from './effects.mjs';

import { clipSeconds, drawVideos, validateVideo, validateVideoLanes, renderVideos, VIDEO_FPS } from './video-clips.mjs';

import { activeProjections, validateProjectionSurfaces } from './projection-surfaces.mjs';
import { drawProjectionSurfaces, projectionInputs } from './projection-renderer.mjs';

import { finishRadiantFrame, radiantFrame, validateBackgroundShader } from './radiant.mjs';

export const WIDTH = 1280;
export const HEIGHT = 720;
export function frameSize(cut) {
  const ratio = cut.aspectRatio === undefined ? '16:9' : cut.aspectRatio;
  if (!ASPECT_RATIOS.includes(ratio)) throw new Error('Choose a supported aspect ratio.');
  const [horizontal, vertical] = ratio.split(':').map(Number);
  const unit = HEIGHT / Math.min(horizontal, vertical);
  return { width: unit * horizontal, height: unit * vertical };
}

export function outputSize(cut) {
  validatePublishSettings(cut);
  const { width, height } = frameSize(cut);
  const scale = (cut.outputHeight ?? HEIGHT) / HEIGHT;
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}
export const FPS = VIDEO_FPS;
export const MIN_CAMERA_ZOOM = 0.65;
export const MAX_CAMERA_ZOOM = 16;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const lerp = (from, to, amount) => from + (to - from) * amount;
const ease = t => t * t * (3 - 2 * t);
const cameraKeys = ['panX', 'panY', 'zoom', 'focusX', 'focusY', 'tiltX', 'tiltY', 'depthOfField'];
const backgroundCache = new Map();
let perspectiveRenderer;
const neutralProjectionCamera = { zoom: 1, focusX: 0.5, focusY: 0.5 };

export function createCuts(capture, storyboard) {
  const timeline = capture?.timeline ?? [];
  const tutorialShots = timeline.map(beat => {
    const { target } = beat;
    const centerX = target ? (target.x + target.width / 2) / capture.width : 0.5;
    const centerY = target ? (target.y + target.height / 2) / capture.height : 0.5;
    return {
      beatId: beat.id,
      caption: beat.caption,
      zoom: target ? 1.18 : 1,
      focusX: clamp(lerp(0.5, centerX, 0.65), 0, 1),
      focusY: clamp(lerp(0.5, centerY, 0.52), 0, 1),
      panX: 0,
      panY: 0,
      tiltX: 0,
      tiltY: 0,
      depthOfField: 0,
      tickStrength: 0,
    };
  });
  const showcaseShots = tutorialShots.map((shot, index) => {
    const first = index === 0;
    const entering = index === 1;
    const last = index === tutorialShots.length - 1;
    return {
      ...shot,
      zoom: first ? 0.83 : entering ? 0.92 : last ? 1.08 : 1,
      focusX: last ? 0.55 : 0.5,
      focusY: last ? shot.focusY : 0.5,
      tiltX: first ? 16 : entering ? 8 : 0,
      tiltY: first ? -29 : entering ? -17 : 0,
      depthOfField: last ? 0 : first || entering ? 0.78 : 0.35,
      tickStrength: 0.9,
    };
  });
  // Explicit storyboard close-ups use the recorded target in both editable cuts.
  for (const [index, beat] of (storyboard?.clips ?? []).entries()) {
    const target = timeline[index]?.target;
    if (beat.zoom === undefined || !timeline[index]) continue;
    const framing = { zoom: beat.zoom };
    if (target) {
      framing.focusX = clamp((target.x + target.width / 2) / capture.width, 0, 1);
      framing.focusY = clamp((target.y + target.height / 2) / capture.height, 0, 1);
    }
    Object.assign(tutorialShots[index], framing);
    Object.assign(showcaseShots[index], framing);
  }
  const cuts = {};
  for (const [id, treatment] of Object.entries(presentationSpecs(storyboard))) {
    const angled = treatment.cameraStyle === 'angled';
    const cut = { id, title: treatment.title ?? presentationTitle(id), subtitles: true,
      shots: structuredClone(angled ? showcaseShots : tutorialShots) };
    if (angled) cut.cameraStyle = 'angled';
    cuts[id] = cut;
    for (const key of ['format', 'aspectRatio', 'outputHeight']) {
      if (treatment[key] !== undefined) cut[key] = treatment[key];
    }
    if (treatment?.subtitles !== undefined) cut.subtitles = treatment.subtitles;
    if (treatment?.audioClips) cut.audioClips = structuredClone(treatment.audioClips);
    if (treatment?.pictureStartFrame !== undefined) cut.pictureStartFrame = treatment.pictureStartFrame;
    if (treatment?.backgroundColor) cut.backgroundColor = treatment.backgroundColor;
    if (treatment?.backgroundShader) cut.backgroundShader = { ...treatment.backgroundShader };
    if (treatment?.titles !== undefined) cut.titles = structuredClone(treatment.titles);
    if (treatment?.captionStyle !== undefined) cut.captionStyle = { ...treatment.captionStyle };
    if (treatment?.projectionSurfaces !== undefined) cut.projectionSurfaces = structuredClone(treatment.projectionSurfaces);
    if (treatment?.projectionLight !== undefined) cut.projectionLight = structuredClone(treatment.projectionLight);
    if (treatment?.projectionCamera !== undefined) cut.projectionCamera = structuredClone(treatment.projectionCamera);
    const overrides = treatment?.beatCaptionStyles ?? {};
    for (const [index, shot] of cut.shots.entries()) {
      const style = Object.hasOwn(overrides, shot.beatId) ? overrides[shot.beatId] : storyboard?.clips?.[index]?.captionStyle;
      if (Object.hasOwn(treatment?.beatElementAnimations ?? {}, shot.beatId)) {
        shot.elementAnimations = structuredClone(treatment.beatElementAnimations[shot.beatId]);
      }
      if (style) shot.captionStyle = { ...style };
      if (Object.hasOwn(treatment?.beatCaptions ?? {}, shot.beatId)) shot.caption = treatment.beatCaptions[shot.beatId];
    }
    if (treatment.videoLanes) cut.videoLanes = structuredClone(treatment.videoLanes);
    if (treatment.pictureVideos) cut.shots = restorePictureVideos(cut.shots, treatment.pictureVideos);
  }
  if (capture) for (const cut of Object.values(cuts)) validateNewCutElementTiming(cut, capture);
  return cuts;
}

export function transitionDuration(shot, beat, opening) {
  if (shot.transitionSeconds !== undefined) return shot.transitionSeconds;
  const length = beat.end - beat.start;
  return opening ? length : Math.min(length, 0.64, Math.max(0.16, length * 0.76));
}

function snapFrameBoundary(time) {
  const frame = time * FPS;
  const nearest = Math.round(frame);
  return Math.abs(frame - nearest) <= 1e-8 ? nearest / FPS : time;
}

// Keep the recorded timeline immutable. Cut shots determine the presentation order and length.
export function captureForCut(capture, cut) {
  if (!capture && (cut?.shots.some(s => s.video) || cut?.videoLanes?.some(lane => lane.length) || cut?.titles?.length || cut?.audioClips?.length || cut?.projectionSurfaces?.length)) {
    capture = { width: WIDTH, height: HEIGHT, duration: 0, timeline: [] };
  }
  if (!capture || !cut) return capture;
  const pictureStart = cut.shots.length ? (cut.pictureStartFrame ?? 0) / FPS : 0;
  if (!pictureStart && cut.shots.every((shot, i) =>
    shot.beatId === capture.timeline[i]?.id && shot.durationSeconds === undefined)) return capture;
  const source = new Map(capture.timeline.map((beat, i) => [beat.id, {
    beat, sourceStart: i === 0 ? 0 : beat.start, sourceEnd: capture.timeline[i + 1]?.start ?? capture.duration,
  }]));
  let elapsed = pictureStart;
  let end = pictureStart;
  function advance(duration) {
    elapsed += duration;
    // Frame-length edits can otherwise put the next clip just after its first sampled frame.
    end = snapFrameBoundary(elapsed);
  }
  const timeline = cut.shots.map(shot => {
    const start = end;
    if (shot.video) {
      advance(clipSeconds(shot.video));
      return { id: shot.beatId, caption: shot.video.name, video: shot.video, start, end };
    }
    const { beat, sourceStart, sourceEnd } = source.get(shot.beatId);
    advance(shot.durationSeconds ?? sourceEnd - sourceStart);
    return { ...beat, start, end, sourceStart, sourceEnd, actionAt: start + (beat.actionAt ?? beat.start) - sourceStart };
  });
  return { ...capture, timeline, duration: end };
}

export function elementClipFrames(capture, index) {
  const beat = capture.timeline[index];
  const end = capture.timeline[index + 1]?.start ?? capture.duration;
  const toFrame = seconds => Math.ceil(seconds * FPS - 1e-8);
  const first = toFrame(beat.start);
  return { first, count: toFrame(end) - first, actionFrame: toFrame(beat.actionAt ?? beat.start) - first };
}

export function validateNewCutElementTiming(cut, capture, previousCut) {
  if (!capture || !cut.shots.some(shot => shot.elementAnimations?.length)) return;
  const presentation = captureForCut(capture, cut);
  const previous = new Map(previousCut?.shots.map(shot => [shot.beatId, shot.elementAnimations]));
  for (const [index, shot] of cut.shots.entries()) {
    if (!shot.elementAnimations?.length) continue;
    validateElementAnimationTiming(shot.elementAnimations, previous.get(shot.beatId), shot.beatId,
      elementClipFrames(presentation, index).count);
  }
}

export function sourceTimeAt(beat, time) {
  if (beat?.sourceStart === undefined) return time;
  // Extending a shot holds the last source frame before the following action.
  const lastFrame = Math.max(beat.sourceStart, (Math.ceil(beat.sourceEnd * FPS - 1e-8) - 1) / FPS);
  return Math.min(lastFrame, beat.sourceStart + Math.max(0, time - beat.start));
}

export function validateCut(cut, capture) {
  if (!cut || !validPresentationId(cut.id) || typeof cut.title !== 'string' ||
      !cut.title.trim() || cut.title.length > 120 || typeof cut.subtitles !== 'boolean' || !Array.isArray(cut.shots)) {
    throw new Error('Provide a cut title, subtitle setting and shot list.');
  }
  if (cut.backgroundImage !== undefined && (typeof cut.backgroundImage !== 'string' || !/^[a-f0-9]{64}\.(?:jpg|png|webp)$/.test(cut.backgroundImage))) {
    throw new Error('Invalid film background image.');
  }
  if (cut.pictureStartFrame !== undefined && (!Number.isSafeInteger(cut.pictureStartFrame) || cut.pictureStartFrame < 0)) {
    throw new Error('Picture start must be a nonnegative frame number.');
  }
  if (cut.cameraStyle !== undefined && !['flat', 'angled'].includes(cut.cameraStyle)) throw new Error('Invalid presentation camera style.');
  validatePublishSettings(cut);
  validateBackgroundColor(cut.backgroundColor);
  validateBackgroundShader(cut.backgroundShader);
  const beats = new Map((capture?.timeline ?? []).map(beat => [beat.id, beat]));
  const seen = new Set();
  const imported = new Set();
  validateVideoLanes(cut);
  validateProjectionSurfaces(cut.projectionSurfaces, cut.projectionLight, cut.projectionCamera);
  const videoIds = new Set([...cut.shots.filter(shot => shot?.video).map(shot => shot.beatId),
    ...(cut.videoLanes ?? []).flatMap(lane => lane.map(clip => clip.id))]);
  for (const { source } of cut.projectionSurfaces ?? []) {
    if (source.type === 'video' && source.video) validateVideo(source.video);
    if (source.type === 'video' && source.clipId && !videoIds.has(source.clipId)) throw new Error('Projection video clip is missing.');
    if (source.type === 'element' && (!capture?.uiReplaySha256 || !capture.timeline.some(beat =>
      beat.elements?.some(element => element.id === source.target)))) throw new Error(`Projection element ${source.target} requires a matching editable UI recording.`);
  }
  validateAudioClips(cut.audioClips);
  validateTitles(cut.titles);
  validateTextStyle(cut.captionStyle);
  for (const shot of cut.shots) {
    validateTextStyle(shot?.captionStyle);
    if ((!shot?.video || shot.caption !== undefined) && (typeof shot?.caption !== 'string' || shot.caption.length > 300)) {
      throw new Error('Shot captions must have at most 300 characters.');
    }
    if (shot?.video) {
      if (shot.elementAnimations !== undefined) throw new Error('Named elements require a captured UI clip.');
      if (typeof shot.beatId !== 'string' || !shot.beatId || beats.has(shot.beatId) || imported.has(shot.beatId)) throw new Error('Invalid video clip ID.');
      imported.add(shot.beatId);
      continue;
    }
    if (!shot || !beats.has(shot.beatId) || seen.has(shot.beatId)) throw new Error('Each cut shot needs a unique captured clip.');
    seen.add(shot.beatId);
    validateEffects(shot.effects);
    if (shot.elementAnimations?.length && !capture.uiReplaySha256) {
      throw new Error('Named element animations require an editable UI recording.');
    }
    validateElementAnimations(shot.elementAnimations, beats.get(shot.beatId).elements ?? []);
    const length = shot.durationSeconds;
    if (length !== undefined && (!Number.isFinite(length) || length < 1 / FPS || length > capture.duration + 30)) {
      throw new Error('Invalid clip duration.');
    }
    for (const axis of ['panX', 'panY']) {
      const offset = shot[axis] ?? 0;
      if (!Number.isFinite(offset) || Math.abs(offset) > 1) throw new Error('Camera pan must be within one screen of the source.');
    }
    for (const property of ['depthOfField', 'tickStrength']) {
      const value = shot[property] ?? 0;
      if (!Number.isFinite(value) || value < 0 || value > 1) throw new Error(`${property} must be between 0 and 1.`);
    }
    for (const [key, min, max] of [
      ['zoom', MIN_CAMERA_ZOOM, MAX_CAMERA_ZOOM], ['focusX', 0, 1], ['focusY', 0, 1], ['tiltX', -55, 55], ['tiltY', -55, 55],
    ]) {
      if (!Number.isFinite(shot[key]) || shot[key] < min || shot[key] > max) {
        throw new Error(`${key} must be between ${min} and ${max}.`);
      }
    }
  }
  if (seen.size !== beats.size) throw new Error('Add a shot for every captured clip.');
  const presentation = captureForCut(capture, cut);
  for (const [i, shot] of cut.shots.entries()) {
    const seconds = shot.transitionSeconds;
    const beat = presentation.timeline[i];
    if (seconds !== undefined && (!Number.isFinite(seconds) || seconds < 0 || seconds > beat.end - beat.start + 1e-8)) {
      throw new Error('Transition duration must be between zero and the length of the clip.');
    }
  }
  return cut;
}

export function shotAt(capture, cut, time) {
  if (!capture.timeline.length || time < (cut.pictureStartFrame ?? 0) / FPS) return null;
  let index = 0;
  while (index < capture.timeline.length - 1 && capture.timeline[index + 1].start <= time) index++;
  const beat = capture.timeline[index];
  const current = cut.shots.find(item => item.beatId === beat.id);
  if (!current || current.video || time >= capture.duration) return null;
  const shot = { panX: 0, panY: 0, depthOfField: 0, tickStrength: 0, ...current };
  const previous = index && !capture.timeline[index - 1].video ? cut.shots.find(item => item.beatId === capture.timeline[index - 1].id) : null;
  const seconds = transitionDuration(shot, beat, !previous);
  const transition = seconds === 0 ? 1 : ease(clamp((time - beat.start) / seconds, 0, 1));
  if (!previous) {
    if (cut.cameraStyle === 'angled' && (shot.tiltX || shot.tiltY)) {
      return {
        ...shot,
        zoom: lerp(Math.max(MIN_CAMERA_ZOOM, shot.zoom - 0.08), shot.zoom, transition),
        tiltX: lerp(clamp(shot.tiltX * (1 + 6 / 16), -55, 55), shot.tiltX, transition),
        tiltY: lerp(clamp(shot.tiltY * (1 + 8 / 29), -55, 55), shot.tiltY, transition),
      };
    }
    return shot;
  }
  return { ...shot, ...Object.fromEntries(cameraKeys.map(key => [key, lerp(previous[key] ?? 0, shot[key], transition)])) };
}

function backdrop(ctx, showcase, { width, height }) {
  let background = backgroundCache.get(showcase);
  if (!background || background.width !== ctx.canvas.width || background.height !== ctx.canvas.height) {
    background = document.createElement('canvas');
    background.width = ctx.canvas.width;
    background.height = ctx.canvas.height;
    const paint = background.getContext('2d');
    paint.scale(background.width / width, background.height / height);
    paintBackdrop(paint, showcase, width, height);
    backgroundCache.set(showcase, background);
  }
  ctx.drawImage(background, 0, 0, width, height);
}

function paintBackdrop(ctx, showcase, width, height) {
  const x = value => value * width / WIDTH;
  const y = value => value * height / HEIGHT;
  ctx.fillStyle = '#090d16';
  ctx.fillRect(0, 0, width, height);
  const glow = ctx.createRadialGradient(x(showcase ? 858 : 1020), y(showcase ? 227 : 165), 15, x(690), y(325), 825);
  glow.addColorStop(0, showcase ? '#21455b' : '#182840');
  glow.addColorStop(0.5, showcase ? '#172436' : '#111b2d');
  glow.addColorStop(1, '#090d16');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  if (showcase) {
    const horizon = y(433);
    ctx.beginPath();
    for (let column = -1370; column <= 2650; column += 212) {
      ctx.moveTo(x(640 + (column - 640) * 0.20), horizon);
      ctx.lineTo(x(column), height);
    }
    for (const row of [451, 474, 503, 540, 591, 657, 716]) {
      ctx.moveTo(0, y(row));
      ctx.lineTo(width, y(row));
    }
    const grid = ctx.createLinearGradient(0, horizon, 0, height);
    grid.addColorStop(0, '#85b5d000');
    grid.addColorStop(1, '#85b5d025');
    ctx.strokeStyle = grid;
    ctx.stroke();
  }
}

export function cameraFrame(capture, shot, cut) {
  const zoom = Math.max(1, shot.zoom);
  const trimTop = capture.trimTop ?? 0;
  const availableHeight = capture.height - trimTop;
  const { width: filmWidth, height: filmHeight } = frameSize(cut);
  const aspect = filmWidth / filmHeight;
  const landscape = filmWidth === WIDTH && filmHeight === HEIGHT;
  const sourceWidth = landscape ? capture.width : Math.min(capture.width, availableHeight * aspect);
  const sourceHeight = landscape && cut.cameraStyle === 'angled' ? availableHeight : Math.min(availableHeight, sourceWidth / aspect);
  const width = sourceWidth / zoom;
  const height = sourceHeight / zoom;
  return {
    x: clamp(shot.focusX * capture.width - width / 2, 0, capture.width - width) + (shot.panX ?? 0) * capture.width,
    y: clamp(shot.focusY * capture.height - height / 2, trimTop, capture.height - height) + (shot.panY ?? 0) * capture.height,
    width,
    height,
  };
}

function makeProjector() {
  const surface = document.createElement('canvas');
  surface.width = WIDTH;
  surface.height = HEIGHT;
  const gl = surface.getContext('webgl', { alpha: true, premultipliedAlpha: false, antialias: true, preserveDrawingBuffer: true });
  if (!gl) return null;

  const shaders = [
    [gl.VERTEX_SHADER, `
      attribute vec3 position;
      attribute vec2 texturePoint;
      varying vec2 uv;
      varying float pointDepth;
      void main() {
        gl_Position = vec4(position.xy, 0.0, position.z);
        uv = texturePoint;
        pointDepth = position.z;
      }`],
    [gl.FRAGMENT_SHADER, `
      precision mediump float;
      uniform sampler2D frame;
      uniform vec2 texel;
      uniform float aperture;
      varying vec2 uv;
      varying float pointDepth;
      void main() {
        float circle = min(7.0, abs(pointDepth - 1.0) * aperture * 42.0);
        vec2 radius = texel * circle;
        vec4 color = texture2D(frame, uv);
        gl_FragColor = (color * 3.0
          + texture2D(frame, uv + vec2(radius.x, 0.0))
          + texture2D(frame, uv - vec2(radius.x, 0.0))
          + texture2D(frame, uv + vec2(0.0, radius.y))
          + texture2D(frame, uv - vec2(0.0, radius.y))) / 7.0;
      }`],
  ];
  const program = gl.createProgram();
  for (const [type, source] of shaders) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  const position = gl.getAttribLocation(program, 'position');
  const texturePoint = gl.getAttribLocation(program, 'texturePoint');
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 3, gl.FLOAT, false, 20, 0);
  gl.enableVertexAttribArray(texturePoint);
  gl.vertexAttribPointer(texturePoint, 2, gl.FLOAT, false, 20, 12);
  const texel = gl.getUniformLocation(program, 'texel');
  const aperture = gl.getUniformLocation(program, 'aperture');
  const frame = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, frame);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  let frameWidth;
  let frameHeight;
  return {
    surface,
    isLost: () => gl.isContextLost(),
    draw(source, corners, region, bounds, depthOfField, size) {
      const left = (region.x - bounds.x) / bounds.width;
      const right = (region.x + region.width - bounds.x) / bounds.width;
      const top = (region.y - bounds.y) / bounds.height;
      const bottom = (region.y + region.height - bounds.y) / bounds.height;
      const coordinates = [[left, top], [right, top], [left, bottom], [right, bottom]];
      const vertices = new Float32Array(corners.flatMap(({ x, y, depth }, i) => [
        (x / size.width * 2 - 1) * depth, (1 - y / size.height * 2) * depth, depth, ...coordinates[i],
      ]));
      gl.viewport(0, 0, surface.width, surface.height);
      gl.clear(gl.COLOR_BUFFER_BIT);
      const width = source.videoWidth || source.width;
      const height = source.videoHeight || source.height;
      if (frameWidth !== width || frameHeight !== height) {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
        frameWidth = width;
        frameHeight = height;
      } else {
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, source);
      }
      gl.uniform2f(texel, 1 / bounds.width, 1 / bounds.height);
      gl.uniform1f(aperture, depthOfField);
      gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.DYNAMIC_DRAW);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
  };
}

function projector(shot, width, height, centerX, centerY, distance, thickness = 0) {
  const rotateX = shot.tiltX * Math.PI / 180;
  const rotateY = shot.tiltY * Math.PI / 180;
  const cosX = Math.cos(rotateX);
  const cosY = Math.cos(rotateY);
  const sinX = Math.sin(rotateX);
  const sinY = Math.sin(rotateY);
  return ([u, v]) => {
    const x = u * width / 2;
    const y = v * height / 2;
    const tiltedZ = y * sinX + thickness * cosX;
    const depth = 1 + (-x * sinY + tiltedZ * cosY) / distance;
    return {
      x: centerX + (x * cosY + tiltedZ * sinY) / depth,
      y: centerY + (y * cosX - thickness * sinX) / depth,
      depth,
    };
  };
}

const screenCorners = [[-1, -1], [1, -1], [-1, 1], [1, 1]];

function polygon(ctx, points) {
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (const { x, y } of points.slice(1)) ctx.lineTo(x, y);
  ctx.closePath();
}

function screenPath(ctx, [a, b, c, d]) {
  polygon(ctx, [a, b, d, c]);
}

function screenEdges(ctx, front, back) {
  const edges = [[0, 1, '#283747'], [1, 3, '#192534'], [3, 2, '#0f1824'], [2, 0, '#344654']];
  for (const [a, b, color] of edges) {
    polygon(ctx, [front[a], front[b], back[b], back[a]]);
    ctx.fillStyle = color;
    ctx.fill();
  }
}

export function filmProjection(capture, shot, cut) {
  const showcase = cut.cameraStyle === 'angled';
  const frame = cameraFrame(capture, shot, cut);
  const size = frameSize(cut);
  const aspect = frame.width / frame.height;
  const width = Math.min(size.width * (showcase ? 1050 : 1170) / WIDTH,
    size.height * (showcase ? 611 : 656) / HEIGHT * aspect) * Math.min(1, shot.zoom);
  const height = width / aspect;
  const cx = size.width / 2 + (showcase ? shot.tiltY * 1.25 * size.width / WIDTH : 0);
  const cy = size.height * (showcase ? 0.5 : 331 / HEIGHT);
  const distance = 1220 * Math.max(size.width, size.height) / WIDTH;
  const project = projector(shot, width, height, cx, cy, distance);
  function sourceToFilm(x, y, depth = 0) {
    const point = [2 * (x * capture.width - frame.x) / frame.width - 1,
      2 * (y * capture.height - frame.y) / frame.height - 1];
    if (!depth) return project(point);
    return projector(shot, width, height, cx, cy, distance, -depth * ELEMENT_LIFT_HEIGHT * distance / 1220)(point);
  }
  // Invert the projected source plane in homogeneous coordinates for Film pointer edits.
  const origin = project([-1, -1]), right = project([1, -1]), bottom = project([-1, 1]);
  function filmToSource(x, y) {
    const ox = (origin.x - x) * origin.depth, oy = (origin.y - y) * origin.depth;
    const ax = (right.x - x) * right.depth - ox, ay = (right.y - y) * right.depth - oy;
    const bx = (bottom.x - x) * bottom.depth - ox, by = (bottom.y - y) * bottom.depth - oy;
    const det = ax * by - ay * bx;
    return { x: (frame.x + frame.width * (oy * bx - ox * by) / det) / capture.width,
      y: (frame.y + frame.height * (ox * ay - oy * ax) / det) / capture.height };
  }
  return { frame, size, width, height, cx, cy, distance, project, sourceToFilm, filmToSource };
}

function drawProjected(ctx, source, corners, region, bounds, depthOfField, size) {
  if (!perspectiveRenderer || perspectiveRenderer.isLost()) perspectiveRenderer = makeProjector();
  if (!perspectiveRenderer) throw new Error('WebGL is required to render the perspective shots.');
  const { surface } = perspectiveRenderer;
  if (surface.width !== ctx.canvas.width || surface.height !== ctx.canvas.height) {
    surface.width = ctx.canvas.width;
    surface.height = ctx.canvas.height;
  }
  perspectiveRenderer.draw(source, corners, region, bounds, depthOfField, size);
  ctx.drawImage(surface, 0, 0, size.width, size.height);
}

function drawElementPlane(ctx, { image, bounds }, capture, sourceToFilm, size, depth = 0, offsetX = 0, offsetY = 0) {
  const { x, y, width, height } = bounds;
  const left = (x + offsetX) / capture.width, right = left + width / capture.width;
  const top = (y + offsetY) / capture.height, bottom = top + height / capture.height;
  const projected = [[left, top], [right, top], [left, bottom], [right, bottom]].map(([u, v]) => sourceToFilm(u, v, depth));
  drawProjected(ctx, image, projected, bounds, bounds, 0, size);
}

function drawDepthLayers(ctx, depthLayers, capture, sourceToFilm, size, screenCorners) {
  ctx.save();
  screenPath(ctx, screenCorners);
  ctx.clip();
  for (const { image, bounds, depth } of depthLayers) {
    if (depth <= 0) continue;
    const shadow = elementShadow(depth);
    const mask = elementShadowMask(image, bounds, shadow.blur * capture.height);
    ctx.globalAlpha = shadow.opacity;
    drawElementPlane(ctx, mask, capture, sourceToFilm, size, 0, shadow.x * capture.height, shadow.y * capture.height);
  }
  ctx.restore();
  for (const layer of [...depthLayers].sort((a, b) => a.depth - b.depth)) {
    drawElementPlane(ctx, layer, capture, sourceToFilm, size, layer.depth);
  }
}

function screen(ctx, source, capture, shot, cut, time, bounds, effects, depthLayers) {
  const showcase = cut.cameraStyle === 'angled';
  const { frame, size, width, height, cx, cy, distance, project, sourceToFilm } = filmProjection(capture, shot, cut);
  const x = Math.max(0, frame.x);
  const y = Math.max(capture.trimTop ?? 0, frame.y);
  const region = {
    x, y,
    width: Math.min(frame.x + frame.width, capture.width) - x,
    height: Math.min(frame.y + frame.height, capture.height) - y,
  };
  if (region.width <= 0 || region.height <= 0) return;

  const tilted = Math.abs(shot.tiltX) + Math.abs(shot.tiltY) > 0.01;
  // Project only the part of the camera frame covered by footage, preserving its position inside the frame.
  const framePoint = ([u, v]) => [
    (2 * (region.x - frame.x) + (u + 1) * region.width) / frame.width - 1,
    (2 * (region.y - frame.y) + (v + 1) * region.height) / frame.height - 1,
  ];
  const frameCorners = screenCorners.map(framePoint);
  const corners = frameCorners.map(project);
  for (const [spread, color] of [[15, '#02050c26'], [8, '#02050c38'], [3, '#02050c55']]) {
    const shadow = frameCorners.map(projector(shot, width + spread, height + spread, cx, cy + spread, distance));
    screenPath(ctx, shadow);
    ctx.fillStyle = color;
    ctx.fill();
  }

  if (tilted) {
    if (showcase) screenEdges(ctx, corners, frameCorners.map(projector(shot, width, height, cx, cy, distance, 17)));
    drawProjected(ctx, source, corners, region, bounds, shot.depthOfField, size);
  } else {
    const [topLeft, , , bottomRight] = corners;
    const sx = (source.videoWidth || source.width) / bounds.width;
    const sy = (source.videoHeight || source.height) / bounds.height;
    ctx.drawImage(source, (region.x - bounds.x) * sx, (region.y - bounds.y) * sy, region.width * sx, region.height * sy,
      topLeft.x, topLeft.y, bottomRight.x - topLeft.x, bottomRight.y - topLeft.y);
  }

  if (effects.length) {
    ctx.save();
    screenPath(ctx, corners);
    ctx.clip();
    drawRegionEffects(ctx, effects, sourceToFilm, {
      x: region.x / capture.width, y: region.y / capture.height, w: region.width / capture.width, h: region.height / capture.height,
    }, size.width, size.height);
    ctx.restore();
  }
  screenPath(ctx, corners);
  ctx.strokeStyle = showcase ? '#9eb9d277' : '#9eb9d23b';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  if (shot.tickStrength > 0) cursorTick(ctx, capture, shot, region, point => project(framePoint(point)), time);
  if (depthLayers.length) drawDepthLayers(ctx, depthLayers, capture, sourceToFilm, size, corners);
}

function cursorTick(ctx, capture, shot, region, project, time) {
  const beat = capture.timeline.find(beat => beat.id === shot.beatId);
  if (beat?.action !== 'click') return;
  const elapsed = time - (beat.actionAt ?? beat.start);
  const duration = 0.42;
  if (elapsed < 0 || elapsed > duration) return;
  const target = beat.target;
  const point = beat.point ?? (target && { x: target.x + target.width / 2, y: target.y + target.height / 2 });
  if (!Number.isFinite(point?.x) || !Number.isFinite(point?.y)) return;
  const u = (point.x - region.x) / region.width;
  const v = (point.y - region.y) / region.height;
  if (u < 0 || u > 1 || v < 0 || v > 1) return;
  const center = project([u * 2 - 1, v * 2 - 1]);
  const progress = elapsed / duration;
  ctx.save();
  ctx.globalAlpha = (1 - progress) ** 2 * shot.tickStrength;
  ctx.strokeStyle = '#7ce4ff';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(center.x, center.y, 6 + ease(progress) * 29, 0, 2 * Math.PI);
  ctx.stroke();
  ctx.restore();
}

export function renderFrame(ctx, source, capture, cut, time, bounds = { x: 0, y: 0, width: capture.width, height: capture.height }, backgroundImage, videoSources, depthLayers = [], projectionReplay = {}) {
  const showcase = cut.cameraStyle === 'angled';
  const size = frameSize(cut);
  const { width, height } = size;
  const shot = shotAt(capture, cut, time);
  ctx.save();
  try {
    ctx.setTransform(ctx.canvas.width / width, 0, 0, ctx.canvas.height / height, 0, 0);
    if (cut.backgroundColor) {
      ctx.fillStyle = cut.backgroundColor;
      ctx.fillRect(0, 0, width, height);
    } else {
      backdrop(ctx, showcase, size);
    }
    if (backgroundImage) {
      const scale = Math.max(width / backgroundImage.width, height / backgroundImage.height);
      const w = backgroundImage.width * scale, h = backgroundImage.height * scale;
      ctx.drawImage(backgroundImage, (width - w) / 2, (height - h) / 2, w, h);
    }
    if (cut.backgroundShader?.intensity) {
      const { preset, speed, intensity } = cut.backgroundShader;
      const frame = Math.floor(time * FPS + 1e-7);
      ctx.save();
      ctx.globalAlpha = intensity;
      ctx.drawImage(radiantFrame(preset, frame * speed / FPS, width, height, 'background'), 0, 0, width, height);
      ctx.restore();
    }
    const beat = shot?.effects?.length && capture.timeline.find(item => item.id === shot.beatId);
    const progress = beat ? (time - beat.start) / (beat.end - beat.start) : 0;
    const effects = beat ? shot.effects.filter(e => progress >= e.from && progress < e.to) : [];
    filterBackground(ctx, effects, width, height);
    const projections = activeProjections(cut, time);
    if (source && shot && !projections.some(surface => surface.replaceOriginal && ['capture', 'crop'].includes(surface.source.type))) {
      screen(ctx, source, capture, shot, cut, time, bounds, effects, depthLayers);
    }
    const videos = renderVideos(capture, cut, time);
    const placedVideos = new Set(projections.filter(surface => surface.replaceOriginal && surface.source.type === 'video')
      .map(surface => surface.source.clipId));
    drawVideos(ctx, videos.filter(video => !video.projection && !placedVideos.has(video.id)), videoSources, width, height);
    const entries = projectionInputs(cut, time, { source: projectionReplay.image ?? source,
      bounds: projectionReplay.bounds ?? bounds, capture, videos, videoSources, projectionLayers: projectionReplay.layers, projectionPlates: projectionReplay.plates, shot: shot ?? neutralProjectionCamera, size });
    if (entries.length) drawProjectionSurfaces(ctx, entries, size, cut.projectionLight);
    for (const title of visibleTitles(cut, time)) drawTextLayer(ctx, title, title.style, width, height);
    if (cut.subtitles && time < capture.duration) {
      const captionBeat = capture.timeline.findLast(item => item.start <= time) ?? (shot && capture.timeline[0]);
      const captionShot = shot ?? (captionBeat?.video && cut.shots.find(item => item.beatId === captionBeat.id));
      if (captionShot?.caption && captionBeat) {
        const localFrame = Math.max(0, Math.floor((time - captionBeat.start) * FPS + 1e-7));
        drawTextLayer(ctx, { text: captionShot.caption, localFrame }, captionShot.captionStyle ?? cut.captionStyle, width, height, true);
      }
    }
  } finally {
    finishRadiantFrame();
    ctx.restore();
  }
}
