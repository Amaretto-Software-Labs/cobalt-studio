// SPDX-License-Identifier: MIT
import { blocksWalkthroughRoute } from './local-walkthrough.mjs';
import { spawn } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { mkdir, mkdtemp, stat } from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import { clipThumbnail } from './clip-thumbnail.mjs';
import { createLiveElementEdits } from './live-element-edits.mjs';
import { createReplayPreview } from './replay-preview.mjs';
import { createServer } from 'vite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual, parseArgs } from 'node:util';
import lockfile from 'proper-lockfile';
import { discoverElements, elementPromptCatalog } from '../studio/element-catalog.mjs';
import { proposeScript } from './script-agent.mjs';
import { validate } from './storyboard.mjs';
import { applyCutEditorial, sameRecording, withCutEditorial } from '../studio/script-editorial.mjs';
import { createCuts, validateCut } from '../studio/composition.mjs';
import { allVideos } from '../studio/video-clips.mjs';
import { presentationSpecs } from '../studio/presentations.mjs';
import { editHostedPresentations } from '../studio/host-presentations.mjs';
import { reuseHostedTake } from '../studio/host-reuse-take.mjs';
import { uploadAudio, verifyAudio } from '../studio/audio-store.mjs';
import { uploadVideo, verifyVideos, verifyScriptVideos } from '../studio/video-store.mjs';
import { uploadBackground, readBackground } from '../studio/background-store.mjs';
import { openProject, projectFromTake, readJson, savedScripts, saveScript, verifySource, writeJson } from '../studio/project-store.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const ui = path.join(root, 'studio');
const { values } = parseArgs({ options: {
  project: { type: 'string', default: path.join(root, 'projects/default') },
  'import-take': { type: 'string' }, 'trim-top': { type: 'string' }, port: { type: 'string', default: '4195' },
} });
const dir = path.resolve(values.project);
const file = path.join(dir, 'project.json');
const draftScope = createHash('sha256').update(dir).digest('hex');
const port = Number(values.port);
if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('Port must be an integer from 0 to 65535.');
// The studio owns this project until its process exits. Other studio windows can use the same server.
await mkdir(dir, { recursive: true });
try {
  await lockfile.lock(dir);
} catch (error) {
  if (error.code !== 'ELOCKED') throw error;
  throw new Error('Another studio is using this project. Open its existing URL or close it before restarting.');
}
let project = await openProject(dir, process.env.STUDIO_DEFAULT_SCRIPT || path.join(root, 'examples/style-title.json'), values['import-take'], values['trim-top']);
const liveElements = createLiveElementEdits(dir);
let operation = null;
let proposing = false;
let chatUpdate;
const exportsById = new Map();
const replayPreview = createReplayPreview(dir);

function json(res, status, value) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(value));
}

async function requestJson(req, limit = 1024 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new Error('Project request is too large.');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

async function record(storyboard) {
  validate(storyboard);
  for (const cut of Object.values(storyboard.cuts ?? {})) await Promise.all([verifyAudio(dir, cut), verifyScriptVideos(dir, cut)]);
  const inputs = path.join(dir, 'scripts');
  await mkdir(inputs, { recursive: true });
  const request = await mkdtemp(path.join(inputs, 'script-'));
  const planPath = path.join(request, 'storyboard.json');
  await writeJson(planPath, storyboard);
  const take = path.join(dir, 'takes', randomUUID());
  await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(root, 'scripts/record.mjs'), planPath, take], {
      cwd: root, stdio: ['ignore', 'inherit', 'pipe'],
    });
    let log = '';
    child.stderr.on('data', chunk => { process.stderr.write(chunk); log = (log + chunk).slice(-6000); });
    child.on('error', reject);
    child.on('exit', code => code === 0 ? resolve() : reject(new Error('Recording failed. ' +
      (log.match(/Demo failed at [^\n]*/)?.[0] ?? 'See the authoring server log.'))));
  });
  return projectFromTake(dir, take, { copy: false });
}

async function persistProject(updated) {
  await writeJson(file, updated);
  project = updated;
}

