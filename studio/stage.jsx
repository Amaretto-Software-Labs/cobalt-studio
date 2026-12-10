// SPDX-License-Identifier: MIT
import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ElementDepthHandle } from './element-depth-handle.jsx';
import { elementDepths } from './element-depth.mjs';
import { isDepthAnimation } from './element-animations.mjs';
import { ElementPicker } from './element-picker.jsx';
import { activeProjections } from './projection-surfaces.mjs';
import { ProjectionHandles } from './projection-handles.jsx';
import { StageToolbar } from './stage-toolbar.jsx';
import { shotAt } from './composition.mjs';
import { cameraHandles, CameraGizmo } from './camera-gizmo.jsx';
import { cameraGeometry, HEIGHT, projection, projectionStagePlane, renderStage, WIDTH } from './stage-renderer.mjs';
import { useStageGestures } from './stage-gestures.js';
import { snapshot, subscribe } from './appearance/preference.mjs';
import './stage.css';

const neutralCamera = { zoom: 1, focusX: 0.5, focusY: 0.5, tiltX: 0, tiltY: 0 };

export function Stage({ visible, capture, cut, time, source, view, setView, shot, updateShot, busy, pause, elements, picture, depths, frame, surfaceEditor, stageProjections }) {
  const { theme } = useSyncExternalStore(subscribe, snapshot);
  const canvas = useRef(null);
  const surface = useRef(null);
  const overlay = useRef(null);
  const previous = useRef(null);
  const [dragMode, setDragMode] = useState('orbit');
  const canPick = !busy && Boolean(elements?.frames?.count && elements.targets.some(element => element.width > 0 && element.height > 0));
  const picking = dragMode === 'elements' && canPick;
  const depthEdit = canPick && isDepthAnimation(elements.animation);
  const outlinedDepths = picking || depthEdit ? elementDepths(elements.animations, elements.playheadFrame - elements.frames.first) : null;
  const sceneId = capture?.id + '/' + cut.id + '/' + frame;
  const sceneImage = picture?.stageImage ?? (picture?.bounds.x === 0 && picture.bounds.y === 0 &&
    picture.bounds.width === capture.width && picture.bounds.height === capture.height ? picture.image : null);
  const scene = sceneImage && picture.depthLayers?.length ? { id: sceneId, image: sceneImage, layers: picture.depthLayers, depths } : null;
  // A depth drag changes the cut immediately. Keep this frame's textures while replay refreshes them.
  const retained = previous.current;
  const painted = scene ?? (retained?.id === sceneId && retained.depths.size === depths.size &&
    [...depths.keys()].every(id => retained.depths.has(id)) ? retained : null);
  const paintedLayers = painted?.layers;
  const pickedTargets = outlinedDepths && elements.targets.map(target => {
    const bounds = paintedLayers?.find(layer => layer.target === target.id)?.bounds;
    return bounds ? { ...target, x: bounds.x / capture.width, y: bounds.y / capture.height,
      width: bounds.width / capture.width, height: bounds.height / capture.height } : target;
  });
  const navigationMode = dragMode === 'elements' ? 'orbit' : dragMode;
  const [size, setSize] = useState({ width: WIDTH, height: HEIGHT });
  const pose = capture && cut ? shotAt(capture, cut, time) : null;
  const activeSurfaces = activeProjections(cut, time)
    .map(pose => stageProjections?.find(item => item.surface.id === pose.id)?.surface ?? pose)
    .sort((a, b) => Number(a.id === surfaceEditor?.selected) - Number(b.id === surfaceEditor?.selected) || a.z - b.z);
  const geometry = cameraGeometry(capture, cut, pose ?? neutralCamera);
  const projectionPlane = projectionStagePlane(cut, geometry.plane);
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
    if (scene || previous.current?.id !== sceneId) previous.current = scene;
    const draw = () => renderStage(ctx, painted?.image ?? video, capture, pose ?? neutralCamera, time, project, geometry, theme, paintedLayers, depths, stageProjections, cut.projectionLight, projectionPlane);
    draw();
    video?.addEventListener('seeked', draw);
    video?.addEventListener('loadeddata', draw);
    return () => {
      video?.removeEventListener('seeked', draw);
      video?.removeEventListener('loadeddata', draw);
    };
  }, [visible, size, scale, source, capture, pose, time, project, geometry, theme, scene, sceneId, painted, paintedLayers, depths, stageProjections, cut.projectionLight, projectionPlane]);

  return (
    <>
      <div className="studio-stage" ref={surface} data-drag-mode={picking ? 'elements' : navigationMode} tabIndex={0} role="group" aria-label="Stage viewport"
        title="Drag to navigate · Shift-drag or right-drag to pan · Scroll to zoom · Double-click to frame" {...events}>
        <canvas ref={canvas} width={size.width} height={size.height} role="img"
          aria-label="3D stage overview showing the film camera, view frustum, focus point and recording plane" />
        <svg ref={overlay} className="stage-overlay" viewBox={`0 0 ${WIDTH} ${HEIGHT}`} aria-hidden={picking || depthEdit || activeSurfaces.length ? undefined : true}>
          {shot && !busy && !picking && !depthEdit && <CameraGizmo handles={handles} grab={grab} />}
          {!busy && !picking && !depthEdit && surfaceEditor && scale > 0 && activeSurfaces.map(pose =>
            <ProjectionHandles key={pose.id} authored={cut.projectionSurfaces.find(item => item.id === pose.id)}
              pose={pose} frame={frame} project={project} plane={projectionPlane} scale={scale} editor={surfaceEditor} />)}
          {(picking || depthEdit) && <ElementPicker elements={picking ? pickedTargets : pickedTargets.filter(target => elements.animation.targets.includes(target.id))}
            selected={depthEdit ? elements.animation.targets : elements.selection} select={elements.select}
            project={project} plane={geometry.plane} depths={outlinedDepths} />}
          {depthEdit && scale > 0 && <ElementDepthHandle elements={{ ...elements, targets: pickedTargets }} depths={outlinedDepths} project={project}
            plane={geometry.plane} scale={scale} pause={pause} />}
        </svg>
      </div>
      <StageToolbar canPick={canPick}
        dragMode={picking ? dragMode : navigationMode} setDragMode={setDragMode} view={view} setView={setView} />
    </>
  );
}
