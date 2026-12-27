// SPDX-License-Identifier: MIT
import { hostCapability, hostMediaUrl } from './host.mjs';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { adjacentStart } from './film-navigation.mjs';
import { filmDuration, renderVideos } from './video-clips.mjs';
import { releaseVideos, syncVideos } from './preview-videos.js';
import { mixClips } from './audio-mix.mjs';
import { createPreviewAudio } from './preview-audio.js';
import { loadRadiantPreset, radiantPresets, releaseRadiant } from './radiant.mjs';
import { loadTextFont } from './text-layers.mjs';
import { beatAt } from './project.js';
import { elementClipFrames, FPS, frameSize, outputSize, renderFrame, shotAt, sourceTimeAt } from './composition.mjs';
import { useReplayPictures } from './preview-replay.js';
import { isDepthAnimation } from './element-animations.mjs';
import { elementDepths } from './element-depth.mjs';
import { activeProjections } from './projection-surfaces.mjs';
import { projectionInputs } from './projection-renderer.mjs';

const noAudio = [];
const noReplayFrames = [];
const noDepths = new Map();
const noProjections = [];

export function usePlayback(capture, cut) {
  const video = useRef(null);
  const canvas = useRef(null);
  const clock = useRef(0);
  const clockRunning = useRef(false);
  const position = useRef(0);
  const paintedReplay = useRef(null);
  const previousBeat = useRef(null);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [mediaError, setMediaError] = useState('');
  const [audio] = useState(() => createPreviewAudio(setMediaError));
  const [muted, setMuted] = useState(false);
  const audioClips = useMemo(() => mixClips(cut?.audioClips ?? noAudio,cut?.mix),[cut?.audioClips,cut?.mix]);
  const previousAudio = useRef('');
  const readTime = () => (performance.now() - clock.current) / 1000;
  useEffect(() => () => audio.dispose(), [audio]);
  useLayoutEffect(() => {
    const edited = JSON.stringify([cut?.id, audioClips]);
    if (edited === previousAudio.current) return;
    previousAudio.current = edited;
    audio.prepare(audioClips);
    if (clockRunning.current) audio.sync(audioClips, readTime);
  }, [cut?.id, audioClips, audio]);

  function toggleMute() {
    audio.mute(!muted);
    setMuted(!muted);
  }
  const [view, setView] = useState('split');
  const [background, setBackground] = useState(null);
  const [textFontReady, setTextFontReady] = useState(false);
  useEffect(() => {
    let active = true;
    loadTextFont().then(() => { if (active) setTextFontReady(true); })
      .catch(() => { if (active) setMediaError('Could not load the Studio text font.'); });
    return () => { active = false; };
  }, []);
  const presets = radiantPresets(cut).join(',');
  const [loadedPresets, setLoadedPresets] = useState('');
  useEffect(() => {
    let current = true;
    Promise.all(presets.split(',').filter(Boolean).map(loadRadiantPreset)).then(() => {
      if (current) setLoadedPresets(presets);
    }).catch(error => { if (current) setMediaError(error.message); });
    return () => { current = false; };
  }, [presets]);
  useEffect(() => () => releaseRadiant(), [capture?.id, cut?.id]);
  const backgroundId = cut?.backgroundImage;
  useEffect(() => {
    if (!backgroundId) { setBackground(null); return; }
    let active = true;
    const image = new Image();
    image.src = hostMediaUrl('/media/backgrounds/' + backgroundId);
    image.decode().then(() => { if (active) setBackground({ id: backgroundId, image }); })
      .catch(() => { if (active) setMediaError('Could not load the film background.'); });
    return () => { active = false; };
  }, [backgroundId]);
  const players = useRef(new Map());
  const [stageProjections, setStageProjections] = useState(noProjections);
  useEffect(() => () => releaseVideos(players.current), [capture?.id, cut?.id]);
  const duration = filmDuration(capture, cut);
  const displayedTime = Math.min(time, duration);
  const frame = Math.floor(Math.min(displayedTime, Math.max(0, duration - 1e-7)) * FPS + 1e-7);
  const beat = beatAt(capture?.timeline ?? [], frame / FPS);
  const hasAnimations = Boolean(cut?.shots.some(shot => shot.elementAnimations?.length));
  const hasReplayProjections = Boolean(cut?.projectionSurfaces?.some(surface => surface.source.type !== 'video'));
  const hasNamedProjections = Boolean(cut?.projectionSurfaces?.some(surface => surface.source.type === 'element'));
  const canReplay = hostCapability('replayFrames') && Boolean(capture?.uiReplaySha256);
  const hasDepth = Boolean(cut?.shots.some(shot => shot.elementAnimations?.some(isDepthAnimation)));
  const fullStage = view !== 'film' && hasDepth;
  const usesReplay = canReplay && (hasReplayProjections || (hasAnimations && (view !== 'stage' || hasDepth)));
  const replayStep = usesReplay ? frame : null;
  const stageDepths = useMemo(() => {
    if (!fullStage || !canReplay || !beat || beat.video || frame / FPS < beat.start || frame / FPS >= capture.duration) return noDepths;
    const index = capture.timeline.indexOf(beat);
    return elementDepths(cut.shots[index].elementAnimations, frame - elementClipFrames(capture, index).first);
  }, [fullStage, canReplay, capture, cut, beat, frame]);
  const needsReplay = useCallback(index => {
    if (!usesReplay || index < (cut.pictureStartFrame ?? 0) || index / FPS >= capture.duration) return false;
    const recorded = beatAt(capture.timeline, index / FPS);
    if (!recorded || recorded.video) return false;
    if (hasReplayProjections && activeProjections(cut, index / FPS).some(surface => surface.source.type !== 'video')) return true;
    if (view !== 'stage' && hasAnimations) return true;
    const beatIndex = capture.timeline.indexOf(recorded);
    return elementDepths(cut.shots[beatIndex].elementAnimations, index - elementClipFrames(capture, beatIndex).first).size > 0;
  }, [capture, cut, usesReplay, view, hasReplayProjections, hasAnimations]);
  const replayFrames = useMemo(() => {
    if (replayStep === null) return noReplayFrames;
    const { width, height } = outputSize(cut);
    // Keep room for the current picture and Chromium's higher-resolution tilted frames.
    const bytesPerPixel = hasDepth || hasReplayProjections ? 17 : 9;
    const stageBytes = fullStage ? 4 * capture.width * capture.height * Math.min(1, (1280 / capture.width) ** 2) : 0;
    const ahead = playing ? Math.max(1, Math.min(4, Math.floor(64 * 1024 * 1024 / (width * height * bytesPerPixel + stageBytes)) - 1)) : 0;
    return Array.from({ length: ahead + 1 }, (_, index) => replayStep + index).filter(needsReplay);
  }, [capture, cut, replayStep, needsReplay, playing, hasDepth, fullStage, hasReplayProjections]);
  const replay = useReplayPictures(usesReplay ? capture.id : null, cut, replayFrames, fullStage);
  const requestsReplay = needsReplay(frame);
  const replayPicture = requestsReplay ? replay?.cache.get(frame) : null;
  const stagePicture = stageDepths.size ? replay?.cache.get(frame) : null;

  useEffect(() => {
    audio.stop();
    clockRunning.current = false;
    position.current = 0;
    setTime(0);
    setPlaying(false);
    setBuffering(false);
    setMediaError('');
    previousBeat.current = null;
  }, [capture?.id, audio]);

  function seek(value, limit = duration) {
    const next = Math.max(0, Math.min(value, limit));
    position.current = next;
    clockRunning.current = false;
    audio.stop();
    previousBeat.current = null;
    setTime(next);
  }
  function pause() {
    clockRunning.current = false;
    audio.stop();
    video.current?.pause();
    setPlaying(false);
    setBuffering(false);
  }
  function playPause() {
    if (playing) return pause();
    if (!capture) return;
    seek(displayedTime >= duration ? 0 : displayedTime);
    audio.unlock();
    setPlaying(true);
  }

  useEffect(() => {
    if (!playing) return;
    let request;
    const nextFrame = replayStep + 1;
    function hold(next) {
      if (clockRunning.current) audio.stop();
      clockRunning.current = false;
      position.current = next;
      setTime(next);
      setBuffering(true);
    }
    function tick(now) {
      if (usesReplay && replay?.error) {
        clockRunning.current = false;
        audio.stop();
        setPlaying(false);
        setBuffering(false);
        return;
      }
      const painted = paintedReplay.current;
      const ready = view === 'stage' ? replay?.cache.has(replayStep) :
        painted?.frame === replayStep && painted.capture === capture && painted.cut === cut;
      if (usesReplay && ((needsReplay(replayStep) && !ready) || !textFontReady || presets !== loadedPresets)) {
        hold(position.current);
        request = requestAnimationFrame(tick);
        return;
      }
      if (!clockRunning.current) {
        if (replayFrames.some(index => !replay?.cache.has(index))) {
          hold(position.current);
          request = requestAnimationFrame(tick);
          return;
        }
        clock.current = now - position.current * 1000;
        clockRunning.current = true;
        setBuffering(false);
        audio.sync(audioClips, readTime);
      }
      const desired = Math.min(duration, (now - clock.current) / 1000);
      const boundary = nextFrame / FPS;
      if (usesReplay && desired >= boundary && boundary < duration) {
        if (needsReplay(nextFrame) && !replay?.cache.has(nextFrame)) {
          hold(boundary - 0.00001);
          request = requestAnimationFrame(tick);
          return;
        }
        // Commit one frame before considering the next, even after a delayed animation callback.
        if (desired >= (nextFrame + 1) / FPS) {
          clock.current = now - boundary * 1000;
          audio.sync(audioClips, readTime);
        }
        position.current = boundary;
        setTime(boundary);
        return;
      }
      position.current = desired;
      setTime(desired);
      if (desired >= duration) {
        clockRunning.current = false;
        audio.stop();
        setPlaying(false);
      } else request = requestAnimationFrame(tick);
    }
    request = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(request);
  }, [capture, cut, playing, duration, audio, audioClips, usesReplay, replayStep, replay, replayFrames, needsReplay, textFontReady, presets, loadedPresets, view]);

  useEffect(() => {
    const source = video.current;
    if (!capture || !textFontReady || presets !== loadedPresets) {
      releaseVideos(players.current);
      setStageProjections(noProjections);
      return;
    }
    let active = true;
    const rawTime = frame / FPS;
    const sampleTime = rawTime;
    const needsRaw = Boolean(source && beat && !beat.video && (!requestsReplay || view !== 'film') &&
      frame >= (cut.pictureStartFrame ?? 0) && rawTime < capture.duration);
    const layers = renderVideos(capture, cut, sampleTime);
    const mediaTime = sourceTimeAt(beat, needsRaw ? Math.min(rawTime, capture.duration - 1e-7) : 0);
    const moving = playing && !buffering && (beat?.sourceStart === undefined ||
      mediaTime >= beat.sourceStart + rawTime - beat.start - 0.00001);
    function draw() {
      if ((requestsReplay && !replayPicture) ||
          (!requestsReplay && needsRaw && (source.seeking || source.readyState < 2)) ||
          layers.some(l => { const player = players.current.get(l.id); return !player || player.seeking || player.readyState < 2; })) return;
      try {
        const image = requestsReplay ? replayPicture.image : needsRaw ? source : null;
        if (view !== 'film' && cut.projectionSurfaces?.length) {
          const textures = replayPicture?.projection;
          setStageProjections(projectionInputs(cut, sampleTime, { source: textures?.image ?? image, capture,
            bounds: textures?.bounds ?? replayPicture?.bounds, videos: layers, videoSources: players.current,
            projectionLayers: textures?.layers, projectionPlates: textures?.plates, size: frameSize(cut) }));
        } else setStageProjections(noProjections);
        if (view === 'stage' || !canvas.current) return;
        renderFrame(canvas.current.getContext('2d'), image, capture, cut, sampleTime, requestsReplay ? replayPicture.bounds : undefined,
          background?.id === backgroundId ? background?.image : undefined, players.current, replayPicture?.depthLayers, replayPicture?.projection);
        if (requestsReplay) paintedReplay.current = { capture, cut, frame };
      } catch (error) {
        pause();
        setMediaError(error.message);
      }
    }
    function sync() {
      if (!needsRaw) { source?.pause(); draw(); return; }
      if (!source.readyState) return;
      if (!moving) source.pause();
      const tolerance = moving && previousBeat.current === beat?.id ? 0.12 : 0.00001;
      if (Math.abs(source.currentTime - mediaTime) > tolerance) source.currentTime = mediaTime;
      previousBeat.current = beat?.id;
      if (moving && source.paused) source.play().catch(error => {
        if (active && error.name !== 'AbortError') { pause(); setMediaError(error.message); }
      });
      draw();
    }
    const cleanupVideos = syncVideos(players.current, layers, playing && !buffering, draw, setMediaError);
    source?.addEventListener('loadeddata', sync);
    source?.addEventListener('seeked', draw);
    sync();
    return () => {
      active = false;
      cleanupVideos();
      source?.removeEventListener('loadeddata', sync);
      source?.removeEventListener('seeked', draw);
    };
  }, [capture, cut, frame, beat, playing, buffering, view, background, textFontReady, presets, loadedPresets, requestsReplay, replayPicture]);

  function step(direction) {
    const timeline = capture?.timeline ?? [];
    if (!timeline.length && cut) {
      seek(adjacentStart(cut, frame, direction) / FPS);
      return;
    }
    const beat = beatAt(timeline, displayedTime);
    const next = timeline[timeline.indexOf(beat) + direction] ?? beat;
    if (next) seek(next.start);
  }
  const replayNotice = (hasAnimations || hasNamedProjections) && !canReplay && view !== 'stage'
    ? 'This host shows the source recording in Film. Named element animations are unavailable in preview.' : '';
  return { video, canvas, textFontReady, duration, time: displayedTime, frame, seek, step, playing, playPause, pause, buffering,
    pauseAtDisplayedTime: pause, mediaError: mediaError || replay?.error, replayNotice, stagePicture, stageDepths, stageProjections, setMediaError, view, setView, muted, toggleMute };
}
