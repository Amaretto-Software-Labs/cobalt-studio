// SPDX-License-Identifier: MIT
import { ReviewDialog } from './review-dialog.jsx';
import { ClockEdit, CueMarkers } from './clock-editor.jsx';
import { MAX_SURFACES } from './projection-surfaces.mjs';
import { ClipThumbnail } from './clip-thumbnail.jsx';
import React, { useLayoutEffect, useRef, useState } from 'react';
import { ActionMenu } from './action-menu.jsx';
import { BeatTrack } from './beat-track.jsx';
import { VideoLanes } from './video-lanes.jsx';
import { TitleTracks, titleLanes } from './text-track.jsx';
import { ElementTrack } from './element-track.jsx';
import { EffectTrack } from './effect-track.jsx';
import { AudioTracks, audioLanes } from './audio-track.jsx';
import { motionText } from './motion-text.mjs';
import { soundText } from './sound-text.mjs';
import { AudioLines, ChartNoAxesColumn } from 'lucide-react';
import { sceneText } from './scene-text.mjs';
import { Box, Captions, Clapperboard, Film, Minus, Music, Plus, Scan, PanelsTopLeft, Sparkles, Type, Video } from 'lucide-react';
import { ProjectionTracks, projectionLanes } from './projection-track.jsx';
import { timecode } from './project.js';
import './timeline-zoom.css';

const maxZoom = 16;

function rulerTicks(duration, zoom) {
  const target = Math.max(0.1, duration / zoom / 8);
  const magnitude = 10 ** Math.floor(Math.log10(target));
  const interval = magnitude * [1, 2, 5, 10].find(step => step * magnitude >= target);
  return Array.from({ length: Math.floor(duration / interval + 1e-8) + 1 },
    (_, index) => Number((index * interval).toFixed(3)));
}

