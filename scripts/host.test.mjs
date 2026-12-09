// SPDX-License-Identifier: MIT
import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { hostCapability, hostFetch, hostMediaUrl } from '../studio/host.mjs';

afterEach(() => { delete globalThis.studioHost; });

test('local host keeps default capabilities and media paths', () => {
  assert.equal(hostCapability('localAgent'), true);
  assert.equal(hostMediaUrl('/media/audio/a'), '/media/audio/a');
});

test('embedded host receives project requests and resolves media', async () => {
  const request = { method: 'POST' };
  globalThis.studioHost = {
    capabilities: { localAgent: false },
    fetch: (path, init) => ({ path, init }),
    mediaUrl: path => `blob:${path}`,
  };
  assert.deepEqual(await hostFetch('/api/save', request), { path: '/api/save', init: request });
  assert.equal(hostCapability('localAgent'), false);
  assert.equal(hostMediaUrl('/media/audio/a'), 'blob:/media/audio/a');
});
