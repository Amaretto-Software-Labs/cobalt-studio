// SPDX-License-Identifier: MIT
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect } from '@playwright/test';
import { editor } from './fixtures/editor.mjs';

test('local Publish reports trimmed scene progress, cancels and preserves the previous download', async t => {
  const temp = await mkdtemp(join(tmpdir(), 'studio-slow-scene-'));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const renderer = join(temp, 'delay.mjs');
  const flag = join(temp, 'slow');
  const fixture = new URL('./fixtures/scene-provider.mjs', import.meta.url);
  await writeFile(renderer, `
    import { existsSync } from 'node:fs';
    if (existsSync(${JSON.stringify(flag)})) await new Promise(resolve => setTimeout(resolve,30000));
    await import(${JSON.stringify(fixture.href)});
  `);
  const { dir, page, origin, button, field, addScene, getCut, errors } = await editor(t, { renderer });
  await addScene();
  await field('Slip to frame').fill('6');
  const video = async () => (await getCut()).videoLanes?.[0]?.[0]?.video;
  await expect.poll(async () => (await video())?.inFrame).toBe(6);
  const clip = await video();
  const begin = async () => {
    const ack = page.waitForResponse(r => r.url().endsWith('/api/export'));
    await button('Export MP4').click();
    const response = await ack;
    assert.equal(response.status(), 202);
    return (await response.json()).id;
  };
  const path = id => origin + '/api/exports/' + id;
  const job = async id => (await fetch(path(id))).json();
  const stop = (id, headers = {}) => fetch(path(id) + '/cancel', {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: '{}',
  });
  await page.getByRole('tab', { name: 'Publish', exact: true }).click();
  const first = await begin();
  const download = page.getByRole('link', { name: 'Download MP4', exact: true });
  await expect(download).toBeVisible({ timeout: 30000 });
  const href = await download.getAttribute('href');
  assert.match(href, new RegExp(first));
  const folder = join(dir, 'exports', 'sequence');
  const prior = await readdir(folder);

  await writeFile(flag, 'slow');
  const second = await begin();
  const label = clip.name + ' · Frame 1 of 24';
  await expect(page.getByText(label, { exact: true })).toBeVisible({ timeout: 12000 });
  assert.equal((await stop(second, { Origin: 'https://other.invalid' })).status, 403);
  assert.equal((await stop(second, { 'Content-Type': 'text/plain' })).status, 415);
  assert.equal((await stop(first)).status, 200);
  assert.equal((await job(first)).state, 'complete');
  assert.equal((await job(second)).state, 'rendering');
  await button('Cancel export').click();
  await expect(page.getByText('Export cancelled.', { exact: true })).toBeVisible();
  await expect(download).toHaveAttribute('href', href);
  assert.equal((await job(second)).state, 'cancelled');
  assert.equal((await job(second)).localExport, undefined);
  assert.deepEqual(await readdir(folder), prior);
  assert.deepEqual(await video(), clip);
  await expect(button('Cancel export')).toHaveCount(0);

  await rm(flag);
  const third = await begin();
  await expect(download).toHaveAttribute('href', new RegExp(third), { timeout: 30000 });
  assert.equal((await job(third)).state, 'complete');
  assert.deepEqual(errors, []);
});
