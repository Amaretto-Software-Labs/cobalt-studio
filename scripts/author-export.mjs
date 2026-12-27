// SPDX-License-Identifier: MIT
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { allVideos } from '../studio/video-clips.mjs';
import { validateCut } from '../studio/validate-cut.mjs';
import { verifyAudio } from '../studio/audio-store.mjs';
import { verifyVideos } from '../studio/video-store.mjs';
import { verifySource } from '../studio/project-store.mjs';
import { readBackground } from '../studio/background-store.mjs';
import { json } from './author-http.mjs';

export function hasTimelineMedia(cut) {
  return Boolean(cut.projectionSurfaces?.length || cut.audioClips?.length || cut.titles?.length || allVideos(cut).length);
}

export function createExports(dir, persistProject) {
  const jobs = new Map();
  const active = new Map();

  function cancel(id, res) {
    const job = jobs.get(id);
    if (!job) return json(res, 404, { error: 'Export job not found.' });
    if (job.localExport && job.progress < 1) {
      job.localExport.stopping = true;
      active.get(id)?.abort();
    }
    return json(res, 200, { state: job.state });
  }

  function status(id, res) {
    const job = jobs.get(id);
    return job ? json(res, 200, job) : json(res, 404, { error: 'Export job not found. Reopen the project to check its saved exports.' });
  }

  async function start(body, res, project, job) {
    const cut = body.cut;
    validateCut(cut, project.capture);
    if (!project.capture && !hasTimelineMedia(cut)) throw new Error('Add a title, add a video, or record a take before exporting.');
    if (cut.backgroundImage && cut.backgroundImage !== project.cuts[cut.id].backgroundImage) {
      await readBackground(dir, cut.backgroundImage);
    }
    if (!isDeepStrictEqual(body.baseCut, project.cuts[cut.id])) {
      return json(res, 409, { code: 'stale_project', error: 'This cut changed in another editor. Reload the project to continue.' });
    }
    const updated = { ...project, cuts: { ...project.cuts, [cut.id]: cut }, exports: { ...project.exports } };
    await Promise.all([verifyVideos(dir, cut), verifyAudio(dir, cut)]);
    const videoPath = project.capture ? await verifySource(dir, project.capture) : null;
    const id = body.jobId;
    if (typeof id !== 'string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id) || jobs.has(id)) {
      return json(res, 400, { error: 'A new export job ID is required.' });
    }
    const controller = new AbortController();
    active.set(id, controller);
    Object.assign(job, { id, state: 'rendering', localExport: { id } });
    if (jobs.size >= 8) jobs.delete(jobs.keys().next().value);
    jobs.set(id, job);
    // Acknowledge now, but keep the project write lock until the film has been persisted.
    json(res, 202, { id });
    await finishExport(job, updated, cut, videoPath, controller.signal);
  }

  async function finishExport(job, updated, cut, videoPath, signal) {
    try {
      const { exportCut } = await import('./export-cut.mjs');
      const relative = `exports/${updated.capture?.id ?? 'sequence'}/${cut.id}-${job.id}.${cut.format ?? 'mp4'}`;
      const background = cut.backgroundImage ? await readBackground(dir, cut.backgroundImage) : null;
      await exportCut({
        videoPath, background, videosDir: path.join(dir, 'videos'), audioDir: path.join(dir, 'audio'),
        capture: updated.capture, cut, outputPath: path.join(dir, relative), signal,
        onSceneStart: scene => { job.localExport.scene = scene; },
        onProgress: progress => {
          job.progress = progress;
          delete job.localExport.scene;
        },
      });
      updated.exports[cut.id] = '/media/' + relative;
      await persistProject(updated);
      job.state = 'complete';
      job.project = updated;
    } catch (error) {
      job.state = signal.aborted ? 'cancelled' : 'failed';
      if (!signal.aborted) job.error = error.message;
    } finally {
      active.delete(job.id);
      delete job.localExport;
    }
  }

  return { start, status, cancel };
}
