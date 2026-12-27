// SPDX-License-Identifier: MIT
import React from 'react';
import { TimingField } from './clock-editor.jsx';
import { placeTitle } from './text-track.jsx';
import { BenchmarkFields, MotionFields } from './motion-inspector.jsx';
import { ColorPicker } from './color-picker.jsx';
import { SelectMenu } from './select-menu.jsx';
import { sceneText as t } from './scene-text.mjs';
import { VIDEO_FPS } from './video-clips.mjs';
import { Captions, Type } from 'lucide-react';
import { InspectorSection } from './inspector-section.jsx';
import { ShaderGallery } from './shader-gallery.jsx';
import { isRadiantPreset } from './radiant.mjs';
import { defaultTextStyle } from './text-layers.mjs';

export function TextStyleFields({ label, value, change }) {
  const style = value ?? defaultTextStyle();

  return <div className="text-style-fields">
    <ShaderGallery label={label} value={style.preset} change={preset => change({ ...style, preset })} />
    <ColorPicker label="Fill color" value={style.color} change={(color, group) => change({ ...style, color }, group)} />
    {style.preset !== 'plain' && <>
      {!isRadiantPreset(style.preset) && <ColorPicker label={style.preset === 'glow' ? 'Glow color' : 'Second fill color'}
        value={style.color2} change={(color2, group) => change({ ...style, color2 }, group)} />}
      <label>Intensity <input type="range" min="0" max="1" step=".01" value={style.intensity}
        onChange={event => change({ ...style, intensity: Number(event.target.value) })} /></label>
      <label>Speed <input type="range" min="0" max="4" step=".05" value={style.speed}
        onChange={event => change({ ...style, speed: Number(event.target.value) })} /></label>
    </>}
    <label>Entrance duration (frames) <input type="number" min="0" max="240" step="1" value={style.entranceFrames}
      onChange={event => change({ ...style, entranceFrames: Math.max(0, Math.min(240, Math.trunc(Number(event.target.value)))) })} /></label>
  </div>;
}

export function PictureStart({ cut, change }) {
  if (!cut.shots.length) return null;
  const seconds = Number(((cut.pictureStartFrame ?? 0) / VIDEO_FPS).toFixed(4));
  return <label className="picture-start">Picture starts at (s)
    <input key={seconds} type="number" min="0" step="any" defaultValue={seconds} onBlur={event => {
      const frames = Math.round(event.currentTarget.valueAsNumber * VIDEO_FPS);
      if (Number.isSafeInteger(frames) && frames >= 0 && frames !== (cut.pictureStartFrame ?? 0)) change(frames);
      else event.currentTarget.value = seconds;
    }} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }} />
  </label>;
}

export function TitleInspector({ title, cut, edit, playback, disabled }) {
  const change = (patch, group) => edit(title, { ...title, ...patch }, group);
  return <aside className="inspector" aria-label="Title inspector">
    <div className="panel-title"><h2><Type size={15} /> Title</h2></div>
    <fieldset className="inspector-fields" disabled={disabled}>
      <InspectorSection title="Title text and alignment" className="text-style-fields">
        <TimingField clock={cut.clock} item={title} change={next => edit(title,placeTitle(cut.titles,next))} />
        <label>Title text
          <textarea aria-label="Title text" rows="3" maxLength="300" value={title.text} onChange={event => change({ text: event.target.value })} />
        </label>
        <div className="select-field">Alignment
          <SelectMenu label="Alignment" value={title.align} disabled={disabled}
            options={[{ value: 'left', label: 'Left' }, { value: 'center', label: 'Center' }, { value: 'right', label: 'Right' }]}
            onChange={align => change({ align })} />
        </div>
      </InspectorSection>
      {title.graphic && <BenchmarkFields title={title} change={change} />}
      <MotionFields {...{ title, change, playback }} />
      <InspectorSection title="Appearance">
        {!title.graphic && <div className="text-style-fields">
          <label>{t.fontSize}<input aria-label={t.fontSize} type="range" min={10} max={240} value={title.style.fontSize ?? 68}
            onChange={e => change({ style: { ...title.style, fontSize: Number(e.target.value) } }, 'font-size')} />
            <output>{title.style.fontSize ?? 68}</output></label>
          <label>{t.weight}<input aria-label={t.weight} type="range" min={100} max={900} step={50} value={title.style.weight ?? 600}
            onChange={e => change({ style: { ...title.style, weight: Number(e.target.value) } }, 'font-weight')} /></label>
          <label><input type="checkbox" checked={!!title.style.scrim}
            onChange={e => change({ style: { ...title.style, scrim: e.target.checked } })} />{t.scrim}</label>
        </div>}
        {title.graphic ? <ColorPicker label="Fill color" value={title.style.color}
          change={(color, group) => change({ style: { ...title.style, color } }, group)} /> :
        <TextStyleFields key={title.id} label="Title style" value={title.style} change={(style, group) => change({ style }, group)} />}
        <button type="button" className="button" onClick={() => edit(title, undefined)}>Delete title</button>
      </InspectorSection>
    </fieldset>
  </aside>;
}

export function SubtitleFields({ cut, shot, updateCut, updateShot, showStyle = true }) {
  return <InspectorSection title={shot ? "Clip subtitles" : "Cut subtitles"} className="caption-section">
    <div className="setting-heading">
      <label htmlFor="cut-subtitles"><Captions size={15} /> Subtitles</label>
      <input id="cut-subtitles" role="switch" type="checkbox" checked={cut.subtitles} onChange={event => updateCut({ ...cut, subtitles: event.target.checked })} />
    </div>
    {showStyle && !shot && <TextStyleFields key={cut.id} label="Cut subtitle style" value={cut.captionStyle}
      change={(captionStyle, group) => updateCut({ ...cut, captionStyle }, group)} />}
    {shot && <>
      <label className="field-name" htmlFor="shot-caption">Subtitle text</label>
      <textarea id="shot-caption" rows="3" maxLength="300" value={shot.caption ?? ''} onChange={event => updateShot({ caption: event.target.value })} />
      <label className="subtitle-override">
        <input type="checkbox" checked={Boolean(shot.captionStyle)} onChange={event =>
          updateShot({ captionStyle: event.target.checked ? cut.captionStyle ?? defaultTextStyle() : null })} />
        Override subtitle style
      </label>
      {shot.captionStyle && <TextStyleFields key={cut.id + "/" + shot.beatId} label="Subtitle style" value={shot.captionStyle}
        change={(captionStyle, group) => updateShot({ captionStyle }, group)} />}
    </>}
  </InspectorSection>;
}

export function SubtitleInspector({ cut, shot, updateCut, updateShot, disabled }) {
  return <aside className="inspector" aria-label="Subtitle inspector">
    <div className="panel-title"><h2><Captions size={15} /> Subtitles</h2></div>
    <fieldset className="inspector-fields" disabled={disabled}>
      <SubtitleFields cut={cut} shot={shot} updateCut={updateCut} updateShot={updateShot} />
    </fieldset>
  </aside>;
}
