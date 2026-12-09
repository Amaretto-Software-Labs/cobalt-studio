// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import test from 'node:test';
import { WebSocket } from 'ws';
import { elementRevision } from './element-edits.mjs';
import { createLiveElementEdits } from './live-element-edits.mjs';
import { createCuts } from '../studio/composition.mjs';

test('a reconnect receives each missed element batch and skips edits the editor already loaded', async t => {
  const storyboard = { clips: [{ id: 'one', action: 'expectText', text: 'Ready' }] };
  const capture = { id: 'take', uiReplaySha256: 'digest', width: 640, height: 360, duration: 2,
    timeline: [{ id: 'one', caption: 'Ready', start: 0, end: 2, elements: [{ id: 'row', label: 'Row' }] }] };
  let project = { storyboard, capture, exports: {}, cuts: createCuts(capture, storyboard) };
  const edits = createLiveElementEdits('');
  const http = createServer();
  edits.attach(http, () => project);
  http.listen(0, '127.0.0.1');
  await once(http, 'listening');
  t.after(() => new Promise(resolve => http.close(resolve)));
  const origin = 'http://127.0.0.1:' + http.address().port;
  const apply = id => edits.run('apply', { expectedRevision: elementRevision(project),
    edits: [{ cut: 'main', clip: 'one', upsert: [{ id, target: 'row', preset: 'pulse', startFrame: 0, durationFrames: 8 }] }] },
  project, async next => { project = next; });
  async function connect(revision, expected) {
    const url = new URL('/api/elements/events', origin.replace('http:', 'ws:'));
    url.searchParams.set('take', capture.id);
    url.searchParams.set('revision', revision);
    const socket = new WebSocket(url, { origin });
    const received = [];
    // The server answers a ping after its catch-up messages, including an empty catch-up.
    socket.on('message', data => received.push(JSON.parse(data)));
    try {
      await once(socket, 'open');
      socket.ping();
      await once(socket, 'pong');
      assert.deepEqual(received.map(event => event.reload || event.chatRevision), expected);
    } finally { socket.close(); await once(socket, 'close'); }
  }
  await apply('one');
  const first = project.chatRevision;
  await apply('two');
  const second = project.chatRevision;
  await connect('', [first, second]);
  await connect(first, [second]);
  await connect(second, []);
  project = { ...project, chatRevision: 'subsequent-chat-turn' };
  await connect(project.chatRevision, []);
  await connect(first, [true]);
});