function hasTimelineMedia(cut) {
  return Boolean(cut.projectionSurfaces?.length || cut.audioClips?.length || cut.titles?.length || allVideos(cut).length);
}

async function archiveCutProject(previous) {
  if (!previous.capture && !Object.values(previous.cuts).some(hasTimelineMedia)) return;
  const folder = path.join(dir, 'takes', previous.capture?.id ?? randomUUID());
  await mkdir(folder, { recursive: true });
  await writeJson(path.join(folder, 'project.json'), previous);
}

async function editPresentations(body, res) {
  try {
    const result = editHostedPresentations(project, body, { same: isDeepStrictEqual, validateStoryboard: validate });
    await persistProject(result.project);
    return json(res, 200, result);
  } catch (error) {
    if (error.code === 'stale_project') return json(res, 409, { code: error.code, error: error.message });
    throw error;
  }
}

async function saveChanges(body, res) {
  const updated = { ...project, cuts: { ...project.cuts }, exports: { ...project.exports } };
  if (!Array.isArray(body.edits) || body.edits.length > Object.keys(project.cuts).length) throw new Error('Provide the cut edits to save.');
  for (const { cut, baseCut } of body.edits) {
    validateCut(cut, project.capture);
    if (!Object.hasOwn(project.cuts, cut.id)) throw new Error('Unknown presentation.');
    if (!isDeepStrictEqual(baseCut, project.cuts[cut.id]) && !isDeepStrictEqual(cut, project.cuts[cut.id])) {
      return json(res, 409, { code: 'stale_project', error: 'This cut changed in another editor. Reload the project to continue.' });
    }
    if (cut.backgroundImage && cut.backgroundImage !== project.cuts[cut.id].backgroundImage) await readBackground(dir, cut.backgroundImage);
    await Promise.all([verifyVideos(dir, cut), verifyAudio(dir, cut)]);
    updated.cuts[cut.id] = cut;
    if (!isDeepStrictEqual(project.cuts[cut.id], cut)) delete updated.exports[cut.id];
  }
  if (body.script !== undefined) {
    const currentText = project.editorText ?? JSON.stringify(project.scriptDraft ?? project.storyboard, null, 2);
    if (currentText !== body.baseScript && currentText !== body.script) {
      return json(res, 409, { code: 'stale_project', error: 'The script changed in another editor. Reload the project to continue.' });
    }
    if (body.script === null) {
      delete updated.editorText;
      delete updated.scriptDraft;
    } else {
      if (typeof body.script !== 'string' || Buffer.byteLength(body.script) > 1024 * 1024) throw new Error('The script must fit within 1 MiB.');
      updated.editorText = body.script;
    }
    if (currentText !== body.script) updated.chatRevision = randomUUID();
  }
  await persistProject(updated);
  return json(res, 200, project);
}

function revisePresentations(base, script, cuts, capture) {
  const after = applyCutEditorial(base, script, cuts, capture);
  const desired = presentationSpecs(script);
  const added = Object.keys(desired).filter(id => !Object.hasOwn(cuts, id));
  if (added.length) {
    Object.assign(after, createCuts(capture, { ...script, cuts: Object.fromEntries(added.map(id => [id, desired[id]])) }));
  }
  const retained = { ...cuts, ...after };
  const removed = Object.keys(presentationSpecs(base)).filter(id => !Object.hasOwn(desired, id));
  for (const id of removed) delete retained[id];
  return { after, retained, removed };
}

