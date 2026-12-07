// SPDX-License-Identifier: MIT
import React, { useRef, useState } from 'react';
import { Clapperboard, Palette, Settings2, Maximize, Pause, Play, SkipBack, SkipForward, VolumeX } from 'lucide-react';
import { timecode } from './project.js';
import { HEIGHT, OUTPUT_HEIGHTS, outputSize } from './composition.mjs';
import { clamp, ResizeDivider, useElementSize } from './resize-divider.jsx';
import { PanelToggle } from './workbench.jsx';
import { EffectOverlay } from './effect-overlay.jsx';
import { TitleOverlay } from './title-overlay.jsx';
import { visibleTitles } from './text-layers.mjs';
import { Stage } from './stage.jsx';
import { defaultView } from './stage-navigation.mjs';

export function Preview({ openCutSettings, openShaders, effect, editEffect, previewEffect, layout, playback, capture, cut, shot, updateShot, updateCut, busy, title, editTitle, previewTitle }) {
  const screen = useRef(null);
  const filmSize = outputSize(cut);
  const [panes, { width }] = useElementSize();
  const [stageRatio, setStageRatio] = useState(0.4);
  const available = Math.max(1, Math.round(width) - 6);
  const minimum = Math.min(100, Math.floor(available / 4));
  const stageWidth = clamp(Math.round(available * stageRatio), minimum, available - minimum);
  const [stageView, setStageView] = useState(defaultView);
  const { video, canvas, duration, time, playing, mediaError, setMediaError, playPause, step, view, setView } = playback;

  const shownTitle = title && visibleTitles(cut, Math.min(time, Math.max(0, duration - 1e-7))).find(item => item.id === title.id);

  async function fullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await screen.current?.requestFullscreen();
    } catch (error) {
      setMediaError(error.message);
    }
  }

  return (
    <section ref={screen} className="viewer" aria-label="Video preview">
      <div className="viewer-bar">
        <div className="viewer-heading">
          {!layout.panels.beats.open && <PanelToggle id="beats" layout={layout} />}
          <h2><i className="indicator" /> Program</h2>
          <button type="button" className="shader-shortcut" disabled={busy} aria-haspopup="dialog" onClick={openShaders}><Palette size={14} /> Shaders</button>
          <button type="button" className="icon-button" title="Cut settings" aria-label="Cut settings" onClick={openCutSettings}><Settings2 size={15} /></button>
        </div>
        <div className="view-switcher" role="group" aria-label="Preview view">
          {['Film', 'Stage', 'Split'].map(label => (
            <button type="button" key={label} aria-pressed={view === label.toLowerCase()}
              onClick={() => setView(label.toLowerCase())}>{label}</button>
          ))}
        </div>
        <div className="viewer-settings">
          <select className="mono viewer-format" aria-label="Export resolution" title="Export resolution" disabled={busy || !capture}
            value={cut.outputHeight ?? HEIGHT} onChange={event => updateCut({ ...cut, outputHeight: Number(event.target.value) })}>
            {OUTPUT_HEIGHTS.map(height => <option key={height} value={height}>{height * 16 / 9} × {height}</option>)}
          </select>
          {!layout.panels.inspector.open && <PanelToggle id="inspector" layout={layout} />}
        </div>
      </div>
      <div className={'preview-deck' + (view === 'split' ? ' split-view' : '')}>
        {capture?.videoUrl && (
          <video
            key={capture.id}
            ref={video}
            src={capture.videoUrl}
            muted
            aria-hidden="true"
            playsInline
            preload="auto"
            onError={() => setMediaError('The source recording could not be loaded.')}
          />
        )}
        <div ref={panes} className="preview-panes" style={{ '--stage-share': stageRatio + 'fr', '--film-share': (1 - stageRatio) + 'fr' }}>
          <div id="stage-pane" className="video-frame stage-frame" hidden={view === 'film'}>
            {view === 'split' && <span className="preview-label">Stage</span>}
            <Stage visible={view !== 'film'} view={stageView} setView={setStageView} shot={shot} updateShot={updateShot} busy={busy}
              pause={playback.pauseAtDisplayedTime} capture={capture} cut={cut} time={time} source={capture ? video : undefined} />
          </div>
          {view === 'split' && <ResizeDivider label="Stage and Film" controls="stage-pane film-pane" size={stageWidth}
            min={minimum} max={available - minimum} resize={value => setStageRatio(value / available)} />}
          <div id="film-pane" className="video-frame film-frame" hidden={view === 'stage'}>
            {view === 'split' && <span className="preview-label">Film</span>}
            {effect?.rect && capture && view !== 'stage' && !playing && !busy && <EffectOverlay key={effect.id}
              effect={effect} capture={capture} cut={cut} time={time} change={editEffect} preview={previewEffect} pause={playback.pause} />}
            {shownTitle && playback.textFontReady && view !== 'stage' && !playing && !busy && <TitleOverlay key={title.id}
              title={title} edit={editTitle} preview={previewTitle} pause={playback.pause} />}
            {capture ? (
              <canvas ref={canvas} width={filmSize.width} height={filmSize.height} role="img" aria-label={cut.title + ' preview'} />
            ) : (
              <div className="empty-frame">
                <div className="empty-icon"><Clapperboard size={28} strokeWidth={1.5} /></div>
                <p>Ready to record</p>
                <span>Run the demo script to start editing.</span>
              </div>
            )}
          </div>
        </div>
        {mediaError && <p className="media-error" role="alert">{mediaError}</p>}
      </div>
      <div className="transport">
        <div className="transport-time mono">
          <span>{timecode(time, true)}</span>
          <span className="transport-total"> / {timecode(duration)}</span>
        </div>
        <div className="transport-buttons">
          <button type="button" className="icon-button" disabled={!capture} onClick={() => step(-1)} aria-label="Previous beat" title="Previous beat">
            <SkipBack size={16} />
          </button>
          <button type="button" className="play-button icon-button" disabled={!capture} onClick={playPause} aria-label={playing ? 'Pause' : 'Play'} title={playing ? 'Pause' : 'Play'}>
            {playing ? <Pause size={17} fill="currentColor" /> : <Play size={17} fill="currentColor" />}
          </button>
          <button type="button" className="icon-button" disabled={!capture} onClick={() => step(1)} aria-label="Next beat" title="Next beat">
            <SkipForward size={16} />
          </button>
        </div>
        <div className="transport-options">
          <span className="silent-indicator" title="Silent preview"><VolumeX size={15} /></span>
          <button type="button" className="icon-button" onClick={fullscreen} disabled={!capture} aria-label="Fullscreen preview" title="Fullscreen preview">
            <Maximize size={16} />
          </button>
        </div>
      </div>
    </section>
  );
}
