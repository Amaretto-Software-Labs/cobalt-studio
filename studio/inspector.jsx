// SPDX-License-Identifier: MIT
import React from 'react';
import { InspectorSection } from './inspector-section.jsx';
import { ElementInspector } from './element-inspector.jsx';
import { EffectInspector } from './effect-inspector.jsx';
import { BackgroundPicker } from './background-picker.jsx';
import { MIN_CAMERA_ZOOM, MAX_CAMERA_ZOOM, transitionDuration } from './composition.mjs';
import { PictureStart, SubtitleFields } from './text-inspector.jsx';
import { LocateFixed, RotateCcw, SlidersHorizontal } from 'lucide-react';

function Range({ label, value, min, max, step = 1, display, change }) {
  return (
    <label className="range-field">
      <span>{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={event => change(Number(event.target.value))} />
      <output className="mono" aria-hidden="true">{display(value)}</output>
    </label>
  );
}

export function Inspector({ effect, effectTime, selectEffect, editEffect, shot, updateShot, beat, capture, cut, disabled, onFocus, updateSubtitleCut, updateSubtitleShot, elements }) {
  const opening = capture?.timeline[0]?.id === beat?.id;
  const hasTransition = !opening || (cut.cameraStyle === 'angled' && Boolean(shot?.tiltX || shot?.tiltY));
  return (
    <aside className="inspector" aria-label={effect ? "Effect inspector" : "Shot inspector"}>
      <div className="panel-title">
        <h2><SlidersHorizontal size={15} /> {effect ? "Effect" : "Shot"}</h2>
      </div>
      <fieldset className="inspector-fields" disabled={disabled} onFocus={onFocus}>
        {!effect && shot && Boolean(elements?.targets.length) && <ElementInspector elements={elements}
          beat={beat} disabled={disabled} />}
        {!effect && shot && (
          <>
            <InspectorSection title="Framing" action={
              <button type="button" className="quiet-button" title="Reset framing" aria-label="Reset framing" onClick={() => updateShot({ zoom: 1, focusX: .5, focusY: .5, panX: 0, panY: 0 })}>
                  <RotateCcw size={14} />
                </button>
            }>
              {hasTransition ? (
                <div className="transition-timing">
                  <Range label="Transition duration" min={0} max={beat.end - beat.start} step="any"
                    value={transitionDuration(shot, beat, opening)}
                    display={value => value.toFixed(2) + ' s'}
                    change={seconds => updateShot({ transitionSeconds: Math.min(seconds, beat.end - beat.start) })} />
                </div>
              ) : <p className="timing-note">This opening shot starts in place.</p>}
              <Range label="Zoom" min={MIN_CAMERA_ZOOM} max={MAX_CAMERA_ZOOM} step={.01} value={shot.zoom} display={value => value.toFixed(2) + '×'} change={zoom => updateShot({ zoom })} />
              {['X', 'Y'].map(axis => <Range key={axis} label={'Pan ' + axis} min={-1} max={1} step={.01}
                value={shot['pan' + axis] ?? 0} display={value => Math.round(value * 100) + '%'}
                change={value => updateShot({ ['pan' + axis]: value })} />)}
              <Range label="Focus X" min={0} max={1} step={.01} value={shot.focusX} display={value => Math.round(value * 100) + '%'} change={focusX => updateShot({ focusX })} />
              <Range label="Focus Y" min={0} max={1} step={.01} value={shot.focusY} display={value => Math.round(value * 100) + '%'} change={focusY => updateShot({ focusY })} />
              <button
                type="button"
                className="button target-button"
                disabled={!beat.target || !capture}
                onClick={() => updateShot({
                  focusX: Math.max(0, Math.min(1, (beat.target.x + beat.target.width / 2) / capture.width)),
                  focusY: Math.max(0, Math.min(1, (beat.target.y + beat.target.height / 2) / capture.height)),
                })}
                title={beat.target ? 'Center on the captured element' : 'This clip has no captured element bounds'}
              >
                <LocateFixed size={14} /> Center on target
              </button>
            </InspectorSection>
            <InspectorSection title="Perspective" action={
              <button type="button" className="quiet-button" title="Reset perspective" aria-label="Reset perspective" onClick={() => updateShot({ tiltX: 0, tiltY: 0 })}>
                  <RotateCcw size={14} />
                </button>
            }>
              <Range label="Tilt X" min={-55} max={55} value={shot.tiltX} display={value => Math.round(value) + '°'} change={tiltX => updateShot({ tiltX })} />
              <Range label="Tilt Y" min={-55} max={55} value={shot.tiltY} display={value => Math.round(value) + '°'} change={tiltY => updateShot({ tiltY })} />
            </InspectorSection>
            <InspectorSection title="Depth and cursor">
              <Range label="Depth of field" min={0} max={1} step={.01} value={shot.depthOfField ?? 0}
                display={value => Math.round(value * 100) + '%'} change={depthOfField => updateShot({ depthOfField })} />
              <Range label="Cursor pulse" min={0} max={1} step={.01} value={shot.tickStrength ?? 0}
                display={value => Math.round(value * 100) + '%'} change={tickStrength => updateShot({ tickStrength })} />
            </InspectorSection>
          </>
        )}
        {shot && <EffectInspector shot={shot} beat={beat} capture={capture} cut={cut} time={effectTime} disabled={disabled}
          effect={effect} select={selectEffect} change={editEffect} />}
        {!effect && shot && <SubtitleFields cut={cut} shot={shot} updateCut={updateSubtitleCut} updateShot={updateSubtitleShot} />}
      </fieldset>
    </aside>
  );
}

export function CutInspector({ openBackgroundGallery, cut, capture, updateCut, changeBackgroundShader, updateSubtitleCut, changePictureStart, disabled }) {
  return <aside className="inspector" aria-label="Cut inspector">
    <div className="panel-title"><h2><SlidersHorizontal size={15} />Cut settings</h2></div>
    <fieldset className="inspector-fields" disabled={disabled}>
        <BackgroundPicker openGallery={openBackgroundGallery} key={capture?.id + '/' + cut.id} image={cut.backgroundImage} color={cut.backgroundColor} shader={cut.backgroundShader}
          changeShader={changeBackgroundShader} change={(fill, group) => {
          const { backgroundImage, backgroundColor, ...rest } = cut;
          updateCut({ ...rest, ...fill }, group);
        }} />
      {cut.shots.length > 0 && <InspectorSection title="Picture timing"><PictureStart cut={cut} change={changePictureStart} /></InspectorSection>}
      <SubtitleFields cut={cut} updateCut={updateSubtitleCut} />
    </fieldset>
  </aside>;
}