async function applyChat(body, res) {
  const stale = error => json(res, 409, { code: 'stale_project', error });
  if ((project.chatRevision ?? null) !== body.chatRevision) {
    return stale('The script conversation changed in another window. Reload the project to continue.');
  }
  validate(body.storyboard);
  const { conversation, ...script } = body.storyboard;
  const { conversation: previousConversation, ...active } = project.storyboard;
  if (!conversation?.length) throw new Error('Expected a completed chat turn.');
  const revision = randomUUID();
  const previous = project;
  const draft = { ...project, chatRevision: revision };
  delete draft.editorText;
  const base = body.baseStoryboard ?? active;
  if (body.baseStoryboard) validate(base);
  const matchesActive = isDeepStrictEqual(script, active);
  const sameJourney = sameRecording(script, active);
  const editorialOnly = body.edited && sameRecording(script, base) &&
    !isDeepStrictEqual(script, base);
  const shouldRecord = body.edited && !editorialOnly && (!matchesActive || !project.capture);
  let snapshot = previous;
  let editorialEdit;
  if (shouldRecord || editorialOnly) {
    snapshot = { ...previous, cuts: { ...previous.cuts }, exports: { ...previous.exports } };
    for (const [id, edit] of Object.entries(body.cutDrafts ?? {})) {
      if (!isDeepStrictEqual(edit.baseCut, previous.cuts[id])) {
        return stale('A cut changed in another window. Reload the project to continue.');
      }
      validateCut(edit.cut, project.capture);
      if (edit.cut.id !== id) throw new Error('Cut drafts must match their cut ID.');
      await Promise.all([verifyVideos(dir, edit.cut), verifyAudio(dir, edit.cut)]);
      snapshot.cuts[id] = edit.cut;
      delete snapshot.exports[id];
    }
  }
  if (editorialOnly) {
    if (body.cutEditorial && !isDeepStrictEqual(body.cutEditorial, withCutEditorial(active, snapshot.cuts, active, project.capture).cuts ?? {})) {
      return stale('The text layers changed while the agent was preparing the edit. Try again.');
    }
    const { after, retained, removed } = revisePresentations(base, script, snapshot.cuts, project.capture);
    for (const id of removed) delete snapshot.exports[id];
    const before = {};
    for (const [id, cut] of Object.entries(after)) {
      validateCut(cut, project.capture);
      await Promise.all([verifyAudio(dir, cut), verifyVideos(dir, cut)]);
      before[id] = snapshot.cuts[id];
      delete snapshot.exports[id];
    }
    editorialEdit = { before, after };
    draft.cuts = retained;
    draft.exports = snapshot.exports;
    draft.storyboard = sameJourney ? body.storyboard : { ...withCutEditorial(active, draft.cuts, active, project.capture), conversation };
  }
  if (matchesActive || (editorialOnly && sameJourney)) {
    draft.storyboard = body.storyboard;
    delete draft.scriptDraft;
  } else {
    draft.scriptDraft = body.storyboard;
  }
  await saveScript(dir, body.storyboard);
  await persistProject(draft);
  if (shouldRecord) {
    try {
      const updated = await record(body.storyboard);
      await archiveCutProject(snapshot);
      await persistProject({ ...updated, chatRevision: revision });
    } catch (error) {
      return json(res, 200, { project, recordingError: error.message });
    }
  }
  return json(res, 200, { project, editorialEdit });
}

async function reuseTake(body, res) {
  try {
    validate(body.storyboard);
    const result = reuseHostedTake(project, body);
    for (const cut of Object.values(result.editorialEdit.after)) {
      validateCut(cut, project.capture);
      await Promise.all([verifyAudio(dir, cut), verifyVideos(dir, cut)]);
    }
    await persistProject(result.project);
    return json(res, 200, result);
  } catch (error) {
    if (error.code === 'stale_project') return json(res, 409, { code: error.code, error: error.message });
    throw error;
  }
}

