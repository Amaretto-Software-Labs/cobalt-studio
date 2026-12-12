// SPDX-License-Identifier: MIT
import { Circle, RotateCw } from 'lucide-react';
import { sameRecording } from './script-editorial.mjs';
import { parseStoryboard } from './project.js';

export function projectActions({ state, playback, history, confirm, recordingAvailable, host,
  setScriptOpen, hasDrafts, unsaved, editedCapture, selectPresentation }) {
  const { project } = state;
  const capture = project.capture;
  async function record(storyboard, reuseMatchingTake = false) {
    if (reuseMatchingTake && capture && sameRecording(project.storyboard, storyboard)) {
      playback.pause();
      if (!await state.save()) return false;
      return state.record(storyboard, { reuseCapture: true, onEditorialEdit: history.recordEditorialEdit });
    }
    if (!recordingAvailable) {
      host?.openRecordingSetup?.();
      return false;
    }
    if (editedCapture && !await confirm({
      title: 'Record a new take?',
      message: hasDrafts
        ? 'This replaces the active capture and discards unsaved cut edits.'
        : 'This replaces the active capture and resets the presentations.',
      confirmLabel: 'Record new take',
      icon: Circle,
    })) return false;
    playback.pause();
    return state.record(storyboard);
  }

  function recordDraft() {
    if (!recordingAvailable) return host?.openRecordingSetup?.();
    try {
      void record(parseStoryboard(state.script));
    } catch {
      setScriptOpen(true);
    }
  }

  async function managePresentation(action, id, title) {
    playback.pause();
    const next = await state.managePresentation(action, id, title);
    if (next) selectPresentation(next);
    return next;
  }

  async function reloadProject() {
    if (unsaved && !await confirm({
      title: 'Reload the project?',
      message: 'Your unsaved edits will be discarded.',
      confirmLabel: 'Reload project',
      icon: RotateCw,
    })) return;
    void state.reload();
  }

  return { record, recordDraft, managePresentation, reloadProject };
}
