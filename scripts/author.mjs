// SPDX-License-Identifier: MIT
import { inspectMix } from './mix.mjs';
import { sceneRequest } from './scene-http.mjs';
import { blocksWalkthroughRoute } from './local-walkthrough.mjs';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp } from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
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
import { presentationSpecs } from '../studio/presentations.mjs';
import { editHostedPresentations } from '../studio/host-presentations.mjs';
import { reuseHostedTake } from '../studio/host-reuse-take.mjs';
import { uploadAudio, verifyAudio } from '../studio/audio-store.mjs';
import { uploadVideo, verifyVideos, verifyScriptVideos } from '../studio/video-store.mjs';
import { uploadBackground, readBackground } from '../studio/background-store.mjs';
import { openProject, projectFromTake, readJson, savedScripts, saveScript, writeJson } from '../studio/project-store.mjs';
import { json, requestJson } from './author-http.mjs';
import { serveMedia } from './author-media.mjs';
import { createExports, hasTimelineMedia } from './author-export.mjs';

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
const exportJobs = createExports(dir, persistProject);
const replayPreview = createReplayPreview(dir);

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

async function proposeRevision(req, res) {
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

const filmReads = ['/api/elements/inspect-film', '/api/elements/review-film', '/api/elements/verify-film', '/api/elements/draft-film'];
let activeReviews = 0;
async function elementRequest(req, res, url, body) {
  const review = filmReads.slice(1).includes(url.pathname);
  if (review && activeReviews >= 2) return json(res, 429, { error: 'Two film reviews are already running.' });
  if (review) activeReviews++;
  const controller = new AbortController();
  const close = () => controller.abort();
  res.once('close', close);
  try {
    const result = await liveElements.run(url.pathname.split('/').pop(), body, project, persistProject, controller.signal);
    if (!res.destroyed) return json(res, 200, result);
  } finally {
    if (review) activeReviews--;
    res.off('close', close);
  }
}

async function changeProject(req, res, url) {
  if (operation) return json(res, 409, { error: 'Another authoring operation is in progress.' });
  operation = { action: url.pathname.slice(5), progress: 0 };
  try {
    const body = await requestJson(req, ['/api/save', '/api/chat', '/api/presentations'].includes(url.pathname) ? 6 * 1024 * 1024 : undefined);
    if (url.pathname.startsWith('/api/elements/')) {
      return await elementRequest(req, res, url, body);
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
    if (url.pathname === '/api/export') {
      return await exportJobs.start(body, res, project, operation);
    }
    if (body.reuseCapture) return await reuseTake(body, res);
    const updated = await record(body.storyboard);
    await archiveCutProject(project);
    await persistProject(updated);
    json(res, 200, project);
  } finally { operation = null; }
}

async function middleware(req, res, next) {
  const url = new URL(req.url, 'http://localhost');
  if (blocksWalkthroughRoute(url.pathname)) {
    return json(res, 403, { error: 'This action is unavailable in the recording target.' });
  }
  if (!url.pathname.startsWith('/media/') && !url.pathname.startsWith('/api/')) return next();
  if (url.pathname.startsWith('/media/') && ['GET', 'HEAD'].includes(req.method)) return serveMedia(req, res, url, dir, project);
  if (url.pathname.startsWith('/api/exports/') && req.method === 'GET') {
    return exportJobs.status(url.pathname.slice('/api/exports/'.length), res);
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
  if (url.pathname.startsWith('/api/scenes/')) return sceneRequest(req, res, dir, url.pathname.slice('/api/scenes/'.length));
  if (url.pathname === '/api/audio/report' && req.method === 'POST') {
    if (req.headers.origin && new URL(req.headers.origin).host !== req.headers.host) return json(res,403,{error:'Origin mismatch.'});
    if (!req.headers['content-type']?.startsWith('application/json')) return json(res,415,{error:'Send a JSON request.'});
    const controller = new AbortController();
    res.once('close', () => { if (!res.writableEnded) controller.abort(); });
    return json(res,200,await inspectMix(dir,await requestJson(req),controller.signal));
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
  const cancelExport = url.pathname.match(/^\/api\/exports\/([a-f0-9-]{36})\/cancel$/);
  if (req.method !== 'POST' || (!cancelExport && ![...filmReads, '/api/elements/edit-film', '/api/elements/inspect-surfaces', '/api/elements/edit-surfaces', '/api/elements/apply', '/api/elements/inspect', '/api/elements/preview', '/api/presentations', '/api/audio', '/api/videos', '/api/backgrounds', '/api/script-agent', '/api/chat', '/api/scripts', '/api/record', '/api/save', '/api/export'].includes(url.pathname))) {
    return json(res, 404, { error: 'Unknown authoring operation.' });
  }
  if (req.headers.origin && new URL(req.headers.origin).host !== req.headers.host) return json(res, 403, { error: 'Origin mismatch.' });
  if (url.pathname === '/api/audio') return json(res, 200, await uploadAudio(req, dir));
  if (url.pathname === '/api/videos') return json(res, 200, await uploadVideo(req, dir));
  if (url.pathname === '/api/backgrounds') return json(res, 200, { id: await uploadBackground(req, dir) });
  if (!req.headers['content-type']?.startsWith('application/json')) return json(res, 415, { error: 'Send a JSON request.' });
  // Cancellation must bypass the write lock held until the export finishes.
  if (cancelExport) {
    await requestJson(req, 1024);
    return exportJobs.cancel(cancelExport[1], res);
  }
  if (filmReads.includes(url.pathname)) return elementRequest(req, res, url, await requestJson(req, 6 * 1024 * 1024));
  if (url.pathname === '/api/script-agent') return proposeRevision(req, res);
  return changeProject(req, res, url);
}

const server = await createServer({
  configFile: false, root: ui, cacheDir: path.join(dir, '.vite'),
  server: { host: '127.0.0.1', port, strictPort: true, hmr: false },
  plugins: [{ name: 'studio-author-api', configureServer(vite) {
    liveElements.attach(vite.httpServer, () => project);
    vite.middlewares.use((req, res, next) => void middleware(req, res, next).catch(error => {
      if (res.destroyed) return;
      if (error.code === 'stale_project') return json(res, 409, { code: error.code, error: error.message });
      if (res.headersSent) res.destroy(); else json(res, error.code === 'ENOENT' ? 404 : 400, { error: error.message });
    }));
  } }],
});
await server.listen();
console.log('Cobalt Studio: ' + server.resolvedUrls.local[0].replace(/\/$/, ''));
