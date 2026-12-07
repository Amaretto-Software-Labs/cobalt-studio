// SPDX-License-Identifier: MIT
import { useEffect, useRef, useState } from 'react';
import { filmDuration, visibleVideos } from './video-clips.mjs';
import { releaseVideos, syncVideos } from './preview-videos.js';
import { loadRadiantPreset, radiantPresets, releaseRadiant } from './radiant.mjs';
import { loadTextFont } from './text-layers.mjs';
import { beatAt } from './project.js';
import { FPS, renderFrame, sourceTimeAt } from './composition.mjs';

export function usePlayback(capture, cut) {
  const video = useRef(null);
  const canvas = useRef(null);
  const clock = useRef(0);
  const previousBeat = useRef(null);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [mediaError, setMediaError] = useState('');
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
    image.src = '/media/backgrounds/' + backgroundId;
    image.decode().then(() => { if (active) setBackground({ id: backgroundId, image }); })
      .catch(() => { if (active) setMediaError('Could not load the film background.'); });
    return () => { active = false; };
  }, [backgroundId]);
  const players = useRef(new Map());
  useEffect(() => () => releaseVideos(players.current), [capture?.id, cut?.id]);
  const duration = filmDuration(capture, cut);
  const displayedTime = Math.min(time, duration);

  useEffect(() => {
    setTime(0);
    setPlaying(false);
    setMediaError('');
    previousBeat.current = null;
  }, [capture?.id]);

  function seek(value, limit = duration) {
    const next = Math.max(0, Math.min(value, limit));
    clock.current = performance.now() - next * 1000;
    previousBeat.current = null;
    setTime(next);
  }
  function pause() {
    video.current?.pause();
    setPlaying(false);
  }
  function playPause() {
    if (playing) return pause();
    if (!capture) return;
    seek(displayedTime >= duration ? 0 : displayedTime);
    setPlaying(true);
  }

  useEffect(() => {
    if (!playing) return;
    let frame;
    function tick(now) {
      const next = Math.min(duration, (now - clock.current) / 1000);
      setTime(next);
      if (next >= duration) setPlaying(false);
      else frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, duration]);

  useEffect(() => {
    const source = video.current;
    if (!capture || !textFontReady || presets !== loadedPresets) { releaseVideos(players.current); return; }
    let active = true;
    const frame = Math.floor(Math.min(displayedTime, Math.max(0, duration - 1e-7)) * FPS + 1e-7);
    const sampleTime = frame / FPS;
    const beat = beatAt(capture.timeline, sampleTime);
    const needsPicture = Boolean(source && beat && !beat.video && sampleTime >= (cut.pictureStartFrame ?? 0) / FPS && sampleTime < capture.duration);
    const layers = visibleVideos(capture, cut, sampleTime);
    const mediaTime = sourceTimeAt(beat, needsPicture ? Math.min(sampleTime, capture.duration - 1e-7) : 0);
    const moving = playing && (beat?.sourceStart === undefined ||
      mediaTime >= beat.sourceStart + sampleTime - beat.start - 0.00001);
    function draw() {
      if (view === 'stage' || !canvas.current || (needsPicture && (source.seeking || source.readyState < 2)) ||
          layers.some(l => { const player = players.current.get(l.id); return !player || player.seeking || player.readyState < 2; })) return;
      try {
        renderFrame(canvas.current.getContext('2d'), needsPicture ? source : null, capture, cut, sampleTime, undefined,
          background?.id === backgroundId ? background?.image : undefined, players.current);
      } catch (error) {
        source?.pause();
        setPlaying(false);
        setMediaError(error.message);
      }
    }
    function sync() {
      if (!needsPicture) { source?.pause(); draw(); return; }
      if (!source.readyState) return;
      if (!moving) source.pause();
      const tolerance = moving && previousBeat.current === beat?.id ? 0.12 : 0.00001;
      if (Math.abs(source.currentTime - mediaTime) > tolerance) source.currentTime = mediaTime;
      previousBeat.current = beat?.id;
      if (moving && source.paused) source.play().catch(error => {
        if (active && error.name !== 'AbortError') { setPlaying(false); setMediaError(error.message); }
      });
      draw();
    }
    const cleanupVideos = syncVideos(players.current, layers, playing, draw, setMediaError);
    source?.addEventListener('loadeddata', sync);
    source?.addEventListener('seeked', draw);
    sync();
    return () => {
      active = false;
      cleanupVideos();
      source?.removeEventListener('loadeddata', sync);
      source?.removeEventListener('seeked', draw);
    };
  }, [capture, cut, displayedTime, playing, view, background, textFontReady, presets, loadedPresets]);

  function step(direction) {
    const timeline = capture?.timeline ?? [];
    const beat = beatAt(timeline, displayedTime);
    const next = timeline[timeline.indexOf(beat) + direction] ?? beat;
    if (next) seek(next.start);
  }
  return { video, canvas, textFontReady, duration, time: displayedTime, seek, step, playing, playPause, pause,
    pauseAtDisplayedTime: pause, mediaError, setMediaError, view, setView };
}
