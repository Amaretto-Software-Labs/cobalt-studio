// SPDX-License-Identifier: MIT
import React, { useState } from 'react';
import { SelectMenu } from './select-menu.jsx';
import { Seconds } from './seconds-field.jsx';
import { InspectorSection } from './inspector-section.jsx';
import { sceneText as t } from './scene-text.mjs';
import { useHostCapability } from './host.mjs';
import { Box, Film, PanelsTopLeft, Trash2 } from 'lucide-react';
import { clipFrames, fitsLane, slipVideo, trimVideo, VIDEO_FPS } from './video-clips.mjs';

export function VideoInspector({ item, cut, beatIndex, time, edit, openScene, projectOnSurface, busy }) {
  const scenes = useHostCapability('scenes');
  const hosted = useHostCapability('sceneRender');
  const { video } = item, length = clipFrames(video);
  const [error, setError] = useState('');
  function change(patch) {
    const next = { ...item, ...patch };
    if (next.lane && !fitsLane(cut.videoLanes?.[next.lane - 1] ?? [], next)) {
      setError('This placement overlaps another clip on the same lane.');
      return false;
    }
    setError('');
    edit(item, next);
    return true;
  }
  return <aside className="inspector"><div className="panel-title"><h2><Film size={15} />Video clip</h2></div>
    <fieldset className="inspector-fields" disabled={busy}><InspectorSection title="Placement">
      <strong>{video.name}</strong>
      {(scenes || video.scene) && <button type="button" className="button" onClick={openScene}>
        <Box size={14} />{!scenes ? t.view : video.scene ? t.edit : t.replace}
      </button>}
      {video.scene && <span className="media-import-note">{hosted ? t.hosted : scenes ? t.draft : t.offline}</span>}
      <button type="button" className="button" disabled={!projectOnSurface} onClick={projectOnSurface}>
        <PanelsTopLeft size={14} />Project on surface
      </button>
      <div className="clip-field">Lane
        <SelectMenu label="Lane" value={item.lane} disabled={busy} options={[
          { value: 0, label: 'Clips' },
          ...(cut.videoLanes ?? []).map((_, i) => ({ value: i + 1, label: 'Video ' + (i + 1) })),
          { value: (cut.videoLanes?.length ?? 0) + 1, label: 'New video lane' },
        ]} onChange={lane => change(lane
          ? { lane, startFrame: item.startFrame ?? Math.round(time * VIDEO_FPS) }
          : { lane, index: Math.max(0, beatIndex) })} />
      </div>
      {item.lane > 0 && <Seconds label="Timeline start (s)" frames={item.startFrame} min={0} max={Number.MAX_SAFE_INTEGER}
        change={startFrame => change({ startFrame })} />}
    </InspectorSection><InspectorSection title="Trim">
      {length < video.frames && <label className="clip-field">{t.slip}
        <input aria-label={t.slip} type="number" step={1} min={0} max={video.frames - length} value={video.inFrame}
          onChange={event => {
            const n = event.target.valueAsNumber;
            if (Number.isSafeInteger(n) && n >= 0 && n <= video.frames - length) change({ video: slipVideo(video, n) });
          }} />
      </label>}
      <Seconds label="Source in (s)" frames={video.inFrame} min={0} max={video.outFrame - 1}
        change={frame => change({ video: trimVideo(video, frame, video.outFrame) })} />
      <Seconds label="Source out (s)" frames={video.outFrame} min={video.inFrame + 1} max={video.frames}
        change={frame => change({ video: trimVideo(video, video.inFrame, frame) })} />
    </InspectorSection><InspectorSection title="Transitions">
      <Seconds label="Fade in (s)" frames={video.fadeIn} min={0} max={length - video.fadeOut} change={fadeIn => change({video:{...video, fadeIn}})} />
      <Seconds label="Fade out (s)" frames={video.fadeOut} min={0} max={length - video.fadeIn} change={fadeOut => change({video:{...video, fadeOut}})} />
    </InspectorSection>
      {error && <p role="alert">{error}</p>}
      <button type="button" className="button" onClick={() => edit(item, null)}><Trash2 size={14} />Remove clip</button>
    </fieldset></aside>;
}
