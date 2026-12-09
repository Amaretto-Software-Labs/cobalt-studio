// SPDX-License-Identifier: MIT
import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ElementPicker } from './element-picker.jsx';
import { StageToolbar } from './stage-toolbar.jsx';
import { shotAt } from './composition.mjs';
import { cameraHandles, CameraGizmo } from './camera-gizmo.jsx';
import { cameraGeometry, HEIGHT, projection, renderStage, WIDTH } from './stage-renderer.mjs';
import { useStageGestures } from './stage-gestures.js';
import { snapshot, subscribe } from './appearance/preference.mjs';
import './stage.css';

const neutralCamera = { zoom: 1, focusX: 0.5, focusY: 0.5, tiltX: 0, tiltY: 0 };

export function Stage({ visible, capture, cut, time, source, view, setView, shot, updateShot, busy, pause, elements }) {
  const { theme } = useSyncExternalStore(subscribe, snapshot);
  const canvas = useRef(null);
  const surface = useRef(null);
  const overlay = useRef(null);
  const [dragMode, setDragMode] = useState('orbit');
  const canPick = !busy && Boolean(elements?.frames?.count && elements.targets.some(element => element.width > 0 && element.height > 0));
  const picking = dragMode === 'elements' && canPick;
  const navigationMode = dragMode === 'elements' ? 'orbit' : dragMode;
  const [size, setSize] = useState({ width: WIDTH, height: HEIGHT });
  const pose = capture && cut ? shotAt(capture, cut, time) : null;
  const geometry = cameraGeometry(capture, cut, pose ?? neutralCamera);
  const { project, pointOnPlane } = projection(view);
  const scale = Math.min(size.width / WIDTH, size.height / HEIGHT);
  const handles = cameraHandles(project, pointOnPlane, geometry.camera, scale, geometry.plane);
  const { events, grab } = useStageGestures({ surface, overlay, view, setView, dragMode: navigationMode, shot, updateShot, busy, pause, scope: (capture?.id ?? '') + '/' + cut.id });

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width && height) setSize({ width: Math.round(width), height: Math.round(height) });
    });
    observer.observe(surface.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!visible) return;
    const ctx = canvas.current.getContext('2d');
    ctx.setTransform(scale, 0, 0, scale, (size.width - WIDTH * scale) / 2, (size.height - HEIGHT * scale) / 2);
    const video = source?.current;
    const draw = () => renderStage(ctx, video, capture, pose ?? neutralCamera, time, project, geometry, theme);
    draw();
    video?.addEventListener('seeked', draw);
    video?.addEventListener('loadeddata', draw);
    return () => {
      video?.removeEventListener('seeked', draw);
      video?.removeEventListener('loadeddata', draw);
    };
  }, [visible, size, scale, source, capture, pose, time, project, geometry, theme]);

  return (
    <>
      <div className="studio-stage" ref={surface} data-drag-mode={picking ? 'elements' : navigationMode} tabIndex={0} role="group" aria-label="Stage viewport"
        title="Drag to navigate · Shift-drag or right-drag to pan · Scroll to zoom · Double-click to frame" {...events}>
        <canvas ref={canvas} width={size.width} height={size.height} role="img"
          aria-label="3D stage overview showing the film camera, view frustum, focus point and recording plane" />
        <svg ref={overlay} className="stage-overlay" viewBox={`0 0 ${WIDTH} ${HEIGHT}`} aria-hidden={picking ? undefined : true}>
          {shot && !busy && !picking && <CameraGizmo handles={handles} grab={grab} />}
          {picking && <ElementPicker elements={elements.targets} selected={elements.selectedId} select={elements.select}
            project={project} plane={geometry.plane} />}
        </svg>
      </div>
      <StageToolbar canPick={canPick}
        dragMode={picking ? dragMode : navigationMode} setDragMode={setDragMode} view={view} setView={setView} />
    </>
  );
}
