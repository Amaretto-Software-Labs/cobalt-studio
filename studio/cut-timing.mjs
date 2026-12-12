// SPDX-License-Identifier: MIT
import { validateElementAnimationTiming } from './element-animations.mjs';
import { clipSeconds } from './video-clips.mjs';
import { WIDTH, HEIGHT, FPS, MIN_CAMERA_ZOOM, clamp, lerp, ease } from './film-settings.mjs';

const cameraKeys = ['panX', 'panY', 'zoom', 'focusX', 'focusY', 'tiltX', 'tiltY', 'depthOfField'];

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