async function serveMedia(req, res, url) {
  const match = /^\/media\/(audio\/[a-f0-9]{64}\.wav|videos\/[a-f0-9]{64}\.mp4|takes\/[\w-]+\/(?:demo|preview)\.mp4|exports\/[\w-]+\/([a-z0-9-]+)-[\w-]+\.(mp4|webm))$/.exec(url.pathname);
  if (!match) return json(res, 404, { error: 'Media not found.' });
  const media = path.join(dir, match[1]);
  const { size } = await stat(media);
  let start = 0, end = size - 1;
  const headers = { 'Content-Type': media.endsWith('.wav') ? 'audio/wav' : media.endsWith('.webm') ? 'video/webm' : 'video/mp4', 'Accept-Ranges': 'bytes' };
  const range = req.headers.range;
  if (range) {
    const parts = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (parts && (parts[1] || parts[2])) {
      start = parts[1] ? Number(parts[1]) : Math.max(0, size - Number(parts[2]));
      end = parts[1] && parts[2] ? Math.min(Number(parts[2]), size - 1) : size - 1;
    } else start = size;
    if (start > end || start >= size) {
      res.writeHead(416, { 'Content-Range': 'bytes */' + size }); res.end(); return;
    }
    headers['Content-Range'] = `bytes ${start}-${end}/${size}`;
  }
  if (match[2]) {
    const active = Object.entries(project.exports).find(([, urlPath]) => urlPath === url.pathname);
    const name = active ? active[0] + path.extname(media) : path.basename(media);
    headers['Content-Disposition'] = `attachment; filename="${name}"`;
  }
  res.writeHead(range ? 206 : 200, { ...headers, 'Content-Length': end - start + 1 });
  if (req.method === 'HEAD') return res.end();
  const stream = createReadStream(media, { start, end });
  res.on('close', () => stream.destroy());
  stream.on('error', () => res.destroy());
  stream.pipe(res);
}

async function finishExport(job, updated, cut, videoPath) {
  try {
    const { exportCut } = await import('./export-cut.mjs');
    const relative = `exports/${updated.capture?.id ?? 'sequence'}/${cut.id}-${job.id}.${cut.format ?? 'mp4'}`;
    const background = cut.backgroundImage ? await readBackground(dir, cut.backgroundImage) : null;
    await exportCut({ videoPath, background, videosDir: path.join(dir, 'videos'), audioDir: path.join(dir, 'audio'), capture: updated.capture, cut, outputPath: path.join(dir, relative),
      onProgress: progress => { job.progress = progress; } });
    updated.exports[cut.id] = '/media/' + relative;
    await writeJson(file, updated);
    project = updated;
    job.state = 'complete';
    job.project = updated;
  } catch (error) {
    job.state = 'failed';
    job.error = error.message;
  } finally { operation = null; }
}

