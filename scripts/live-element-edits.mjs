// SPDX-License-Identifier: MIT
import { applyFilm, inspectFilm, previewFilm, reviewDraft } from './film-edits.mjs';
import { inspectProjections, editProjections } from './projection-edits.mjs';
import { verifyVideos } from '../studio/video-store.mjs';
import { WebSocket, WebSocketServer } from 'ws';
import { discoverElements } from '../studio/element-catalog.mjs';
import { applyElementEdits, elementRevision, previewElementFrames } from './element-edits.mjs';

export function createLiveElementEdits(dir) {
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 256 });
  // Keep a short reconnect window. Larger histories use the normal project reload.
  const history = [];
  let historyBytes = 0;

  function attach(http, getProject) {
    http.on('upgrade', (req, socket, head) => {
      if (!req.url.startsWith('/api/elements/events')) return;
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname !== '/api/elements/events') return;
      if (req.headers.origin !== 'http://' + req.headers.host) return socket.destroy();
      sockets.handleUpgrade(req, socket, head, client => {
        client.on('error', () => client.terminate());
        const current = getProject();
        let revision = url.searchParams.get('revision') || null;
        if (url.searchParams.get('take') !== (current.capture?.id ?? '') ||
            revision === (current.chatRevision ?? null)) return;
        const missed = [];
        for (const event of history) {
          if (event.captureId === (current.capture?.id ?? null) && event.prior === revision) {
            missed.push(event.data);
            revision = event.next;
          }
        }
        if (revision !== current.chatRevision) client.send(JSON.stringify({ reload: true }));
        else for (const payload of missed) client.send(payload);
      });
    });
    http.once('close', () => sockets.close());
  }

  function publish(change) {
    const data = JSON.stringify(change);
    const bytes = Buffer.byteLength(data);
    history.push({ captureId: change.captureId, prior: change.priorChatRevision, next: change.chatRevision, data, bytes });
    historyBytes += bytes;
    while (history.length > 32 || historyBytes > 4 * 1024 * 1024) historyBytes -= history.shift().bytes;
    for (const client of sockets.clients) {
      if (client.readyState === WebSocket.OPEN) client.send(data);
    }
  }

  async function run(action, body, current, persist, signal) {
    if (action === 'draft-film') return reviewDraft(dir, current, body, signal);
    if (action === 'inspect-film') return inspectFilm(current, body);
    if (action === 'review-film' || action === 'verify-film')
      return previewFilm(dir, current, body, action === 'verify-film', signal);
    if (action === 'inspect-surfaces') return inspectProjections(current, body.cut);
    if (action === 'inspect') return { ...discoverElements(current, body), revision: elementRevision(current) };
    if (action === 'preview') {
      const candidate = body.edits ? applyElementEdits(current, body.edits).project : current;
      return { frames: await previewElementFrames(dir, candidate, body.cut, body.clip, body.frames) };
    }
    if (!['apply', 'edit-surfaces', 'edit-film'].includes(action) || !/^[a-f0-9]{64}$/.test(body.expectedRevision)) {
      throw new Error('Inspect the clip and supply its project revision before applying edits.');
    }
    const { project, changedCuts } = action === 'edit-film' ? await applyFilm(dir, current, body, signal)
      : action === 'edit-surfaces'
      ? editProjections(current, body) : applyElementEdits(current, body.edits, body);
    if (changedCuts.length) {
      if (action === 'edit-surfaces') await verifyVideos(dir, project.cuts[body.cut]);
      project.chatRevision = crypto.randomUUID();
      await persist(project);
      const subset = cuts => Object.fromEntries(changedCuts.map(id => [id, cuts[id]]));
      const change = { priorChatRevision: current.chatRevision ?? null, captureId: project.capture?.id ?? null, chatRevision: project.chatRevision,
        before: subset(current.cuts), after: subset(project.cuts) };
      publish(change);
    }
    return { captureId: current.capture?.id ?? null, changedCuts, revision: elementRevision(project) };
  }
  return { attach, run };
}
