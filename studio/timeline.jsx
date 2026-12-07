// SPDX-License-Identifier: MIT
import React from 'react';
import { BeatTrack } from './beat-track.jsx';
import { VideoLanes } from './video-lanes.jsx';
import { TitleTracks, titleLanes } from './text-track.jsx';
import { EffectTrack } from './effect-track.jsx';
import { Captions, Clapperboard, Film, Redo2, Sparkles, Type, Undo2, Video } from 'lucide-react';
import { timecode } from './project.js';

export function BeatList({ timeline, currentBeat, select, storyboard }) {
  return (
    <section className="beats" aria-label="Script beats">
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
                <span className="beat-number mono" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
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
          {storyboard.beats.map((beat, index) => (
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

export function Timeline({ timeline, currentBeat, select, playback, cut, history, effectId, selectEffect, capture, busy, addVideo, selectedVideo, selectVideo, addTitle, selectedTitle, selectTitle, captionId, selectCaption }) {
  const { duration, time, seek } = playback;
  const scale = duration + Math.min(duration * 0.1, 2) || 1;
  const tickInterval = Math.max(1, Math.ceil(duration / 8 / 5) * 5);
  const ticks = Array.from({ length: Math.floor(duration / tickInterval) + 1 }, (_, index) => index * tickInterval);
  const titles = cut.titles ?? [];
  const position = duration ? Math.min(100, time / scale * 100) : 0;

  function positionBeat(beat) {
    const start = Math.min(duration, beat.start);
    const end = Math.min(duration, beat.end);
    return { left: (start / scale * 100) + '%', width: ((end - start) / scale * 100) + '%' };
  }

  return (
    <section className="timeline" aria-label="Timeline">
      <div className="timeline-bar">
        <h2><Film size={15} /> Timeline</h2>
        <div className="timeline-history">
          <button type="button" className="quiet-button" disabled={!history.canUndo} onClick={history.undo}
            aria-label="Undo edit" aria-keyshortcuts="Meta+Z Control+Z" title="Undo edit (⌘Z / Ctrl+Z)"><Undo2 size={15} /></button>
          <button type="button" className="quiet-button" disabled={!history.canRedo} onClick={history.redo}
            aria-label="Redo edit" aria-keyshortcuts="Meta+Shift+Z Control+Shift+Z Control+Y" title="Redo edit (⌘⇧Z / Ctrl+Shift+Z / Ctrl+Y)"><Redo2 size={15} /></button>
        </div>
        <button type="button" className="button add-video" disabled={busy} onClick={addVideo}><Video size={13} aria-hidden="true" />Add video</button>
        <button type="button" className="button add-video" disabled={busy} onClick={addTitle}><Type size={13} aria-hidden="true" />Add title</button>
        <span className="mono timeline-meta">{cut.title}{duration > 0 && ' · ' + timecode(duration)}</span>
      </div>
      <div className="timeline-grid" style={{gridTemplateRows: ['26px', ...(cut.videoLanes ?? []).map(() => '24px'), 'minmax(22px, 2fr) auto', ...titleLanes(titles).map(() => '24px'), 'minmax(24px, 1fr)'].join(' ')}}>
        <span aria-hidden="true" />
        <div className="timeline-ruler">
          <div className="ticks mono" aria-hidden="true">
            {ticks.map(tick => <span key={tick} style={{ left: `min(${duration ? tick / scale * 100 : 0}%, calc(100% - 6ch - 4px))` }}>{timecode(tick)}</span>)}
          </div>
          <input type="range" aria-label="Playhead" style={{ width: duration ? duration / scale * 100 + '%' : '100%' }} min="0" max={duration || 1} step=".01" value={time} onChange={event => seek(Number(event.target.value))} disabled={!duration} />
        </div>
        <VideoLanes cut={cut} scale={scale} position={position} selected={selectedVideo} select={selectVideo}
          edit={history.editVideo} busy={busy} />
        <span className="timeline-label"><Clapperboard size={13} aria-hidden="true" />Picture</span>
        <BeatTrack timeline={timeline} currentBeat={currentBeat} select={select} playback={playback} cut={cut}
          commit={history.commit} capture={capture} busy={busy} scale={scale} />
        <span className="timeline-label"><Sparkles size={13} aria-hidden="true" />Effects</span>
        <EffectTrack timeline={timeline} cut={cut} scale={scale} position={position} selectedId={effectId}
          select={selectEffect} commit={history.editEffect} busy={busy} />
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
      </div>
    </section>
  );
}
