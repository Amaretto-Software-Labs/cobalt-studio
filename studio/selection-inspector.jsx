// SPDX-License-Identifier: MIT
import React from 'react';
import { AudioInspector } from './audio-editor.jsx';
import { VideoInspector } from './video-editor.jsx';
import { ProjectionInspector } from './projection-inspector.jsx';
import { MAX_SURFACES } from './projection-surfaces.mjs';
import { VIDEO_FPS } from './video-clips.mjs';
import { SubtitleInspector, TitleInspector } from './text-inspector.jsx';
import { CutInspector, Inspector } from './inspector.jsx';

function SurfaceInspector({ surface, cut, capture, shot, history, playback, controls, setVideoOpen, disabled }) {
  const { editSurface, editSurfacePose } = controls;
  const sourceVideos = [...cut.shots.flatMap(shot => shot.video ? [{ id: shot.beatId, video: shot.video }] : []),
    ...(cut.videoLanes ?? []).flat()];
  const surfaceTargets = [...new Map((capture?.timeline ?? []).flatMap(beat => beat.elements ?? [])
    .filter(item => item.width > 0 && item.height > 0).map(item => [item.id, item])).values()];
  function focusCamera(pose) {
    history.editCut({
      ...cut,
      projectionSurfaces: cut.projectionSurfaces.map(item => ({ ...item, followCamera: item.id === surface.id })),
      shots: cut.shots.map(item => item.beatId === shot.beatId ? { ...item,
        focusX: Math.max(0, Math.min(1, pose.x)), focusY: Math.max(0, Math.min(1, pose.y)), panX: 0, panY: 0 } : item),
    });
  }
  return <ProjectionInspector focusCamera={shot ? focusCamera : undefined} surface={surface} cut={cut}
    capture={capture} targetOptions={surfaceTargets} frame={playback.frame} change={patch => editSurface(surface, patch)}
    sourceVideos={sourceVideos} changeCamera={projectionCamera => history.editCut({ ...cut, projectionCamera })}
    changeLight={projectionLight => history.editCut({ ...cut, projectionLight })} changePose={editSurfacePose}
    importVideo={() => setVideoOpen('surface')} seek={frame => playback.seek(frame / VIDEO_FPS)} disabled={disabled} />;
}

export function SelectionInspector({ selection, cut, capture, editedCapture, history, playback, controls,
  setVideoOpen, elements, updateShot, selectEffect, editEffect, disabled }) {
  const { cutSettings, surface, shot, title, captionSelection, audio, selectedClip, beatIndex, effect, currentBeat } = selection;
  function editAudio(next) {
    const audioClips = next
      ? cut.audioClips.map(item => item.id === audio.id ? next : item)
      : cut.audioClips.filter(item => item.id !== audio.id);
    history.editCut({ ...cut, audioClips: audioClips.length ? audioClips : undefined });
  }

  if (cutSettings || (!shot && !title && !captionSelection && !selectedClip && !audio && !surface))
    return <CutInspector openBackgroundGallery={cutSettings === 'shaders'} cut={cut} capture={capture}
      updateCut={history.editCut} updateSubtitleCut={history.editCut} disabled={disabled}
      changeBackgroundShader={backgroundShader => history.editCut({ ...cut, backgroundShader })}
      changePictureStart={pictureStartFrame => history.editCut({ ...cut, pictureStartFrame })} />;
  if (surface) return <SurfaceInspector key={surface.id} surface={surface} cut={cut} capture={capture}
    shot={shot} history={history} playback={playback} controls={controls} setVideoOpen={setVideoOpen} disabled={disabled} />;
  if (title) return <TitleInspector cut={cut} playback={playback} title={title} edit={history.editTitle} disabled={disabled} />;
  if (captionSelection) {
    const captionShot = cut.shots.find(item => item.beatId === captionSelection.beatId);
    return <SubtitleInspector cut={cut} shot={captionShot} updateCut={history.editCut}
      updateShot={(patch, group) => captionShot && history.editShot(captionShot.beatId, patch, group)} disabled={disabled} />;
  }
  if (audio) return <AudioInspector playback={playback} update={history.editCut} cut={cut} key={audio.id} item={audio} edit={editAudio} busy={disabled} />;
  if (selectedClip) return <VideoInspector key={selectedClip.id} item={selectedClip} cut={cut} beatIndex={beatIndex}
    openScene={() => { playback.pause(); setVideoOpen({ scene: true, item: selectedClip }); }}
    time={playback.time} edit={history.editVideo} busy={disabled}
    projectOnSurface={(cut.projectionSurfaces?.length ?? 0) < MAX_SURFACES ? () => controls.projectVideo(selectedClip) : undefined} />;
  return <Inspector elements={elements} updateSubtitleCut={history.editCut} updateSubtitleShot={updateShot}
    effect={effect} effectTime={playback.time} selectEffect={item => selectEffect(currentBeat, item)} editEffect={editEffect}
    shot={shot} updateShot={updateShot} beat={currentBeat} cut={cut} capture={editedCapture} disabled={disabled}
    onFocus={playback.pauseAtDisplayedTime} />;
}