async function middleware(req, res, next) {
  const url = new URL(req.url, 'http://localhost');
  if (blocksWalkthroughRoute(url.pathname)) {
    return json(res, 403, { error: 'This action is unavailable in the recording target.' });
  }
  if (!url.pathname.startsWith('/media/') && !url.pathname.startsWith('/api/')) return next();
  if (url.pathname === '/media/clip-thumbnail' && req.method === 'GET') {
    const bytes = await clipThumbnail(dir, project.capture, url.searchParams);
    if (!bytes) return json(res, 404, { error: 'Clip thumbnail unavailable.' });
    res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Content-Length': bytes.length,
      'Cache-Control': 'private, max-age=31536000, immutable' });
    return res.end(bytes);
  }
  if (url.pathname.startsWith('/media/backgrounds/') && ['GET', 'HEAD'].includes(req.method)) {
    const id = url.pathname.slice('/media/backgrounds/'.length);
    const bytes = await readBackground(dir, id);
    const ext = path.extname(id).slice(1);
    res.writeHead(200, { 'Content-Type': 'image/' + (ext === 'jpg' ? 'jpeg' : ext), 'Content-Length': bytes.length,
      'Cache-Control': 'private, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' });
    return res.end(req.method === 'HEAD' ? undefined : bytes);
  }
  if (url.pathname.startsWith('/media/') && ['GET', 'HEAD'].includes(req.method)) return serveMedia(req, res, url);
  if (url.pathname.startsWith('/api/exports/') && req.method === 'GET') {
    const job = exportsById.get(url.pathname.slice('/api/exports/'.length));
    return job ? json(res, 200, job) : json(res, 404, { error: 'Export job not found. Reopen the project to check its saved exports.' });
  }
  if (url.pathname === '/api/progress' && req.method === 'GET') return json(res, 200, operation ?? { action: null, progress: 0 });
  if (url.pathname === '/api/project' && req.method === 'GET') {
    // A window reopened during a chat recording should load the resulting timeline.
    if (chatUpdate) await Promise.allSettled([chatUpdate]);
    res.setHeader('X-Studio-Draft-Scope', draftScope);
    return json(res, 200, project);
  }
  if (url.pathname === '/api/scripts' && req.method === 'GET') {
    const demos = process.env.STUDIO_LIBRARY_DIR || path.join(root, 'examples');
    const ids = await readJson(path.join(demos, 'samples.json'));
    const samples = await Promise.all(ids.map(async id => ({
      id, storyboard: await readJson(path.join(demos, id + '.json')),
    })));
    return json(res, 200, { saved: await savedScripts(dir), samples });
  }
  if (url.pathname === '/api/replay-frame' && req.method === 'POST') {
    if (req.headers.origin && new URL(req.headers.origin).host !== req.headers.host) return json(res, 403, { error: 'Origin mismatch.' });
    if (!req.headers['content-type']?.startsWith('application/json')) return json(res, 415, { error: 'Send a JSON request.' });
    const { captureId, cut, frame, fullStage } = await requestJson(req, 6 * 1024 * 1024);
    if (!project.capture || captureId !== project.capture.id) {
      return json(res, 409, { code: 'stale_project', error: 'The current take changed. Reload the project to continue.' });
    }
    return replayPreview(project.capture, cut, frame, fullStage === true, res);
  }
  if (req.method !== 'POST' || !['/api/elements/inspect-surfaces', '/api/elements/edit-surfaces', '/api/elements/apply', '/api/elements/inspect', '/api/elements/preview', '/api/presentations', '/api/audio', '/api/videos', '/api/backgrounds', '/api/script-agent', '/api/chat', '/api/scripts', '/api/record', '/api/save', '/api/export'].includes(url.pathname)) {
    return json(res, 404, { error: 'Unknown authoring operation.' });
  }
  if (req.headers.origin && new URL(req.headers.origin).host !== req.headers.host) return json(res, 403, { error: 'Origin mismatch.' });
  if (url.pathname === '/api/audio') return json(res, 200, await uploadAudio(req, dir));
  if (url.pathname === '/api/videos') return json(res, 200, await uploadVideo(req, dir));
  if (url.pathname === '/api/backgrounds') return json(res, 200, { id: await uploadBackground(req, dir) });
  if (!req.headers['content-type']?.startsWith('application/json')) return json(res, 415, { error: 'Send a JSON request.' });
  if (url.pathname === '/api/script-agent') {
    if (proposing) return json(res, 409, { error: 'An agent is already preparing a script revision.' });
    proposing = true;
    const controller = new AbortController();
    res.once('close', () => controller.abort());
    try {
      const { storyboard, cutDrafts, ...request } = await requestJson(req, 6 * 1024 * 1024);
      validate(storyboard);
      const cuts = { ...project.cuts };
      for (const id of Object.keys(cuts)) {
        const edit = cutDrafts?.[id];
        if (!edit) continue;
        if (!isDeepStrictEqual(edit.baseCut, cuts[id])) {
          return json(res, 409, { code: 'stale_project', error: 'A cut changed in another window. Reload the project to continue.' });
        }
        validateCut(edit.cut, project.capture);
        cuts[id] = edit.cut;
      }
      const baseStoryboard = withCutEditorial(storyboard, cuts, project.storyboard, project.capture);
      const cutEditorial = withCutEditorial(project.storyboard, cuts, project.storyboard, project.capture).cuts ?? {};
      const elementCatalog = project.capture?.uiReplaySha256 && sameRecording(project.storyboard, storyboard) &&
        (!request.cutId || Object.hasOwn(cuts, request.cutId))
        ? elementPromptCatalog(discoverElements({ ...project, cuts }, { cut: request.cutId }), request.instruction)
        : null;
      const proposal = await proposeScript({ ...request, storyboard: baseStoryboard, elementCatalog }, controller.signal);
      if (proposal.storyboard && sameRecording(project.storyboard, proposal.storyboard)) {
        const { after } = revisePresentations(baseStoryboard, proposal.storyboard, cuts, project.capture);
        for (const cut of Object.values(after)) validateCut(cut, project.capture);
      }
      return json(res, 200, { ...proposal, baseStoryboard, cutEditorial });
    } finally { proposing = false; }
  }
  if (operation) return json(res, 409, { error: 'Another authoring operation is in progress.' });
  operation = { action: url.pathname.slice(5), progress: 0 };
  try {
    const body = await requestJson(req, ['/api/save', '/api/chat', '/api/presentations'].includes(url.pathname) ? 6 * 1024 * 1024 : undefined);
    if (url.pathname.startsWith('/api/elements/')) {
      const result = await liveElements.run(url.pathname.split('/').pop(), body, project, persistProject);
      return json(res, 200, result);
    }
    if (url.pathname === '/api/scripts') return json(res, 200, { saved: await saveScript(dir, body.storyboard) });
    if (body.captureId !== (project.capture?.id ?? null)) {
      return json(res, 409, { code: 'stale_project', error: 'The current take changed. Reload the project to continue.' });
    }
    if (url.pathname === '/api/presentations') return await editPresentations(body, res);
    if (url.pathname === '/api/save') return await saveChanges(body, res);
    if (url.pathname === '/api/chat') {
      chatUpdate = applyChat(body, res);
      try { return await chatUpdate; }
      finally { chatUpdate = undefined; }
    }
    let updated;
    if (url.pathname === '/api/record') {
      if (body.reuseCapture) return await reuseTake(body, res);
      updated = await record(body.storyboard);
      await archiveCutProject(project);
    } else {
      const cut = body.cut;
      validateCut(cut, project.capture);
      if (!project.capture && !hasTimelineMedia(cut)) throw new Error('Add a title, add a video, or record a take before exporting.');
      if (cut.backgroundImage && cut.backgroundImage !== project.cuts[cut.id].backgroundImage) {
        await readBackground(dir, cut.backgroundImage);
      }
      if (!isDeepStrictEqual(body.baseCut, project.cuts[cut.id])) {
        return json(res, 409, { code: 'stale_project', error: 'This cut changed in another editor. Reload the project to continue.' });
      }
      updated = { ...project, cuts: { ...project.cuts, [cut.id]: cut }, exports: { ...project.exports } };
      if (!isDeepStrictEqual(project.cuts[cut.id], cut)) delete updated.exports[cut.id];
      if (url.pathname === '/api/export') {
        await Promise.all([verifyVideos(dir, cut), verifyAudio(dir, cut)]);
        const videoPath = project.capture ? await verifySource(dir, project.capture) : null;
        const id = body.jobId;
        if (typeof id !== 'string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id) || exportsById.has(id)) {
          return json(res, 400, { error: 'A new export job ID is required.' });
        }
        const job = { id, action: 'export', state: 'rendering', progress: 0 };
        if (exportsById.size >= 8) exportsById.delete(exportsById.keys().next().value);
        exportsById.set(id, job);
        operation = job;
        void finishExport(job, updated, cut, videoPath);
        return json(res, 202, { id });
      }
    }
    await persistProject(updated);
    json(res, 200, project);
  } finally { if (operation?.state !== 'rendering') operation = null; }
}

const server = await createServer({
  configFile: false, root: ui, cacheDir: path.join(dir, '.vite'),
  server: { host: '127.0.0.1', port, strictPort: true, hmr: false },
  plugins: [{ name: 'studio-author-api', configureServer(vite) {
    liveElements.attach(vite.httpServer, () => project);
    vite.middlewares.use((req, res, next) => void middleware(req, res, next).catch(error => {
      if (res.headersSent) res.destroy(); else json(res, error.code === 'ENOENT' ? 404 : 400, { error: error.message });
    }));
  } }],
});
await server.listen();
console.log('Cobalt Studio: ' + server.resolvedUrls.local[0].replace(/\/$/, ''));