export function BeatList({ capture, timeline, currentBeat, select, storyboard }) {
  return (
    <section className="beats" aria-label="Script clips">
      {timeline.length ? (
        <ol className="beat-list">
          {timeline.map((beat, index) => (
            <li key={beat.id}>
              <button
                type="button"
                className={beat.id === currentBeat?.id ? 'beat active' : 'beat'}
                aria-current={beat.id === currentBeat?.id ? 'step' : undefined}
                onClick={() => select(beat)}
              >
                <span className="beat-poster">
                  <ClipThumbnail capture={capture} beat={beat} />
                  <span className="beat-number mono" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
                </span>
                <span className="beat-main">
                  <span>{beat.caption}</span>
                  <span className="beat-duration mono" aria-hidden="true">{timecode(beat.start)} · {(beat.end - beat.start).toFixed(1)} s</span>
                </span>
              </button>
            </li>
          ))}
        </ol>
      ) : (
        <ol className="beat-list unrehearsed">
          {storyboard.clips.map((beat, index) => (
            <li key={beat.id ?? index} className="beat">
              <span className="beat-number mono" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
              <span className="beat-main"><span>{beat.caption || beat.name || beat.action}</span></span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

export function Timeline({ project, presentations, timeline, currentBeat, select, playback, cut, history, effectId, selectEffect, capture, busy, addVideo, addScene, selectedVideo, selectVideo, addTitle, selectedTitle, selectTitle, captionId, selectCaption, addSound, addAudio, selectedAudio, selectAudio, elements, presentation, addSurface, activeSurface, selectSurface, editSurface }) {
  const { duration, time, seek } = playback;
  const scale = duration + Math.min(duration * 0.1, 2) || 1;
  const [zoom, setZoom] = useState(1);
  const grid = useRef(null);
  const ruler = useRef(null);
  const anchor = useRef(null);
  const ticks = rulerTicks(duration, zoom);
  const titles = cut.titles ?? [];
  const surfaces = projectionLanes(cut.projectionSurfaces ?? []);
  const hasElements = elements && cut.shots.some(shot => shot.elementAnimations?.length);
  const hasEffects = cut.shots.some(shot => shot.effects?.length);
  const audio = audioLanes(cut.audioClips ?? []);
  const position = duration ? Math.min(100, time / scale * 100) : 0;

  useLayoutEffect(() => {
    const viewport = grid.current;
    if (zoom === 1) viewport.scrollLeft = 0;
    else if (anchor.current) {
      const rect = ruler.current.getBoundingClientRect();
      viewport.scrollLeft += rect.left + rect.width * anchor.current.fraction - anchor.current.x;
    }
    anchor.current = null;
  }, [zoom]);

  function zoomTo(nextZoom) {
    const viewport = grid.current;
    const rect = ruler.current.getBoundingClientRect();
    const fraction = position / 100;
    const playheadX = rect.left + rect.width * fraction;
    const trackLeft = rect.left + viewport.scrollLeft;
    const trackRight = viewport.getBoundingClientRect().left + viewport.clientWidth;
    const visible = playheadX >= trackLeft && playheadX <= trackRight;
    anchor.current = { fraction, x: visible ? playheadX : (trackLeft + trackRight) / 2 };
    setZoom(nextZoom);
  }

  function positionBeat(beat) {
    const start = Math.min(duration, beat.start);
    const end = Math.min(duration, beat.end);
    return { left: (start / scale * 100) + '%', width: ((end - start) / scale * 100) + '%' };
  }

  return (
    <section className="timeline" aria-label="Timeline">
      <div className="timeline-bar">
        <div className="timeline-heading">
          <h2><Film size={15} aria-hidden="true" /><span>Timeline</span></h2>
          {presentations}
        </div>
        <div className="timeline-zoom" role="group" aria-label="Timeline zoom">
          <button type="button" className="quiet-button" aria-label="Zoom out" title="Zoom out" disabled={zoom === 1}
            onClick={() => zoomTo(zoom / 2)}><Minus size={14} aria-hidden="true" /></button>
          <button type="button" className="quiet-button timeline-fit" aria-label="Fit timeline" title="Fit timeline" disabled={zoom === 1}
            onClick={() => zoomTo(1)}>Fit</button>
          <button type="button" className="quiet-button" aria-label="Zoom in" title="Zoom in" disabled={!duration || zoom === maxZoom}
            onClick={() => zoomTo(zoom * 2)}><Plus size={14} aria-hidden="true" /></button>
        </div>
        <div className="timeline-actions">
          {duration > 0 && <span className="mono timeline-meta">{timecode(duration)}</span>}
          <ReviewDialog {...{ project, cut, playback, history, busy }} />
          <ClockEdit {...{ cut, playback, history, busy }} />
          <ActionMenu label="Add" icon={Plus} align="end" disabled={busy} items={[
            { label: 'Video', icon: Video, onSelect: addVideo },
            ...(addScene ? [{ label: sceneText.scene, icon: Box, onSelect: addScene }] : []),
            { label: 'Projection surface', icon: PanelsTopLeft, onSelect: addSurface, disabled: (cut.projectionSurfaces?.length ?? 0) >= MAX_SURFACES },
            { label: 'Title', icon: Type, onSelect: () => addTitle() },
            { label: motionText.graphic, icon: ChartNoAxesColumn, onSelect: () => addTitle(true) },
            { label: 'Audio', icon: Music, onSelect: addAudio },
            ...(addSound ? [{ label: soundText.fx, icon: AudioLines, onSelect: addSound }] : []),
          ]} />
        </div>
      </div>
      <div className="timeline-grid" ref={grid} style={{'--timeline-zoom': zoom, gridTemplateRows: ['26px', ...(cut.videoLanes ?? []).map(() => '24px'), 'minmax(22px, 2fr)', ...(hasEffects ? ['auto'] : []), ...surfaces.map(() => '24px'), ...(hasElements ? ['auto'] : []), ...titleLanes(titles).map(() => '24px'), 'minmax(24px, 1fr)', ...audio.map(() => '24px')].join(' ')}}>
        <span className="timeline-ruler-label" aria-hidden="true" />
        <div className="timeline-ruler" ref={ruler}>
          <div className="ticks mono" aria-hidden="true">
            {ticks.map(tick => <span key={tick} style={{ left: tick / scale * 100 + '%' }}>{timecode(tick, !Number.isInteger(tick))}</span>)}
          </div>
          <input type="range" aria-label="Playhead" style={{ width: duration ? duration / scale * 100 + '%' : '100%' }} min="0" max={duration || 1} step=".01" value={time} onChange={event => seek(Number(event.target.value))} disabled={!duration} />
          <CueMarkers clock={cut.clock} scale={scale} seek={seek} />
        </div>
        <VideoLanes cut={cut} scale={scale} position={position} selected={selectedVideo} select={selectVideo}
          edit={history.editVideo} busy={busy} />
        <span className="timeline-label"><Clapperboard size={13} aria-hidden="true" />Clips</span>
        <BeatTrack timeline={timeline} currentBeat={currentBeat} select={select} playback={playback} cut={cut}
          commit={history.commit} capture={capture} busy={busy} scale={scale} />
        {hasEffects && <>
          <span className="timeline-label"><Sparkles size={13} aria-hidden="true" />Effects</span>
          <EffectTrack timeline={timeline} cut={cut} scale={scale} position={position} selectedId={effectId}
            select={selectEffect} commit={history.editEffect} busy={busy} />
        </>}
        {hasElements && <>
          <span className="timeline-label"><Scan size={13} aria-hidden="true" />Elements</span>
          <ElementTrack presentation={presentation} cut={cut} scale={scale} position={position} elements={elements} busy={busy} />
        </>}
        <ProjectionTracks lanes={surfaces} scale={scale}
          position={position} selected={activeSurface} select={selectSurface} edit={editSurface} busy={busy} />
        <TitleTracks titles={titles} scale={scale} position={position} selected={selectedTitle}
          select={selectTitle} edit={history.editTitle} busy={busy} />
        <button type="button" className="timeline-label subtitle-label" onClick={() => selectCaption(null)}
          aria-label="Edit cut subtitles" disabled={busy}><Captions size={13} aria-hidden="true" />Subtitles</button>
        <div className="subtitle-track" style={{ '--playhead': position + '%' }}>
          {timeline.map(beat => {
            const shot = cut.shots.find(shot => shot.beatId === beat.id);
            if (!shot) return null;
            return <button type="button" className={'subtitle-clip' + (!cut.subtitles || !shot.caption ? ' silent' : '')}
              key={beat.id} style={positionBeat(beat)} title={shot.caption || 'Add subtitle'}
              aria-label={'Edit subtitle: ' + (shot.caption || beat.caption || beat.id)} aria-pressed={captionId === beat.id}
              onClick={() => selectCaption(beat)} disabled={busy}>{shot.caption || 'Add subtitle'}</button>;
          })}
          {!!duration && <span className="playhead" aria-hidden="true" />}
        </div>
        <AudioTracks lanes={audio} scale={scale} position={position} selected={selectedAudio} select={selectAudio} busy={busy} />
      </div>
    </section>
  );
}
