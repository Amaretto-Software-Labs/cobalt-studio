// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict';
import { radiantLibrary } from '../studio/radiant-library.mjs';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { chromium, expect } from '@playwright/test';
import { beatCaption, playBeat, validate } from './storyboard.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const packagedStage = path.join(root, 'stage');
const width = 640;
const height = 360;
const duration = 2;
const timeline = [
  { id: 'open-picker', caption: 'Open the picker', start: 0, end: 1, target: { x: 70, y: 120, width: 140, height: 40 } },
  { id: 'review-result', caption: 'Review the result', start: 1, end: 2, target: { x: 370, y: 210, width: 200, height: 50 } },
];

test('storyboard captions are usable as cut subtitles', () => {
  const story = {
    version: 1, title: 'Review one result', viewport: { width: 640, height: 360 }, start: '/',
    ready: { role: 'heading', name: 'Ready' },
    clips: [{ action: 'expectText', text: 'a'.repeat(310) }],
  };
  validate(story);
  assert.equal(beatCaption(story.clips[0]).length, 300);
  for (const caption of [{ text: 'Wrong shape' }, 'a'.repeat(301)]) {
    assert.throws(() => validate({ ...story, clips: [{ ...story.clips[0], caption }] }), /Clip captions/);
  }
});

test('a zero-hold action is visible in the last encoded frame', async t => {
  const directory = await mkdtemp(path.join(tmpdir(), 'studio-author-test-still-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const take = path.join(directory, 'take');
  const storyboard = path.join(directory, 'storyboard.json');
  await Promise.all([
    writeFile(path.join(directory, 'index.html'), `<!doctype html>
      <style>body{background:rgb(200,20,20)} body[data-done]{background:rgb(20,200,20)}</style>
      <h1>Capture ready</h1><button onclick="document.body.dataset.done = ''">Change color</button>`),
    writeFile(storyboard, JSON.stringify({
      version: 1, title: 'Zero-hold click', viewport: { width: 200, height: 200 }, start: '/',
      ready: { role: 'heading', name: 'Capture ready' },
      clips: [{ action: 'click', role: 'button', name: 'Change color', hold: 0, caption: 'Start red\n\nEnd green' }],
    })),
  ]);
  execFileSync(process.execPath, ['scripts/record.mjs', storyboard, take], {
    cwd: root, env: { ...process.env, STUDIO_STAGE_DIR: directory }, timeout: 20000,
  });
  const pixels = execFileSync('ffmpeg', ['-v', 'error', '-i', path.join(take, 'demo.mp4'),
    '-vf', 'crop=2:2:10:180', '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-']);
  assert.ok(pixels[0] > 160 && pixels[1] < 40, 'The first frame shows the red background before the click.');
  assert.ok(pixels.at(-3) < 40 && pixels.at(-2) > 160, 'The final frame shows the green background after the click.');
  const captions = execFileSync('ffmpeg', ['-v', 'error', '-i', path.join(take, 'demo.mp4'), '-map', '0:s:0', '-f', 'srt', '-'], { encoding: 'utf8' });
  assert.match(captions.replaceAll('\r\n', '\n'), /Start red\n[^\n]*\nEnd green/);
});

const samplePresentations = { tutorial: { title: 'Tutorial' }, showcase: { title: 'Showcase', cameraStyle: 'angled', subtitles: false } };

async function prepareFixture(directory, fixture) {
  await mkdir(directory);
  const { duration, timeline, trimTop = 0 } = fixture;
  const manifest = { width, height, duration, title: 'Inspect the sample', timeline, trimTop };
  const storyboard = {
    version: 1,
    title: manifest.title,
    cuts: samplePresentations,
    viewport: { width, height },
    start: '/',
    ready: { role: 'button', name: 'Add' },
    clips: timeline.map(({ id, caption }) => ({ id, caption, action: 'expectText', text: caption })),
  };
  await Promise.all([
    writeFile(path.join(directory, 'manifest.json'), JSON.stringify(manifest)),
    writeFile(path.join(directory, 'storyboard.json'), JSON.stringify(storyboard)),
  ]);
  // Deliberately include sound to catch an export that accidentally keeps the source track.
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error',
    '-f', 'lavfi', '-i', `testsrc2=size=${width}x${height}:rate=24:duration=${duration}`,
    '-f', 'lavfi', '-i', `sine=frequency=440:duration=${duration}`, '-shortest',
    '-c:v', 'libx264', '-c:a', 'aac', '-pix_fmt', 'yuv420p', path.join(directory, 'demo.mp4')]);
}

async function startAuthor(projectDir, fixtureDir, registerCleanup, singlePresentation = false) {
  const args = ['scripts/author.mjs', '--project', projectDir, '--port', '0'];
  if (fixtureDir) args.push('--import-take', fixtureDir);
  const env = { ...process.env };
  if (!fixtureDir && !singlePresentation) {
    const template = JSON.parse(await readFile(path.join(root, 'examples/style-title.json')));
    template.cuts = samplePresentations;
    env.STUDIO_DEFAULT_SCRIPT = path.join(path.dirname(projectDir), 'test-presentations.json');
    await writeFile(env.STUDIO_DEFAULT_SCRIPT, JSON.stringify(template));
  }
  if (!env.STUDIO_STAGE_DIR && existsSync(path.join(packagedStage, 'index.html'))) {
    env.STUDIO_STAGE_DIR = packagedStage;
  }
  const child = spawn(process.execPath, args, { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
  const exited = new Promise(resolve => child.once('close', resolve));
  registerCleanup(async () => {
    child.kill();
    await exited;
  });

  return new Promise((resolve, reject) => {
    let output = '';
    const timeout = setTimeout(() => reject(new Error('Authoring server timed out.\n' + output)), 15000);
    child.on('error', error => {
      clearTimeout(timeout);
      reject(error);
    });
    child.on('close', code => {
      clearTimeout(timeout);
      reject(new Error('Authoring server exited with status ' + code + '.\n' + output));
    });
    child.stderr.on('data', chunk => { output += chunk; });
    child.stdout.on('data', chunk => {
      output += chunk;
      const match = output.match(/Cobalt Studio: (http:\/\/127\.0\.0\.1:\d+)/);
      if (match) {
        clearTimeout(timeout);
        resolve(match[1]);
      }
    });
  });
}

async function chooseShader(page, label, name) {
  await page.getByRole('button', { name: label, exact: true }).click();
  const gallery = page.getByRole('dialog', { name: label + ' gallery' });
  await gallery.getByRole('searchbox').fill(name);
  await gallery.getByRole('button', { name, exact: true }).click();
}

async function openStudio(t, fixture, { softwareRenderer = true, singlePresentation = false } = {}) {
  const directory = await mkdtemp(path.join(tmpdir(), 'studio-author-tests-'));
  const cleanups = [() => rm(directory, { recursive: true, force: true })];
  t.after(async () => {
    for (const cleanup of cleanups.reverse()) await cleanup();
  });
  const fixtureDir = fixture ? path.join(directory, 'fixture') : undefined;
  if (fixtureDir) await prepareFixture(fixtureDir, fixture);
  const origin = await startAuthor(path.join(directory, 'project'), fixtureDir, cleanup => cleanups.push(cleanup), singlePresentation);

  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: softwareRenderer ? ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] : [],
  });
  cleanups.push(() => browser.close());
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  page.setDefaultNavigationTimeout(30000);
  return { origin, directory, page, browser };
}

async function selectPresentation(page, name) {
  await page.getByRole('combobox', { name: 'Presentation', exact: true }).click();
  await page.getByRole('option', { name, exact: true }).click();
}

test('File offers Projects only for a host with a project picker', async t => {
  const { page, origin } = await openStudio(t);
  const file = page.getByRole('button', { name: 'File', exact: true });
  const projects = page.getByRole('menuitem', { name: 'Projects', exact: true });
  await page.goto(origin);
  await file.click();
  await expect(page.getByRole('menuitem', { name: 'Edit script…', exact: true })).toBeVisible();
  await expect(projects).toHaveCount(0);
  await expect(page.getByRole('menuitem', { name: /Script files/ })).toHaveCount(0);

  await page.addInitScript(() => {
    window.studioHost = {
      async openProjects({ beforeSwitch }) {
        document.documentElement.dataset.switchAllowed = String(await beforeSwitch());
      },
    };
  });
  await page.reload();
  await expect(page.getByRole('button', { name: 'Record demo' })).toBeEnabled();
  await file.click();
  await projects.click();
  await expect(page.locator('html')).toHaveAttribute('data-switch-allowed', 'true');

  await page.route('**/api/project', route => route.fulfill({
    status: 500, json: { error: 'Project could not be loaded.' },
  }));
  await page.reload();
  await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible();
  await file.click();
  await projects.click();
  await expect(page.locator('html')).toHaveAttribute('data-switch-allowed', 'true');
});

test('the hosted account slot and leave handler stay mounted across project load and save', async t => {
  const { page, origin } = await openStudio(t);
  await page.goto(origin);
  await expect(page.getByRole('button', { name: 'Record demo' })).toBeEnabled();
  await expect(page.locator('.header-account')).toHaveCount(0);

  await page.addInitScript(() => {
    window.accountMounts = [];
    window.leaveHandlers = [];
    window.studioHost = {
      embedded: true,
      setAccountMount(element) {
        window.accountMounts.push(element);
        if (!element) return;
        const button = document.createElement('button');
        button.textContent = 'Test account';
        element.append(button);
      },
      setBeforeLeave(handler) {
        window.leaveHandlers.push(handler);
      },
    };
  });
  const failProject = route => route.fulfill({ status: 500, json: { error: 'Project could not be loaded.' } });
  await page.route('**/api/project', failProject);
  await page.reload();
  await page.evaluate(async () => {
    const { mountStudio } = await import('/main.jsx');
    window.unmountStudio = mountStudio(document.querySelector('#root'));
  });
  const header = page.getByRole('banner');
  const account = header.getByRole('button', { name: 'Test account' });
  await expect(account).toBeVisible();
  await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible();
  await page.unroute('**/api/project', failProject);
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByRole('button', { name: 'Record demo' })).toBeEnabled();
  assert.deepEqual(await page.evaluate(() => [window.accountMounts.length, window.leaveHandlers.length]), [1, 1]);
  assert.equal(await page.evaluate(() => window.accountMounts[0].matches('.header-utilities > :last-child')), true);

  await chooseAction(page, 'File', 'Edit script…');
  const source = page.getByRole('textbox', { name: 'Storyboard JSON', exact: true });
  const edited = { ...JSON.parse(await source.inputValue()), title: 'Saved before leaving' };
  const save = page.waitForRequest(request => request.url().endsWith('/api/save'));
  await source.fill(JSON.stringify(edited));
  assert.equal(await page.evaluate(() => window.leaveHandlers[0]()), true);
  assert.equal(JSON.parse((await save).postDataJSON().script).title, edited.title);

  await page.evaluate(() => window.unmountStudio());
  await expect(account).toHaveCount(0);
  assert.deepEqual(await page.evaluate(() => [window.accountMounts.at(-1), window.leaveHandlers.at(-1)]), [null, null]);
});

test('hosted agent connections adapt to the server and keep controls usable in a narrow panel', async t => {
  const { page, origin } = await openStudio(t);
  await page.addInitScript(() => {
    const local = new URLSearchParams(location.search).has('loopback');
    window.studioHost = {
      capabilities: { localAgent: false },
      externalAgent: {
        mcpUrl: local ? 'http://localhost:5752/mcp' : 'https://studio.example.com/deployments/long-studio-name/mcp',
        projectUrl: 'https://studio.example.com/projects/1c40a9dd-623c-43e4-8e33-2f129bc36c47',
      },
    };
    Object.defineProperty(navigator, 'clipboard', { value: {
      async writeText(value) {
        if (window.failClipboard) throw new Error('Clipboard disabled');
        window.copiedText = value;
      },
    } });
  });
  await page.goto(origin);
  const panel = page.getByRole('tabpanel', { name: 'Chat' });
  await expect(panel.getByRole('heading', { name: 'Connect an agent' })).toBeVisible();
  await expect(panel.getByRole('link', { name: 'Open ChatGPT' })).toBeVisible();
  const handoff = panel.locator('.agent-handoff');

  await page.getByRole('separator', { name: 'Resize Chat', exact: true }).press('Home');
  assert.equal(await handoff.evaluate(element => element.scrollWidth <= element.clientWidth), true);
  await panel.getByRole('button', { name: 'Copy Server URL' }).click();
  assert.equal(await page.evaluate(() => window.copiedText), 'https://studio.example.com/deployments/long-studio-name/mcp');
  await expect(panel.getByRole('status').filter({ hasText: 'Server URL copied.' })).toBeVisible();
  const client = panel.getByRole('combobox', { name: 'Client' });
  await client.press('ArrowDown');
  await client.press('End');
  await client.press('Enter');
  await expect(panel.getByRole('link', { name: 'Open ChatGPT' })).toHaveCount(0);
  await expect(panel.getByText('Streamable HTTP', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Collapse Chat' }).click();
  await expect(handoff).not.toBeVisible();
  await page.getByRole('button', { name: 'Expand Chat' }).click();
  await expect(handoff).toBeVisible();

  await page.goto(origin + '?loopback');
  await expect(panel.getByRole('link', { name: 'Open ChatGPT' })).toHaveCount(0);
  await expect(panel.getByText('ChatGPT requires a public HTTPS endpoint.', { exact: false })).toBeVisible();
  await page.setViewportSize({ width: 360, height: 800 });
  assert.equal(await handoff.evaluate(element => element.scrollWidth <= element.clientWidth), true);
  await panel.getByRole('button', { name: 'Copy Project URL' }).click();
  assert.equal(await page.evaluate(() => window.copiedText), await panel.getByRole('textbox', { name: 'Project URL', exact: true }).inputValue());
  await page.evaluate(() => { window.failClipboard = true; });
  await panel.getByRole('button', { name: 'Copy prompt' }).click();
  await expect(panel.getByRole('status').filter({ hasText: 'Clipboard unavailable. Select and copy the prompt.' })).toBeVisible();
  await expect(panel.getByRole('textbox', { name: 'Prompt' })).toHaveValue(/studio.example.com\/projects/);
});

test('host capabilities switch the sidebar to Clips and open recording setup', async t => {
  const { page, origin } = await openStudio(t);
  await page.addInitScript(() => {
    const changes = new EventTarget();
    window.studioHost = {
      capabilities: { localAgent: false, recording: false, agentHandoff: true },
      externalAgent: { mcpUrl: 'https://studio.example.com/mcp', projectUrl: 'https://studio.example.com/project' },
      openRecordingSetup: () => { window.setupClicks = (window.setupClicks ?? 0) + 1; },
      subscribeCapabilities(listener) {
        changes.addEventListener('change', listener);
        return () => changes.removeEventListener('change', listener);
      },
    };
    window.connectAgent = () => {
      window.studioHost.capabilities.agentHandoff = false;
      changes.dispatchEvent(new Event('change'));
    };
  });
  await page.goto(origin);
  await expect(page.getByRole('tabpanel', { name: 'Chat' })).toBeVisible();
  await page.evaluate(() => window.connectAgent());
  await expect(page.getByRole('tab', { name: 'Chat' })).toHaveCount(0);
  await expect(page.getByRole('tabpanel', { name: 'Clips' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Collapse Clips' })).toBeVisible();
  await page.getByRole('button', { name: 'Film', exact: true }).click({ timeout: 15000 });
  await expect(page.getByText('Ready to record', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'View setup instructions' }).click();
  await page.getByRole('button', { name: 'Record demo' }).click();
  assert.equal(await page.evaluate(() => window.setupClicks), 2);
});

test('expanded theme picker remembers separate palettes and follows the system', async t => {
  const { page, origin } = await openStudio(t);
  const trigger = page.getByRole('banner').getByRole('button', { name: 'Choose a theme' });
  const gallery = page.getByRole('dialog', { name: 'Choose a theme' });
  const root = page.locator('html');
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto(origin);
  await expect(root).toHaveAttribute('data-theme-id', 'cobalt-dark');
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(root).toHaveAttribute('data-theme-id', 'cobalt-light');
  await trigger.click();
  await expect(gallery.locator('[data-theme-card]')).toHaveCount(22);
  const themeBounds = await trigger.boundingBox();
  assert.ok((await gallery.boundingBox()).y >= themeBounds.y + themeBounds.height);
  await gallery.getByRole('button', { name: 'Solarized Light', exact: true }).click();
  await expect(gallery.getByRole('radio', { name: 'System', exact: true })).toBeChecked();
  await expect(page.locator('.header')).toHaveCSS('background-color', 'rgb(253, 246, 227)');
  await gallery.getByRole('button', { name: 'Catppuccin Mocha' }).click();
  await expect(root).toHaveAttribute('data-theme-id', 'catppuccin-mocha');
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await page.reload();
  await expect(page.locator('.header')).toHaveCSS('background-color', 'rgb(30, 30, 46)');
  const second = await page.context().newPage();
  await second.goto(origin);
  await page.getByRole('button', { name: 'Switch to light mode' }).click();
  await expect(second.locator('html')).toHaveAttribute('data-theme-id', 'solarized-light');
  await trigger.click();
  await gallery.getByRole('radio', { name: 'System', exact: true }).press('Space');
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(root).toHaveAttribute('data-theme-id', 'catppuccin-mocha');
});

test('Stage redraws and Film letterboxing follows the active palette while paused', async t => {
  const { page, origin } = await openStudio(t, { duration, timeline });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto(origin);
  const stage = page.locator('#stage-pane canvas');
  const film = page.locator('#film-pane');
  const stagePixel = () => stage.evaluate(canvas => Array.from(canvas.getContext('2d').getImageData(1, 1, 1, 1).data));
  await expect(film.locator('canvas')).toBeVisible();
  await expect.poll(async () => (await stagePixel())[3]).toBe(255);
  const dark = await stagePixel();
  await page.getByRole('button', { name: 'Choose a theme' }).click();
  const picker = page.getByRole('dialog', { name: 'Choose a theme' });
  await picker.getByRole('button', { name: 'GitHub Light Default', exact: true }).click();
  await expect(film).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await expect.poll(async () => Math.min(...(await stagePixel()).slice(0, 3))).toBeGreaterThan(235);
  await picker.getByRole('button', { name: 'Solarized Light', exact: true }).click();
  await expect(film).toHaveCSS('background-color', 'rgb(253, 246, 227)');
  await expect.poll(async () => (await stagePixel())[2]).toBeLessThan(235);
  await picker.getByRole('button', { name: 'Cobalt Dark', exact: true }).click();
  await expect.poll(stagePixel).toEqual(dark);
  await expect(film).toHaveCSS('background-color', 'rgb(9, 9, 11)');
});

test('theme previews include imported Cobalt palettes and survive reload', async t => {
  const { page, origin } = await openStudio(t);
  await page.goto(origin);
  const trigger = page.getByRole('button', { name: 'Choose a theme' });
  await expect(trigger).toHaveText('');
  await expect(trigger.locator('svg')).toHaveCount(1);
  await trigger.click();
  const gallery = page.getByRole('dialog', { name: 'Choose a theme' });
  const nord = gallery.getByRole('button', { name: 'Nord', exact: true });
  await expect(nord.locator('.theme-mock')).toHaveCSS('background-color', 'rgb(46, 52, 64)');
  const ui = { canvas: '#101820', panel: '#18242E', input: '#1A2A35', border: '#4A6170', text: '#FFFFFF',
    textMuted: '#D0DAE0', textBright: '#FFFFFF', accent: '#50C8FF', warning: '#FFD166', accentContrast: '#101820',
    accentDim: '#2585B1', hover: '#274656' };
  const upload = gallery.locator('input[type=file]');
  const pack = { id: 'my-pack', name: 'My pack', version: 1, themes: [
    { key: 'indigo', name: 'Indigo', scheme: 'dark', ui },
  ] };
  async function importPack(value) {
    await upload.setInputFiles({ name: 'theme.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(value)) });
  }
  await importPack(pack);
  await expect(page.locator('html')).toHaveAttribute('data-theme-id', 'custom:my-pack:indigo');
  const custom = gallery.getByRole('button', { name: 'Indigo Custom' });
  await expect(custom.locator('.m-code .s')).toHaveCSS('background-color', 'rgb(255, 209, 102)');
  await importPack({ ...pack, themes: [pack.themes[0], pack.themes[0]] });
  await expect(gallery.getByRole('alert')).toBeVisible();
  await expect(gallery.locator('[data-theme-card]')).toHaveCount(23);
  await page.reload();
  await expect(page.locator('.header')).toHaveCSS('background-color', 'rgb(16, 24, 32)');
  await trigger.click();
  await expect(custom).toBeFocused();
  await gallery.getByRole('button', { name: 'Cobalt Dark', exact: true }).click();
  await expect(page.locator('.header')).toHaveCSS('background-color', 'rgb(9, 9, 11)');
});

async function chooseOption(scope, menu, name) {
  await scope.getByRole('combobox', { name: menu, exact: true }).click();
  await scope.getByRole('listbox', { name: menu, exact: true })
    .getByRole('option', { name, exact: typeof name === 'string' }).click();
}

async function menuItem(page, menu, name) {
  await page.getByRole('button', { name: menu, exact: true }).click();
  return page.getByRole('menu', { name: menu, exact: true }).getByRole('menuitem', { name, exact: true });
}

async function chooseAction(page, menu, name) {
  await (await menuItem(page, menu, name)).click();
}

async function expectSaveState(page, enabled) {
  const item = await menuItem(page, 'File', 'Save now');
  if (enabled) await expect(item).toBeEnabled();
  else await expect(item).toBeDisabled();
  await page.keyboard.press('Escape');
}

// Click Save if anything is still unsaved; autosave may already have stored it.
async function trySave(page) {
  const item = await menuItem(page, 'File', 'Save now');
  if (await item.isEnabled()) await item.click({ timeout: 2000 }).catch(() => page.keyboard.press('Escape'));
  else await page.keyboard.press('Escape');
}

// Save, then wait until autosave or the click has stored everything.
async function saveProject(page) {
  await trySave(page);
  await expect(page.locator('.studio-status-bar .studio-operation[data-saved]')).toBeVisible({ timeout: 15000 });
}

async function openPublish(page) {
  await page.getByRole('tab', { name: 'Publish', exact: true }).click();
}

async function submitAndWait(scope, action, button, page = scope) {
  if (action === 'export') await openPublish(page);
  const submitted = page.waitForResponse(response => new URL(response.url()).pathname === '/api/' + action &&
    response.request().method() === 'POST', { timeout: 95000 });
  await scope.getByRole('button', { name: button, exact: true }).click();
  const response = await submitted;
  assert.ok(response.ok(), await response.text());
}

async function downloadAndInspect(origin, output, directory, name) {
  assert.match(output ?? '', new RegExp('/' + name + '-[\\w-]+\\.mp4$'));
  const response = await fetch(new URL(output, origin));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Content-Type'), 'video/mp4');
  const video = path.join(directory, name + '.mp4');
  await writeFile(video, Buffer.from(await response.arrayBuffer()));
  const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', video], { encoding: 'utf8' }));
  assert.deepEqual(probe.streams.map(stream => stream.codec_type), ['video']);
  const [stream] = probe.streams;
  assert.equal(stream.codec_name, 'h264');
  assert.equal(stream.width, 1280);
  assert.equal(stream.height, 720);
  assert.equal(stream.avg_frame_rate, '24/1');
  assert.ok(Math.abs(Number(probe.format.duration) - duration) < 0.1);
  execFileSync('ffmpeg', ['-v', 'error', '-i', video, '-f', 'null', '-']);
  const frame = execFileSync('ffmpeg', ['-v', 'error', '-ss', '0.5', '-i', video, '-frames:v', '1',
    '-vf', 'crop=580:45:350:650', '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-']);
  let brightPixels = 0;
  for (let i = 0; i < frame.length; i += 3) {
    if (frame[i] > 200 && frame[i + 1] > 200 && frame[i + 2] > 200) brightPixels++;
  }
  return brightPixels;
}

test('embedded Publish downloads the film through the editor and rejects HTML', async t => {
  const { origin, directory, page } = await openStudio(t, { duration, timeline });
  const project = await fetch(origin + '/api/project').then(response => response.json());
  const film = await readFile(path.join(directory, 'fixture', 'demo.mp4'));
  const asset = '/private-media/project/asset';
  project.exports.tutorial = asset;
  await page.route('**/api/project', route => route.fulfill({ json: project }));
  let requests = 0;
  await page.route('**' + asset, route => {
    requests++;
    if (requests === 1 || route.request().resourceType() !== 'fetch')
      return route.fulfill({ contentType: 'text/html', body: '<html>Studio</html>' });
    return route.fulfill({ contentType: 'video/mp4', body: film });
  });
  const downloads = [];
  page.on('download', file => downloads.push(file));
  await page.addInitScript(() => { window.studioHost = { embedded: true }; });
  await page.goto(origin);
  await page.evaluate(async () => {
    const { mountStudio } = await import('/main.jsx');
    mountStudio(document.querySelector('#root'));
  });
  await openPublish(page);
  const button = page.getByText('Download MP4', { exact: true });
  await expect(button).toBeVisible();
  assert.equal(requests, 0);
  await button.click();
  const error = page.locator('.publish-actions [role=alert]');
  await expect(error).toBeVisible();
  assert.equal(downloads.length, 0);
  const [file] = await Promise.all([page.waitForEvent('download'), button.click()]);
  assert.equal(file.suggestedFilename(), 'film.mp4');
  assert.deepEqual(await readFile(await file.path()), film);
  await expect(error).toHaveCount(0);
  assert.equal(downloads.length, 1);
});

test('edit and reload per-beat cuts, then export two silent videos from the same capture', { timeout: 160000 }, async t => {
  const { origin, directory, page } = await openStudio(t, { duration, timeline });
  await assert.rejects(startAuthor(path.join(directory, 'project'), undefined, cleanup => t.after(cleanup)), /Another studio is using this project/);
  const getProject = () => fetch(origin + '/api/project').then(response => response.json());
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(origin);

  await selectPresentation(page, 'Tutorial');
  await page.getByRole('tab', { name: 'Clips', exact: true }).click();
  await page.getByRole('region', {name:'Script clips', exact:true}).getByRole('button', { name: /Review the result/ }).click();
  const caption = page.getByLabel('Subtitle text');
  await caption.fill('Read the result.');
  await page.getByRole('button', { name: 'Center on target' }).click();
  const zoom = page.getByRole('slider', { name: 'Zoom', exact: true });
  const timing = page.getByRole('slider', { name: 'Transition duration' });
  await timing.fill('0.8');
  await zoom.press('End');
  const changedZoom = Number(await zoom.inputValue());
  assert.equal(changedZoom, 16);
  await saveProject(page);
  const saved = await getProject();
  const shot = saved.cuts.tutorial.shots.find(shot => shot.beatId === 'review-result');
  assert.equal(shot.caption, 'Read the result.');
  assert.equal(shot.zoom, changedZoom);
  assert.equal(shot.transitionSeconds, 0.8);
  assert.equal(shot.focusX, (timeline[1].target.x + timeline[1].target.width / 2) / width);
  assert.equal(shot.focusY, (timeline[1].target.y + timeline[1].target.height / 2) / height);
  assert.equal(saved.cuts.tutorial.shots.find(shot => shot.beatId === 'open-picker').caption, 'Open the picker');
  assert.equal(saved.cuts.tutorial.subtitles, true);
  const previewRange = await fetch(origin + saved.capture.videoUrl, { headers: { Range: 'bytes=0-63' } });
  assert.equal(previewRange.status, 206);
  assert.equal((await previewRange.arrayBuffer()).byteLength, 64);

  const invalid = structuredClone(saved.cuts.tutorial);
  invalid.shots[0].beatId = 'unknown-beat';
  const refused = await fetch(origin + '/api/save', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ edits: [{ cut: invalid, baseCut: saved.cuts.tutorial }], captureId: saved.capture.id }) });
  assert.ok([400, 422].includes(refused.status));
  assert.deepEqual((await getProject()).cuts.tutorial, saved.cuts.tutorial);

  const stale = await fetch(origin + '/api/save', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ edits: [{ cut: { ...saved.cuts.tutorial, title: 'Conflicting edit' }, baseCut: { ...saved.cuts.tutorial, title: 'Old draft' } }], captureId: saved.capture.id }) });
  assert.equal(stale.status, 409);
  assert.equal((await stale.json()).code, 'stale_project');
  const staleRecord = await fetch(origin + '/api/record', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ storyboard: saved.storyboard, captureId: null }) });
  assert.equal(staleRecord.status, 409);
  assert.deepEqual((await getProject()).cuts, saved.cuts);

  await page.reload();
  await page.getByRole('tab', { name: 'Clips', exact: true }).click();
  await page.getByRole('region', {name:'Script clips', exact:true}).getByRole('button', { name: /Review the result/ }).click();
  await expect(caption).toHaveValue('Read the result.');
  await expect(zoom).toHaveValue(String(changedZoom));
  await expect(timing).toHaveValue('0.8');
  const playhead = page.getByRole('slider', { name: 'Playhead' });
  await expect.poll(async () => Number(await playhead.inputValue())).toBeGreaterThanOrEqual(1);

  // Drop both the acknowledgement and a status response after the server accepts the render.
  await page.route('**/api/export', async route => {
    const response = await route.fetch();
    assert.equal(response.status(), 202);
    await route.abort('failed');
  }, { times: 1 });
  await page.route('**/api/exports/*', route => route.abort('failed'), { times: 1 });
  await openPublish(page);
  await page.getByRole('button', { name: 'Export MP4' }).click();
  await expect(page.getByRole('link', { name: 'Download MP4', exact: true })).toHaveAttribute('href', /\/tutorial-[\w-]+\.mp4$/, { timeout: 45000 });
  const tutorialProject = await getProject();
  const tutorial = await downloadAndInspect(origin, tutorialProject.exports.tutorial, directory, 'tutorial');

  await selectPresentation(page, 'Showcase');
  await page.getByRole('tab', { name: 'Inspector', exact: true }).click();
  await page.getByRole('region', {name:'Script clips', exact:true}).getByRole('button', { name: /Open the picker/ }).click();
  const tilt = page.getByRole('slider', { name: 'Tilt Y', exact: true });
  await tilt.press('ArrowRight');
  const changedTilt = Number(await tilt.inputValue());
  await submitAndWait(page, 'export', 'Export MP4');
  await expect(page.getByRole('link', { name: 'Download MP4', exact: true })).toHaveAttribute('href', /\/showcase-[\w-]+\.mp4$/, { timeout: 45000 });
  const showcaseProject = await getProject();
  const showcase = await downloadAndInspect(origin, showcaseProject.exports.showcase, directory, 'showcase');
  assert.equal(showcaseProject.capture.id, saved.capture.id);
  assert.equal(showcaseProject.cuts.showcase.subtitles, false);
  assert.equal(showcaseProject.cuts.showcase.shots.find(shot => shot.beatId === 'open-picker').tiltY, changedTilt);
  assert.notEqual(changedTilt, 0);
  assert.ok(tutorial > 100, 'The tutorial shows light subtitle text in the lower caption area');
  assert.equal(showcase, 0, 'The showcase leaves the lower caption area empty');
  // Tampering with a take after opening it must never silently use different footage for the next export.
  const source = path.join(directory, 'project', 'takes', saved.capture.id, 'demo.mp4');
  await writeFile(source, 'changed recording');
  const changedSource = await fetch(origin + '/api/export', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ cut: saved.cuts.tutorial, captureId: saved.capture.id, baseCut: saved.cuts.tutorial }) });
  assert.match((await changedSource.json()).error, /recording has changed/);
  assert.deepEqual((await getProject()).exports, showcaseProject.exports);
  assert.deepEqual(errors, []);
});

test('a fresh project validates and records an edited storyboard', { timeout: 115000 }, async t => {
  const { origin, page, directory } = await openStudio(t);
  await page.goto(origin);
  await expect(page.getByRole('button', { name: 'Record demo' })).toBeEnabled();
  await openPublish(page);
  await expect(page.getByRole('button', { name: 'Export MP4' })).toBeDisabled();
  await chooseAction(page, 'File', 'Edit script…');
  const dialog = page.getByRole('dialog', { name: 'Edit script' });
  const script = dialog.getByRole('textbox', { name: 'Storyboard JSON', exact: true });
  const template = JSON.parse(await script.inputValue());
  assert.equal(template.version, 1);
  assert.ok(template.clips.length > 0);

  await script.fill('{');
  await page.getByRole('button', { name: 'Apply to timeline' }).click();
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('alert')).toBeVisible();
  await page.getByRole('button', { name: 'Restore script' }).click();
  await expect(script).toHaveValue(JSON.stringify(template, null, 2));

  await expect(dialog.getByRole('combobox')).toHaveCount(0);
  // This reaches server validation without running a browser recording.
  const invalid = JSON.stringify({ ...template, start: 'invalid' });
  await script.fill(invalid);
  await dialog.getByRole('button', { name: 'Apply to timeline' }).click();
  await expect(dialog.getByRole('alert')).toContainText('local route');
  await expect(script).toHaveValue(invalid);
  await expect(dialog.getByRole('button', { name: 'Apply to timeline' })).toBeEnabled();

  const settings = { ...template, title: 'Timeline smoke take', viewport: { width: 980, height: 720 },
    start: '/', ready: { role: 'button', name: 'Add' },
    clips: [{ id: 'settings', caption: 'Open settings', role: 'button', name: 'Add', action: 'expect', hold: 750 }] };
  await script.fill(JSON.stringify(settings));
  await expect(script).toHaveValue(JSON.stringify(settings));
  const savedTake = page.waitForResponse(response => new URL(response.url()).pathname === '/api/record' &&
    response.request().method() === 'POST', { timeout: 95000 });
  // Hold the request so the short recording cannot finish before the busy state is checked.
  let release;
  const held = new Promise(resolve => { release = resolve; });
  await page.route('**/api/record', async route => { await held; await route.continue(); }, { times: 1 });
  await dialog.getByRole('button', { name: 'Apply to timeline' }).click();
  await expect(script).toBeDisabled();
  await expect(dialog.getByRole('button', { name: 'Applying…' })).toBeDisabled();
  await expect(page.locator('.studio-status-bar .studio-operation')).toContainText('Recording the demo…');
  release();
  const response = await savedTake;
  assert.ok(response.ok(), await response.text());
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('status')).toHaveText(/Recording complete/);
  const project = await fetch(origin + '/api/project').then(response => response.json());
  assert.equal(project.storyboard.title, settings.title);
  assert.equal(project.capture.timeline.length, 1);
  const [beat] = project.capture.timeline;
  assert.equal(beat.id, settings.clips[0].id);
  assert.ok(beat.target.width > 0);
  assert.ok(beat.start <= beat.actionAt && beat.actionAt < beat.end);
  assert.ok(Math.abs(beat.end - project.capture.duration) <= 0.1);
  assert.equal(project.cuts.tutorial.shots[0].beatId, settings.clips[0].id);
  assert.equal(project.cuts.showcase.shots[0].beatId, settings.clips[0].id);

  await page.getByRole('button', { name: 'Edit subtitle: Open settings', exact: true }).click();
  await page.getByLabel('Subtitle text').fill('Keep this edited caption in the previous take.');
  await saveProject(page);
  const previous = await fetch(origin + '/api/project').then(result => result.json());
  const recordButton = page.getByRole('button', { name: 'Record demo' });
  await recordButton.click();
  const confirmation = page.getByRole('alertdialog', { name: 'Record a new take?' });
  await expect(confirmation.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await confirmation.getByRole('button', { name: 'Cancel' }).press('Escape');
  await expect(confirmation).toBeHidden();
  await expect(recordButton).toBeFocused();
  await recordButton.click();
  await submitAndWait(confirmation, 'record', 'Record new take', page);
  const active = await fetch(origin + '/api/project').then(result => result.json());
  assert.notEqual(active.capture.id, previous.capture.id);
  const snapshot = path.join(directory, 'project', 'takes', previous.capture.id, 'project.json');
  assert.deepEqual(JSON.parse(await readFile(snapshot, 'utf8')), previous);
});

test('protect in-progress edits and reject stale edits to the same cut', { timeout: 60000 }, async t => {
  const { origin, page, browser } = await openStudio(t, {
    duration: 4,
    trimTop: 140,
    timeline: [
      { id: 'first', caption: 'First beat', start: 0, end: 1.5 },
      { id: 'second', caption: 'Second beat', start: 2, end: 4 },
    ],
  });
  const other = await browser.newPage();
  await Promise.all([page.goto(origin), other.goto(origin)]);
  const caption = page.getByLabel('Subtitle text');

  // An existing take needs confirmation even before a local edit.
  await page.getByRole('button', { name: 'Record demo' }).click();
  const confirmation = page.getByRole('alertdialog', { name: 'Record a new take?' });
  await expect(confirmation).toContainText('This replaces the active capture and resets the presentations.');
  await confirmation.getByRole('button', { name: 'Cancel' }).click();
  await openPublish(page);
  await expect(page.getByRole('button', { name: 'Export MP4' })).toBeEnabled();
  await page.getByRole('tab', { name: 'Inspector', exact: true }).click();

  // A pause during caption editing keeps the underlying cut from moving to another beat.
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  await caption.focus();
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
  await caption.fill('My local draft');
  await page.waitForFunction(() => {
    const video = document.querySelector('video');
    return video.paused && !video.seeking;
  });
  const pausedAt = await page.locator('video').evaluate(video => video.currentTime);
  await sleep(300);
  assert.equal(await page.locator('video').evaluate(video => video.currentTime), pausedAt);
  await page.getByRole('button', { name: 'Stage', exact: true }).click();
  const stage = page.getByRole('img', { name: /3D stage overview/ });
  await expect.poll(() => stage.evaluate(canvas => canvas.getContext('2d').getImageData(10, 10, 1, 1).data[3])).toBe(255);
  const wideStage = await stage.evaluate(canvas => canvas.toDataURL());
  await page.getByRole('slider', { name: 'Zoom', exact: true }).fill('2');
  await expect.poll(() => stage.evaluate(canvas => canvas.toDataURL())).not.toBe(wideStage);
  await expect(page.getByRole('slider', { name: 'Playhead' })).toBeVisible();
  await page.getByRole('slider', { name: 'Playhead' }).fill('1.75');
  await expect(caption).toHaveValue('My local draft');

  // Start with the same saved cut in both editors, then commit a competing revision.
  await expect.poll(async () => (await (await page.request.get(origin + '/api/project')).json()).cuts.tutorial.shots[0].caption).toBe('My local draft');
  await expectSaveState(page, false);
  await other.reload();
  await other.getByLabel('Subtitle text').fill('Edited in another tab');
  await saveProject(other);
  await caption.fill('My conflicting edit');
  await trySave(page);
  const reload = page.getByRole('button', { name: 'Reload project' });
  await expect(reload).toBeVisible();
  await expect(caption).toHaveValue('My conflicting edit');
  await reload.click();
  await page.getByRole('alertdialog', { name: 'Reload the project?' }).getByRole('button', { name: 'Reload project' }).click();
  await expect(caption).toHaveValue('Edited in another tab');

  // Server-side script validation leaves the edited JSON visible.
  await chooseAction(page, 'File', 'Edit script…');
  const scriptDialog = page.getByRole('dialog', { name: 'Edit script' });
  const invalid = JSON.stringify({ ...JSON.parse(await scriptDialog.getByLabel('Storyboard JSON', { exact: true }).inputValue()), version: 99 });
  await scriptDialog.getByLabel('Storyboard JSON', { exact: true }).fill(invalid);
  await scriptDialog.getByRole('button', { name: 'Apply to timeline' }).click();
  await page.getByRole('alertdialog', { name: 'Record a new take?' }).getByRole('button', { name: 'Record new take' }).click();
  await expect(scriptDialog.getByRole('alert')).toBeVisible();
  await expect(scriptDialog.getByLabel('Storyboard JSON', { exact: true })).toHaveValue(invalid);
});

async function dragCameraHandle(page, field, pixels = 12) {
  const grip = page.locator('[data-handle="' + field + '"]');
  const vector = await grip.evaluate(element => {
    const shape = element.querySelector('line,polyline');
    const length = shape.getTotalLength(), matrix = element.getScreenCTM();
    for (let fraction = .95; fraction > .05; fraction -= .025) {
      const along = length * fraction;
      const tip = shape.getPointAtLength(along).matrixTransform(matrix);
      if (document.elementFromPoint(tip.x, tip.y)?.closest('[data-handle]') !== element) continue;
      const prior = shape.getPointAtLength(along - 1).matrixTransform(matrix);
      const distance = Math.hypot(tip.x - prior.x, tip.y - prior.y);
      return { x: tip.x, y: tip.y, dx: (tip.x - prior.x) / distance, dy: (tip.y - prior.y) / distance };
    }
    throw new Error('Cannot grab ' + element.dataset.handle);
  });
  await page.mouse.move(vector.x, vector.y);
  await page.mouse.down();
  await page.mouse.move(vector.x + vector.dx * pixels, vector.y + vector.dy * pixels, {steps: 3});
  await page.mouse.up();
}

test('dragging the XY square tracks the pointer across the recording at fixed zoom and tilt', async t => {
  const { origin, page } = await openStudio(t, { duration, timeline });
  await page.goto(origin);
  const surface = page.getByRole('group', { name: 'Stage viewport' });
  const slider = name => page.getByRole('slider', { name, exact: true }).inputValue();
  const fixed = () => Promise.all(['Zoom', 'Tilt X', 'Tilt Y', 'Focus X', 'Focus Y'].map(slider));
  const pan = () => Promise.all(['Pan X', 'Pan Y'].map(slider));
  const original = await fixed();
  for (const [field, axis] of [['panX', 'X'], ['panY', 'Y'], ['zoom', 'Z']]) {
    const label = page.locator(`[data-handle="${field}"] text`);
    await expect(label).toHaveText(axis);
    await expect(label).toHaveAttribute('fill', `var(--axis-${axis.toLowerCase()})`);
  }
  for (const orbit of [false, true]) {
    if (orbit) await surface.press('ArrowDown');
    const before = await pan();
    const grip = page.locator('[data-handle="panXY"]');
    let center;
    await expect.poll(async () => {
      center = await grip.evaluate(polygon => {
        const matrix = polygon.getScreenCTM();
        const corners = Array.from(polygon.points, point => point.matrixTransform(matrix));
        const x = corners.reduce((sum, point) => sum + point.x / 4, 0);
        const y = corners.reduce((sum, point) => sum + point.y / 4, 0);
        return document.elementFromPoint(x, y) === polygon ? { x, y } : null;
      });
      return center !== null;
    }).toBe(true);
    await page.mouse.move(center.x, center.y);
    await page.mouse.down();
    await page.mouse.move(center.x + 14, center.y - 5, { steps: 4 });
    await page.mouse.up();
    await expect.poll(async () => {
      const after = await pan();
      return after[0] !== before[0] && after[1] !== before[1];
    }).toBe(true);
    assert.deepEqual(await fixed(), original);
    await expect.poll(() => grip.evaluate((polygon, point) =>
      document.elementFromPoint(point.x + 14, point.y - 5) === polygon, center)).toBe(true);
  }
});

test('the blue Z arrow raises and lowers the camera without panning after orbiting', async t => {
  const { origin, page } = await openStudio(t, { duration, timeline });
  await page.goto(origin);
  await page.getByRole('button', { name: 'Stage', exact: true }).click();
  const surface = page.getByRole('group', { name: 'Stage viewport' });
  const slider = name => page.getByRole('slider', { name, exact: true }).inputValue();
  const pan = async () => [await slider('Pan X'), await slider('Pan Y')];
  const initialPan = await pan();
  const z = page.locator('[data-handle="zoom"]');
  await expect(z.locator('line').last()).toHaveAttribute('stroke', 'var(--axis-z)');
  const heightOnScreen = async () => Number(await page.locator('[data-handle="aim"]').getAttribute('cy'));
  // Orbiting and loading move the handles over several frames; measure once they stop.
  const settled = () => expect.poll(async () => {
    const first = await heightOnScreen();
    await sleep(150);
    return first === await heightOnScreen();
  }).toBe(true);
  for (const orbit of [false, true]) {
    if (orbit) await surface.press('ArrowRight');
    await settled();
    const before = await heightOnScreen();
    const zoom = Number(await slider('Zoom'));
    await dragCameraHandle(page, 'zoom', 12);
    await expect.poll(heightOnScreen).toBeLessThan(before);
    await expect.poll(async () => Number(await slider('Zoom'))).toBeLessThan(zoom);
    await settled();
    const raised = await heightOnScreen();
    await dragCameraHandle(page, 'zoom', -12);
    await expect.poll(heightOnScreen).toBeGreaterThan(raised);
    assert.deepEqual(await pan(), initialPan);
  }
});

test('stage view controls and the status bar track the active edit without changing the shot', async t => {
  const { origin, page } = await openStudio(t, { duration, timeline });
  await page.goto(origin);

  const status = page.getByRole('contentinfo', { name: 'Studio status' });
  await expect(status.getByText('Inspect the sample', { exact: true })).toBeVisible();
  const header = page.getByRole('banner');
  const thumbnail = page.locator('.clip .clip-thumbnail').first();
  await expect.poll(() => thumbnail.evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
  await page.getByRole('tab', { name: 'Clips', exact: true }).click();
  await expect(page.locator('.beat-poster img').first()).toHaveAttribute('src', await thumbnail.getAttribute('src'));
  const files = header.getByRole('group', { name: 'Project actions' });
  assert.deepEqual(await files.getByRole('button').evaluateAll(buttons => buttons.map(button => button.getAttribute('aria-label'))), ['File', 'Undo edit', 'Redo edit', 'Record demo']);
  const brand = await header.getByText('Cobalt Studio', { exact: true }).boundingBox();
  const divider = await header.locator('.header-divider').first().boundingBox();
  const gaps = [divider.x - (brand.x + brand.width), (await files.boundingBox()).x - (divider.x + divider.width)];
  assert.ok(gaps.every(gap => gap >= 0 && gap <= 16));
  await expect(status.getByText('Split view')).toHaveCount(0);
  await expect(status.getByRole('status')).toHaveAttribute('data-saved', 'true');
  await expect(status.getByRole('status')).toHaveCSS('border-inline-start-width', '1px');
  await expect(status).toHaveCSS('font-size', '10px');
  await expect(status.getByText('Clip 1 / ' + timeline.length)).toBeVisible();
  await expect(status.getByRole('link', { name: 'Cobalt Code Inc.' })).toHaveAttribute('href', 'https://cobaltcode.ai/');
  await expect(page.getByRole('banner').getByRole('button', { name: 'Choose a theme' })).toBeVisible();
  await page.getByRole('button', { name: 'Next clip' }).click();
  await expect(status.getByText('Clip 2 / ' + timeline.length)).toBeVisible();

  await page.getByRole('button', { name: 'Stage', exact: true }).click();
  await expect(status.getByText('Stage view')).toHaveCount(0);
  const surface = page.getByRole('group', { name: 'Stage viewport' });
  const controls = page.getByRole('group', { name: 'Stage view controls' });
  const angle = controls.getByRole('combobox', { name: 'Stage angle' });
  const camera = page.locator('[data-handle="aim"]');
  const startingX = await camera.getAttribute('cx');
  await controls.getByRole('button', { name: 'Pan stage' }).press('Space');
  await expect(controls.getByRole('button', { name: 'Pan stage' })).toHaveAttribute('aria-pressed', 'true');
  await surface.press('ArrowRight');
  await expect.poll(async () => Number(await camera.getAttribute('cx'))).not.toBe(Number(startingX));
  await expect(angle).toHaveText('Custom view');
  await angle.press('ArrowDown');
  await expect(controls.getByRole('listbox', { name: 'Stage angle' })).toBeVisible();
  await angle.press('End');
  await angle.press('Enter');
  await expect(angle).toHaveText('Overhead');
  await controls.getByRole('button', { name: 'Zoom in stage' }).click();
  await expect(angle).toHaveText('Custom view');
  await controls.getByRole('button', { name: 'Reset stage view' }).click();
  await expect(angle).toHaveText('Perspective');
  await expect(camera).toHaveAttribute('cx', startingX);
  await expectSaveState(page, false);
});

test('status bar shows a valid draft title and the live export progress and failure', async t => {
  const { origin, page } = await openStudio(t, { duration, timeline });
  await page.goto(origin);

  await chooseAction(page, 'File', 'Edit script…');
  const script = page.getByLabel('Storyboard JSON', { exact: true });
  const draft = { ...JSON.parse(await script.inputValue()), title: 'Revised demo title' };
  await script.fill(JSON.stringify(draft));
  const status = page.locator('.studio-status-bar');
  await expect(status.locator('.studio-status-title')).toHaveText(draft.title);
  await script.fill('{');
  await expect(status.locator('.studio-status-title')).toHaveText('Inspect the sample');
  await script.fill(JSON.stringify(draft));
  await page.getByRole('button', { name: 'Close script', exact: true }).click();

  await page.route('**/api/export', route => route.fulfill({ status: 202, json: {} }));
  let fail = false;
  await page.route('**/api/exports/*', route => fail
    ? route.fulfill({ status: 500, json: { error: 'Test renderer failed.' } })
    : route.fulfill({ json: { state: 'rendering', progress: 0.42 } }));
  await openPublish(page);
  const exportButton = page.getByRole('button', { name: 'Export MP4', exact: true });
  await exportButton.click();
  await expect(status.getByRole('status')).toHaveText('Rendering the video…');
  await expect(status.locator('[data-saved]')).toHaveCount(0);
  await expect(status.getByRole('progressbar', { name: 'Export progress' })).toHaveAttribute('value', '0.42');
  await expect(status.getByText('42%')).toBeVisible();
  await expect(exportButton).toBeDisabled();
  fail = true;
  await expect(status.getByRole('alert')).toHaveText('Test renderer failed.');
  await expect(exportButton).toBeEnabled();
});

test('navigate the stage independently and save camera drags to the selected beat', async t => {
  const { origin, page } = await openStudio(t, { duration, timeline });
  await page.goto(origin);
  const button = name => page.getByRole('button', { name, exact: true });
  await button('Stage').click();
  await page.waitForFunction(() => document.querySelector('video').readyState >= 2);
  const cameraPosition = () => page.locator('[data-handle="aim"]').getAttribute('cx');
  const original = await cameraPosition();
  const surface = page.getByRole('group', {name:'Stage viewport'});
  const bounds = await surface.boundingBox();
  const x = bounds.x + bounds.width * .15, y = bounds.y + bounds.height * .25;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 75, y + 15);
  await page.mouse.up();
  await expect.poll(cameraPosition).not.toBe(original);
  await page.mouse.down({button:'right'});
  await page.mouse.move(x + 40, y + 30);
  await page.mouse.up({button:'right'});
  const panned = await cameraPosition();
  await page.mouse.wheel(0, -70);
  await expect.poll(cameraPosition).not.toBe(panned);
  await expectSaveState(page, false);
  await surface.press('Home');
  await expect.poll(cameraPosition).toBe(original);

  await button('Next clip').click();
  for (const [field, label] of [['panX', 'Pan X'], ['panY', 'Pan Y'], ['tiltX', 'Tilt X'], ['tiltY', 'Tilt Y']]) {
    const slider = page.getByRole('slider', { name: label, exact: true });
    const initial = await slider.inputValue();
    await dragCameraHandle(page, field);
    await expect(slider).not.toHaveValue(initial);
  }
  const tilt = Number(await page.getByRole('slider', { name: 'Tilt Y' }).inputValue());
  assert.notEqual(tilt, 0);
  await dragCameraHandle(page, 'zoom');
  await saveProject(page);
  const saved = await (await page.request.get(origin + '/api/project')).json();
  assert.equal(saved.cuts.tutorial.shots[0].tiltY, 0);
  assert.ok(Math.abs(saved.cuts.tutorial.shots[1].tiltY - tilt) <= 0.5);
});

test('resize and collapse both panels while switching synchronized preview views', async t => {
  const { origin, page } = await openStudio(t, { duration, timeline });
  await page.goto(origin);
  await expect(page.getByRole('button', { name: 'Split', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await openPublish(page);
  const publish = page.getByRole('tab', { name: 'Publish', exact: true });
  const inspector = page.getByRole('tab', { name: 'Inspector', exact: true });
  await expect(publish).toBeFocused();
  await publish.press('ArrowLeft');
  await expect(inspector).toBeFocused();
  await expect(inspector).toHaveAttribute('aria-selected', 'true');
  await inspector.press('ArrowRight');
  await expect(publish).toBeFocused();
  const header = label => page.getByRole('tablist', { name: label }).boundingBox();
  assert.equal((await header('Presentation workspace')).height, (await header('Script workspace')).height);
  for (const tab of [inspector, publish]) await expect(tab.locator('svg')).toHaveCount(1);
  const ratio = page.getByRole('combobox', { name: 'Aspect ratio' });
  await ratio.press('ArrowDown');
  const shapes = await page.getByRole('listbox', { name: 'Aspect ratio' }).locator('.frame-shape')
    .evaluateAll(nodes => nodes.map(node => {
      const { width, height } = node.getBoundingClientRect();
      return width / height;
    }));
  assert.equal(shapes.length, 7);
  assert.ok(shapes[0] > 1.7 && shapes.at(-1) === 1);
  await ratio.press('Escape');
  const resolution = page.getByRole('combobox', { name: 'Export resolution' });
  await resolution.press('ArrowDown');
  await expect(page.getByRole('listbox', { name: 'Export resolution' })).toBeVisible();
  await resolution.press('Escape');
  await expect(resolution).toBeFocused();
  await expect(resolution).toHaveAttribute('aria-expanded', 'false');
  await chooseOption(page, 'Export resolution', '1920 × 1080');
  await expect(resolution).toContainText('1920 × 1080');
  await page.getByRole('button', { name: 'Undo edit' }).click();
  await expect(resolution).toContainText('1280 × 720');
  await page.getByRole('button', { name: 'Redo edit' }).click();
  await expect(resolution).toContainText('1920 × 1080');
  // Autosave stores the redo; a manual Save can find nothing left to save.
  await expect.poll(async () => (await fetch(origin + '/api/project').then(r => r.json())).cuts.tutorial.outputHeight).toBe(1080);
  await page.reload();
  await openPublish(page);
  await expect(resolution).toContainText('1920 × 1080');
  await page.getByRole('tab', { name: 'Inspector', exact: true }).click();
  const button = name => page.getByRole('button', { name, exact: true });
  const separator = name => page.getByRole('separator', { name: 'Resize ' + name });
  const width = async locator => (await locator.boundingBox()).width;
  await page.getByRole('tab', { name: 'Clips', exact: true }).click();
  for (const [label, delta] of [['Clips', 46], ['Inspector', -46]]) {
    const panel = page.locator(label === 'Clips' ? '.side-beats' : '.side-inspector');
    const handle = separator(label);
    const before = await width(panel);
    const box = await handle.boundingBox();
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + delta, y);
    await page.mouse.up();
    assert.equal(await width(panel), before + 46);
    await handle.press(delta > 0 ? 'ArrowRight' : 'ArrowLeft');
    assert.equal(await width(panel), before + 62);
    const toggleBefore = await button('Collapse ' + label).boundingBox();
    await button('Collapse ' + label).click();
    await expect(panel.locator('.panel-content')).toBeHidden();
    assert.deepEqual(await button('Expand ' + label).boundingBox(), toggleBefore);
    await button('Expand ' + label).click();
    assert.equal(await width(panel), before + 62);
  }

  await button('Collapse Clips').click();
  await button('Collapse Inspector').click();
  await button('Split').click();
  const film = page.getByRole('img', { name: 'Tutorial preview' });
  const stage = page.getByRole('img', { name: /3D stage overview/ });
  await expect(film).toBeVisible();
  const left = await stage.boundingBox(), right = await film.boundingBox();
  assert.ok(left.x + left.width <= right.x && Math.abs(left.y - right.y) < 2);
  assert.equal(left.x, 0);
  assert.equal(right.x + right.width, page.viewportSize().width);

  async function dragDivider(name, dx, dy) {
    const handle = separator(name);
    const box = await handle.boundingBox();
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy);
    await page.mouse.up();
  }
  await dragDivider('Stage and Film', 100, 0);
  await expect.poll(() => width(stage)).toBeCloseTo(left.width + 100, 0);
  await expect.poll(() => width(film)).toBeCloseTo(right.width - 100, 0);
  const dock = page.locator('.timeline-dock');
  const statusBar = await page.getByRole('contentinfo', { name: 'Studio status' }).boundingBox();
  assert.equal(statusBar.y + statusBar.height, page.viewportSize().height);
  const initialDock = await dock.boundingBox();
  assert.equal(initialDock.y + initialDock.height, statusBar.y);
  await dragDivider('Timeline', 0, -70);
  await expect.poll(async () => (await dock.boundingBox()).height).toBe(initialDock.height + 70);
  const resizedDock = await dock.boundingBox();
  assert.equal(resizedDock.y + resizedDock.height, statusBar.y);
  const subtitles = await page.locator('.subtitle-track').boundingBox();
  assert.ok(statusBar.y - subtitles.y - subtitles.height <= 6);
  await separator('Timeline').press('ArrowDown');
  await expect.poll(async () => (await dock.boundingBox()).height).toBe(initialDock.height + 54);
  assert.equal(await page.locator('video').count(), 1);
  await page.waitForFunction(() => document.querySelector('video').readyState >= 2);
  const currentFrame = () => film.evaluate(canvas => canvas.toDataURL());
  const before = await currentFrame();
  await dragCameraHandle(page, 'zoom');
  await expect.poll(currentFrame).not.toBe(before);
  await button('Next clip').click();
  await expect.poll(() => page.locator('video').evaluate(video => video.currentTime)).toBe(1);
  await button('Stage').click();
  await expect(film).toBeHidden();
  await button('Film').click();
  await expect(stage).toHaveCount(0);
  assert.equal(await page.locator('video').evaluate(video => video.currentTime), 1);

  await page.setViewportSize({ width: 390, height: 840 });
  await button('Split').click();
  await expect(button('Expand Inspector')).toBeVisible();
  await expect(button('Publish')).toHaveCount(0);
  const bar = await page.locator('.timeline-bar').boundingBox();
  const zoom = await page.getByRole('group', { name: 'Timeline zoom' }).boundingBox();
  assert.ok(Math.abs((bar.x + bar.width / 2) - (zoom.x + zoom.width / 2)) <= 1);
  await button('Expand Clips').click();
  const mobileHandle = separator('Clips');
  await expect(mobileHandle).toHaveAttribute('aria-orientation', 'horizontal');
  const height = Number(await mobileHandle.getAttribute('aria-valuenow'));
  await mobileHandle.press('ArrowDown');
  await expect(mobileHandle).toHaveAttribute('aria-valuenow', String(height + 16));
  await expect(stage).toBeVisible();
  await expect(film).toBeVisible();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
});

test('storyboard edits restore manual text layers on the existing take', { timeout: 35000 }, async t => {
  const { page, origin } = await openStudio(t, { duration, timeline });
  await page.goto(origin);
  const getProject = () => fetch(origin + '/api/project').then(r => r.json());
  const initial = await getProject();
  const button = name => page.getByRole('button', { name, exact: true });
  const script = page.getByLabel('Storyboard JSON', { exact: true });
  const id = initial.cuts.showcase.shots[0].beatId;
  await selectPresentation(page, 'Showcase');
  await chooseAction(page, 'Add', 'Title');
  await page.getByLabel('Title text', { exact: true }).fill('Summer launch');
  await chooseShader(page, 'Title style', 'Gradient sweep');
  await button('Cut settings').click();
  await page.getByLabel('Picture starts at (s)').fill('1');
  await page.getByLabel('Picture starts at (s)').press('Enter');
  await button('Edit subtitle: Open the picker').click();
  await page.getByLabel('Subtitle text', { exact: true }).fill('Edit the title');
  await page.getByLabel('Override subtitle style').check();
  await chooseShader(page, 'Subtitle style', 'Soft glow');
  await page.getByRole('switch', { name: 'Subtitles' }).check();
  await chooseAction(page, 'File', 'Edit script…');

  const projected = JSON.parse(await script.inputValue());
  assert.equal(projected.cuts.showcase.titles[0].text, 'Summer launch');
  assert.equal(projected.cuts.showcase.titles[0].style.preset, 'gradient');
  assert.equal(projected.cuts.showcase.pictureStartFrame, 24);
  assert.equal(projected.cuts.showcase.beatCaptions[id], 'Edit the title');
  assert.equal(projected.cuts.showcase.beatCaptionStyles[id].preset, 'glow');
  assert.equal(projected.cuts.showcase.subtitles, true);
  assert.deepEqual(projected.cuts.tutorial, initial.storyboard.cuts.tutorial);

  const revised = structuredClone(projected);
  revised.cuts.showcase.beatCaptions[id] = 'Imported caption';
  await script.fill(JSON.stringify(revised));
  await expect(script).toHaveValue(JSON.stringify(revised));
  await button('Apply to timeline').click();
  await expect(page.getByRole('dialog')).toBeHidden();
  const imported = await getProject();
  assert.equal(imported.capture.id, initial.capture.id);
  assert.equal(imported.cuts.showcase.shots[0].caption, 'Imported caption');
  assert.deepEqual(imported.cuts.tutorial, initial.cuts.tutorial);
  await button('Undo edit').click();
  await expect.poll(async () => (await getProject()).cuts.showcase.shots[0].caption).toBe('Edit the title');
  await button('Redo edit').click();
  await expect.poll(async () => (await getProject()).cuts.showcase.shots[0].caption).toBe('Imported caption');

  await chooseAction(page, 'File', 'Edit script…');
  await script.fill(JSON.stringify(projected));
  await button('Apply to timeline').click();
  await expect(page.getByRole('dialog')).toBeHidden();
  const restored = await getProject();
  assert.equal(restored.capture.id, initial.capture.id);
  assert.equal(restored.cuts.showcase.shots[0].caption, 'Edit the title');
  assert.equal(restored.cuts.showcase.shots[0].captionStyle.preset, 'glow');
  assert.equal(restored.cuts.showcase.titles[0].style.preset, 'gradient');
  assert.equal(restored.cuts.showcase.pictureStartFrame, 24);
  assert.equal(restored.cuts.showcase.subtitles, true);
  assert.deepEqual(restored.cuts.tutorial, initial.cuts.tutorial);
});

test('a recorded select beat can choose a Studio menu option by value or label', async t => {
  const { page, origin } = await openStudio(t, { duration, timeline });
  await page.goto(origin);
  const sample = JSON.parse(await readFile(path.join(root, 'examples/timeline-title.json'), 'utf8'));
  const beat = sample.clips.find(beat => beat.action === 'select');
  await openPublish(page);
  const menu = page.getByRole('combobox', { name: beat.name });
  await playBeat(page, { ...beat, text: '1920 × 1080' });
  await expect(menu).toContainText('1920 × 1080');
  await playBeat(page, beat);
  await expect(menu).toContainText('1280 × 720');
});

test('a failed chat message clears the composer and can be retried without losing a new draft', async t => {
  const { page, origin } = await openStudio(t, { duration, timeline });
  await page.goto(origin);
  const prompt = page.getByRole('textbox', { name: 'Message Codex' });
  const instructions = [];
  await page.route('**/api/script-agent', async route => {
    instructions.push(route.request().postDataJSON().instruction);
    await route.fulfill({ status: 400, json: { error: 'Agent unavailable' } });
  });
  await prompt.fill('Inspect this cut');
  await prompt.press('Enter');
  const log = page.getByRole('log', { name: 'Script conversation' });
  await expect(log).toContainText('Agent unavailable');
  await expect(log).toContainText('Inspect this cut');
  await expect(prompt).toHaveValue('');
  await prompt.fill('My next question');
  await log.getByRole('button', { name: 'Retry message' }).click();
  await expect(log).toContainText('Agent unavailable');
  await expect(prompt).toHaveValue('My next question');
  assert.deepEqual(instructions, ['Inspect this cut', 'Inspect this cut']);
});

test('Chat automatically records revisions and preserves the conversation across reloads and storyboard edits', { timeout: 95000 }, async t => {
  const { page, origin } = await openStudio(t, { duration, timeline });
  await page.goto(origin);
  const tab = name => page.getByRole('tab', { name, exact: true });
  const button = name => page.getByRole('button', { name, exact: true });
  const prompt = page.getByRole('textbox', { name: 'Message Codex' });
  const log = page.getByRole('log', { name: 'Script conversation' });
  const getProject = () => fetch(origin + '/api/project').then(r => r.json());
  const project = await getProject();
  const requests = [];
  let release;
  await page.route('**/api/script-agent', async route => {
    const body = route.request().postDataJSON();
    requests.push(body);
    if (requests.length === 1) await new Promise(resolve => { release = resolve; });
    const answer = requests.length === 1
      ? { summary: 'Updated the title.', storyboard: { ...body.storyboard, title: 'Revised title',
          start: '/', ready: { role: 'button', name: 'Add' },
          clips: [{ id: 'general', action: 'expect', role: 'button', name: 'Add', hold: 0 }] } }
      : { summary: 'We changed the title.', storyboard: null };
    await route.fulfill({ json: answer });
  });
  await expect(page.getByRole('tab').first()).toHaveAccessibleName('Chat');
  await expect(tab('Chat')).toHaveAttribute('aria-selected', 'true');
  assert.ok(await page.locator('.side-beats').getByRole('log').isVisible());
  await prompt.fill('Rename this demo');
  await prompt.press('Enter');
  await expect(log).toContainText('Working…');
  await tab('Clips').click();
  await expect.poll(() => requests.length).toBe(1);
  const recorded = page.waitForResponse(r => r.url().endsWith('/api/chat'), { timeout: 90000 });
  release();
  await tab('Chat').click();
  assert.ok((await recorded).ok());
  await expect(log).toContainText('Updated the title.');
  const revised = await getProject();
  assert.notEqual(revised.capture.id, project.capture.id);
  assert.equal(revised.capture.timeline[0].id, 'general');
  await page.reload();
  await expect(log).toContainText('Updated the title.');
  await button('Collapse Chat').click();
  await button('Expand Chat').click();
  await expect(log).toContainText('Rename this demo');
  const picker = page.locator('.chat-composer').getByRole('combobox', { name: 'Agent' });
  await expect(picker.locator('[data-brand-icon="codex"]')).toBeVisible();
  await chooseOption(page, 'Agent', 'Claude Code');
  await expect(picker.locator('[data-brand-icon="claude-code"]')).toBeVisible();
  await page.getByRole('textbox', { name: 'Message Claude Code' }).fill('What did we change?');
  const saved = page.waitForResponse(r => r.url().endsWith('/api/chat'));
  await button('Send').click();
  assert.ok((await saved).ok());
  await expect(log).toContainText('We changed the title.');
  assert.equal(requests[1].provider, 'claude');
  assert.deepEqual(requests[1].history, [{ instruction: 'Rename this demo', provider: 'codex', reply: 'Updated the title.' }]);
  assert.equal(requests[1].storyboard.title, 'Revised title');
  assert.equal((await getProject()).capture.id, revised.capture.id);
  await page.reload();
  await expect(log).toContainText('We changed the title.');
  await chooseAction(page, 'File', 'Edit script…');
  assert.equal(JSON.parse(await page.getByLabel('Storyboard JSON', { exact: true }).inputValue()).title, 'Revised title');
  const source = page.getByLabel('Storyboard JSON', { exact: true });
  const copy = JSON.parse(await source.inputValue());
  assert.equal(copy.conversation.length, 2);
  assert.deepEqual(copy, (await getProject()).storyboard);
  await source.fill(JSON.stringify({ ...copy, conversation: [] }));
  await button('Close script').click();
  await expect(log).not.toContainText('Rename this demo');
  await chooseAction(page, 'File', 'Edit script…');
  await source.fill(JSON.stringify(copy));
  await button('Close script').click();
  await expect(log).toContainText('Rename this demo');
  await expect.poll(async () => (await getProject()).editorText).toBe(JSON.stringify(copy));
  const stale = await fetch(origin + '/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ storyboard: copy, edited: false, captureId: revised.capture.id, chatRevision: revised.chatRevision }) });
  assert.equal(stale.status, 409);

  // A structurally valid but unrecordable action keeps the prior media and the revised conversation.
  const failedDraft = { ...copy, clips: [{ action: 'press', text: 'NotARealPlaywrightKey',
    role: 'button', name: 'Add' }], conversation: [...copy.conversation, { instruction: 'Try a shortcut', reply: 'Added a keyboard shortcut.' }] };
  const failed = await fetch(origin + '/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ storyboard: failedDraft, edited: true, captureId: revised.capture.id, chatRevision: (await getProject()).chatRevision }) });
  const result = await failed.json();
  assert.match(result.recordingError, /Recording failed/);
  assert.equal(result.project.capture.id, revised.capture.id);
  assert.deepEqual(result.project.scriptDraft, failedDraft);
  await page.reload();
  await expect(log).toContainText('Added a keyboard shortcut.');
  const invalid = await fetch(origin + '/api/script-agent', { method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ storyboard: project.storyboard, instruction: 'Follow up', history: ['bad turn'] }) });
  assert.equal(invalid.status, 400);
  assert.match((await invalid.json()).error, /Invalid script conversation/);
});

test('dragging beat durations and order updates preview, saved cut and exported timing', { timeout: 90000 }, async t => {
  const { origin, page, directory } = await openStudio(t, { duration, timeline });
  await page.goto(origin);
  const clip = n => page.getByRole('button', { name: 'Jump to clip ' + n, exact: true });
  const edge = n => page.getByRole('slider', { name: 'Duration of clip ' + n, exact: true });
  const handle = await edge(1).boundingBox();
  const x = handle.x + handle.width / 2, y = handle.y + handle.height / 2;
  const width = (await page.locator('.clips').boundingBox()).width;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + width * 0.5 / 2.2, y, { steps: 5 });
  await page.mouse.up();
  await expect(edge(1)).toHaveAttribute('aria-valuenow', '1.5');
  await page.keyboard.press('Meta+z');
  await expect(edge(1)).toHaveAttribute('aria-valuenow', '1');
  await expect(page.getByRole('button', { name: 'Undo edit' })).toBeDisabled();
  await page.keyboard.press('Meta+Shift+z');
  await expect(edge(1)).toHaveAttribute('aria-valuenow', '1.5');
  const to = await clip(2).boundingBox();
  await clip(1).dragTo(clip(2), { targetPosition: { x: to.width * 0.8, y: to.height / 2 } });
  await expect(clip(1)).toContainText('Review the result');
  await edge(1).press('ArrowLeft');
  await saveProject(page);
  await page.reload();
  await expect(clip(1)).toContainText('Review the result');
  await expect(edge(2)).toHaveAttribute('aria-valuenow', '1.5');
  const scrub = page.getByRole('slider', { name: 'Playhead' });
  await scrub.fill('0.2');
  await expect.poll(() => page.locator('video').evaluate(video => video.currentTime)).toBeCloseTo(1 + 4 / 24);
  await scrub.fill('2.35');
  await expect.poll(() => page.locator('video').evaluate(video => video.currentTime)).toBeCloseTo(23 / 24);
  await selectPresentation(page, 'Showcase');
  await expect(clip(1)).toContainText('Open the picker');
  await selectPresentation(page, 'Tutorial');
  await submitAndWait(page, 'export', 'Export MP4');
  await expect(page.getByRole('link', { name: 'Download MP4' })).toBeVisible({ timeout: 30000 });
  const project = await fetch(origin + '/api/project').then(r => r.json());
  const file = path.join(directory, 'project', project.exports.tutorial.slice('/media/'.length));
  // The extended tail repeats the source image, while the beginning still moves.
  const pixels = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-vf', 'scale=32:18,format=gray', '-f', 'rawvideo', '-']);
  assert.equal(pixels.length, 59 * 576);
  const frame = i => pixels.subarray(i * 576, (i + 1) * 576);
  const difference = (a, b) => frame(a).reduce((sum, pixel, i) => sum + Math.abs(pixel - frame(b)[i]), 0);
  assert.ok(difference(0, 15) > 400);
  assert.ok(difference(54, 58) < 120);
});

test('undo and redo follow each cut and include timeline and text edits', { timeout: 60000 }, async t => {
  const { origin, page } = await openStudio(t, { duration, timeline });
  await page.goto(origin);
  const clip = n => page.getByRole('button', { name: 'Jump to clip ' + n, exact: true });
  const edge = n => page.getByRole('slider', { name: 'Duration of clip ' + n, exact: true });
  const undo = page.getByRole('button', { name: 'Undo edit' });
  const redo = page.getByRole('button', { name: 'Redo edit' });

  await expect(undo).toBeDisabled();
  await expect(redo).toBeDisabled();
  await edge(1).press('Shift+ArrowRight');
  await clip(1).press('Alt+ArrowRight');
  await expect(clip(2)).toContainText('Open the picker');
  await page.keyboard.press('Meta+z');
  await expect(clip(1)).toContainText('Open the picker');
  await expect(edge(1)).toHaveAttribute('aria-valuenow', '2');
  await page.keyboard.press('Meta+z');
  await expect(edge(1)).toHaveAttribute('aria-valuenow', '1');
  await expectSaveState(page, false);
  await page.keyboard.press('Meta+Shift+z');
  await redo.click();
  await expect(clip(2)).toContainText('Open the picker');
  await expect(edge(2)).toHaveAttribute('aria-valuenow', '2');
  await expect.poll(async () => (await (await page.request.get(origin + '/api/project')).json())
    .cuts.tutorial.shots[1].durationSeconds).toBe(2);
  await expectSaveState(page, false);

  await selectPresentation(page, 'Showcase');
  await expect(undo).toBeDisabled();
  await edge(1).press('ArrowLeft');
  await selectPresentation(page, 'Tutorial');
  await undo.click();
  await expect(clip(1)).toContainText('Open the picker');
  await expect(redo).toBeEnabled();
  await expectSaveState(page, true);

  const caption = page.getByLabel('Subtitle text');
  const originalCaption = await caption.inputValue();
  await caption.fill('Edited caption');
  await caption.press('End');
  await caption.pressSequentially('!');
  await expect(redo).toBeDisabled();
  await caption.press('Meta+z');
  await expect(caption).toHaveValue(originalCaption);
  await expect(edge(1)).toHaveAttribute('aria-valuenow', '2');
  await expect(redo).toBeEnabled();
  await caption.press('Control+y');
  await expect(caption).toHaveValue('Edited caption!');
  await undo.click();
  await undo.click();
  await expect(edge(1)).toHaveAttribute('aria-valuenow', '1');
  await expect(caption).toHaveValue(originalCaption);
  await caption.fill('Keep this caption');
  await expect(redo).toBeDisabled();

  await selectPresentation(page, 'Showcase');
  await undo.click();
  await expect(edge(1)).toHaveAttribute('aria-valuenow', '1');
  await expect.poll(async () => (await (await page.request.get(origin + '/api/project')).json()).cuts.tutorial.shots[0].caption).toBe('Keep this caption');
  await expectSaveState(page, false);
});

test('camera drags and sliders each undo as one edit and save the restored values', { timeout: 60000 }, async t => {
  const { origin, page } = await openStudio(t, { duration, timeline });
  await page.goto(origin);
  const zoom = page.getByRole('slider', { name: 'Zoom', exact: true });
  const undo = page.getByRole('button', { name: 'Undo edit' });
  const redo = page.getByRole('button', { name: 'Redo edit' });
  const original = await zoom.inputValue();

  await page.getByRole('button', { name: 'Split', exact: true }).click();
  await dragCameraHandle(page, 'zoom', 30);
  const dragged = await zoom.inputValue();
  assert.notEqual(dragged, original);
  await page.keyboard.press('Meta+z');
  await expect(zoom).toHaveValue(original);
  await expect(undo).toBeDisabled();
  await page.keyboard.press('Meta+Shift+z');
  await expect(zoom).toHaveValue(dragged);
  await expect(redo).toBeDisabled();

  const { x, y, width, height } = await zoom.boundingBox();
  await page.mouse.move(x + width * .35, y + height / 2);
  await page.mouse.down();
  await page.mouse.move(x + width * .7, y + height / 2, { steps: 6 });
  await page.mouse.up();
  const adjusted = await zoom.inputValue();
  assert.notEqual(adjusted, dragged);
  await undo.click();
  await expect(zoom).toHaveValue(dragged);
  await expect.poll(async () => (await (await page.request.get(origin + '/api/project')).json()).cuts.tutorial.shots[0].zoom).toBe(Number(dragged));
  await redo.click();
  await expect(zoom).toHaveValue(adjusted);
  await expect.poll(async () => (await (await page.request.get(origin + '/api/project')).json()).cuts.tutorial.shots[0].zoom).toBe(Number(adjusted));
});

test('recovers unsaved cuts and scripts across browser reload and close without a native dialog', async t => {
  const { origin, page } = await openStudio(t, { duration, timeline });
  const context = page.context();
  await context.route('**/api/save', route => route.abort());
  const nativeDialogs = [];
  function watchDialogs(tab) {
    tab.on('dialog', async dialog => {
      nativeDialogs.push(dialog.type());
      await dialog.accept();
    });
  }
  async function scriptEditor(tab) {
    await chooseAction(tab, 'File', 'Edit script…');
    return tab.getByRole('textbox', { name: 'Storyboard JSON', exact: true });
  }
  watchDialogs(page);
  await page.goto(origin);
  const caption = 'Unsent subtitle';
  const script = '{ "unfinished draft":';
  await page.getByLabel('Subtitle text').fill(caption);
  await (await scriptEditor(page)).fill(script);
  await page.reload();
  await expect(page.getByLabel('Subtitle text')).toHaveValue(caption);
  await expect(await scriptEditor(page)).toHaveValue(script);

  await page.close({ runBeforeUnload: true });
  await expect.poll(() => page.isClosed()).toBe(true);
  const reopened = await context.newPage();
  watchDialogs(reopened);
  await reopened.goto(origin);
  await expect(reopened.getByLabel('Subtitle text')).toHaveValue(caption);
  await expect(await scriptEditor(reopened)).toHaveValue(script);

  const saved = await fetch(origin + '/api/project').then(result => result.json());
  const competing = JSON.stringify({ ...saved.storyboard, title: 'Saved by another editor' }, null, 2);
  const response = await fetch(origin + '/api/save', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ edits: [], captureId: saved.capture.id, script: competing,
      baseScript: JSON.stringify(saved.storyboard, null, 2) }) });
  assert.equal(response.status, 200);
  for (let reload = 0; reload < 2; reload++) {
    await reopened.reload();
    await expect(reopened.getByText('Your recovered edits conflict with changes saved in another editor.')).toBeVisible();
    await expect(await scriptEditor(reopened)).toHaveValue(script);
  }
  await reopened.getByRole('button', { name: 'Close script' }).click();
  await reopened.getByRole('button', { name: 'Reload project' }).click();
  await reopened.getByRole('alertdialog').getByRole('button', { name: 'Reload project' }).click();
  await expect(await scriptEditor(reopened)).toHaveValue(competing);
  await reopened.reload();
  await expect(reopened.getByLabel('Subtitle text')).toHaveValue(saved.cuts.tutorial.shots[0].caption);
  assert.deepEqual(nativeDialogs, []);
});

test('autosave preserves later edits and background images survive reload and MP4 export', { timeout: 95000 }, async t => {
  const { origin, page, directory } = await openStudio(t, { duration, timeline });
  await page.goto(origin);
  const project = () => fetch(origin + '/api/project').then(r => r.json());
  const original = await project();
  const caption = page.getByLabel('Subtitle text');
  let acknowledge;
  await page.route('**/api/save', async route => {
    const response = await route.fetch();
    await new Promise(resolve => { acknowledge = resolve; });
    await route.fulfill({ response });
  }, { times: 1 });
  await caption.fill('First edit');
  await expect.poll(() => typeof acknowledge).toBe('function');
  await caption.fill(original.cuts.tutorial.shots[0].caption);
  acknowledge();
  await expect.poll(async () => (await project()).cuts.tutorial.shots[0].caption).toBe(original.cuts.tutorial.shots[0].caption);

  const button = name => page.getByRole('button', { name, exact: true });
  await chooseAction(page, 'File', 'Edit script…');
  const editor = page.getByLabel('Storyboard JSON', { exact: true });
  await editor.fill('{');
  await expect.poll(async () => (await project()).editorText).toBe('{');
  await page.reload();
  await chooseAction(page, 'File', 'Edit script…');
  await expect(editor).toHaveValue('{');
  const script = JSON.stringify({ ...original.storyboard, title: 'Saved without recording' }, null, 2);
  // Hold the autosave timer while exercising the manual Save button.
  const now = new Date();
  await page.clock.install({ time: now });
  await page.clock.pauseAt(new Date(now.getTime() + 1000));
  await editor.fill(script);
  await button('Close script').click();
  await chooseAction(page, 'File', 'Save now');
  await expect.poll(async () => (await project()).editorText).toBe(script);
  await page.clock.resume();
  assert.equal((await project()).capture.id, original.capture.id);

  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 90; canvas.height = 30;
    const context = canvas.getContext('2d');
    context.fillStyle = '#ff00ff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  await button('Cut settings').click();
  const image = page.getByLabel('Film background image');
  await image.setInputFiles({ name: 'magenta.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
  const canvas = page.getByRole('img', { name: 'Tutorial preview' });
  const corner = () => canvas.evaluate(el => [...el.getContext('2d').getImageData(1, 1, 1, 1).data].slice(0, 3));
  await expect.poll(corner).toEqual([255, 0, 255]);
  await expect.poll(async () => (await project()).cuts.tutorial.backgroundImage).toMatch(/\.png$/);
  const background = (await project()).cuts.tutorial.backgroundImage;
  assert.equal((await project()).cuts.showcase.backgroundImage, undefined);
  await button('Undo edit').click();
  await expect.poll(corner).not.toEqual([255, 0, 255]);
  await expect.poll(async () => (await project()).cuts.tutorial.backgroundImage).toBeUndefined();
  await button('Redo edit').click();
  await expect.poll(corner).toEqual([255, 0, 255]);
  await expect.poll(async () => (await project()).cuts.tutorial.backgroundImage).toBe(background);
  await page.reload();
  await expect(button('Undo edit')).toBeDisabled();
  await expect.poll(corner).toEqual([255, 0, 255]);
  await submitAndWait(page, 'export', 'Export MP4');
  await expect(page.getByRole('link', { name: 'Download MP4' })).toBeVisible({ timeout: 30000 });
  const file = path.join(directory, 'project', (await project()).exports.tutorial.slice('/media/'.length));
  const rgb = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-frames:v', '1', '-vf', 'crop=2:2:0:0', '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-']);
  assert.ok(rgb[0] > 245 && rgb[1] < 10 && rgb[2] > 245, 'Film background in first MP4 frame');
  await button('Cut settings').click();
  await button('Restore default background').click();
  await expect.poll(async () => (await project()).cuts.tutorial.backgroundImage).toBeUndefined();
  await expect.poll(corner).not.toEqual([255, 0, 255]);
});

test('solid background and monitor aspect ratios match Film and published files', { timeout: 95000 }, async t => {
  const { origin, page, directory } = await openStudio(t, { duration, timeline });
  await page.goto(origin);
  const button = name => page.getByRole('button', { name, exact: true });
  const state = () => fetch(origin + '/api/project').then(response => response.json());
  await button('Cut settings').click();
  await button('Solid color').click();
  await button('Background color').click();
  await button('Cyan').click();
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await state()).cuts.tutorial.backgroundColor).toBe('#22d3ee');
  await page.reload();
  const film = page.getByRole('img', { name: 'Tutorial preview' });
  await expect.poll(() => film.evaluate(canvas => [...canvas.getContext('2d').getImageData(1, 1, 1, 1).data])).toEqual([34, 211, 238, 255]);
  for (const [ratio, width, height, format] of [['16:10 Laptop', 1152, 720, 'MP4'], ['10:16 Laptop', 720, 1152, 'WebM']]) {
    await openPublish(page);
    if (height > width) await button('Switch to portrait').click();
    await chooseOption(page, 'Aspect ratio', ratio);
    await chooseOption(page, 'Export format', format);
    await submitAndWait(page, 'export', 'Export ' + format);
    await expect(page.getByRole('link', { name: 'Download ' + format })).toBeVisible({ timeout: 30000 });
    const file = path.join(directory, 'project', (await state()).exports.tutorial.slice('/media/'.length));
    const dimensions = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'json', file], { encoding: 'utf8' });
    const [video] = JSON.parse(dimensions).streams;
    assert.deepEqual([video.width, video.height], [width, height]);
    const rgb = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-frames:v', '1', '-vf', 'crop=2:2:0:0', '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-']);
    assert.ok([34, 211, 238].every((value, i) => Math.abs(rgb[i] - value) < 8));
  }
});

test('edit anchored Film effects, trim their track, and export the same layers', { timeout: 95000 }, async t => {
  const { origin, page, directory } = await openStudio(t, { duration, timeline });
  await page.goto(origin);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const button = name => page.getByRole('button', { name, exact: true });
  const slider = name => page.getByRole('slider', { name, exact: true });
  const film = page.getByRole('img', { name: 'Tutorial preview' });
  const state = () => fetch(origin + '/api/project').then(r => r.json());
  const pixel = (x, y) => film.evaluate((c, [x, y]) => Array.from(c.getContext('2d').getImageData(x, y, 1, 1).data).slice(0, 3), [x, y]);
  await page.waitForFunction(() => document.querySelector('video')?.readyState >= 2 && !document.querySelector('video').seeking);
  await expect.poll(async () => Math.max(...await pixel(900, 200))).toBeGreaterThan(100);
  const original = await pixel(900, 200);
  const type = page.getByRole('combobox', { name: 'Effect type', exact: true });
  async function add(name) {
    if (!await type.isVisible()) await chooseOption(page, 'Selected effect', 'None');
    await chooseOption(page, 'Effect type', name);
    await button('Add effect').click();
  }
  await type.press('ArrowDown');
  const menu = page.getByRole('listbox', { name: 'Effect type' });
  await type.press('ArrowDown');
  const blur = menu.getByRole('option', { name: 'Region blur', exact: true });
  await expect(blur).toHaveAttribute('data-active', 'true');
  const demo = blur.locator('.option-preview-canvas');
  await expect(demo).toBeVisible();
  const firstFrame = await demo.evaluate(canvas => canvas.toDataURL());
  await expect.poll(() => demo.evaluate(canvas => canvas.toDataURL())).not.toBe(firstFrame);
  await type.press('Escape');
  await expect(menu).toBeHidden();

  await add('Spotlight');
  await slider('Outside dimming').fill('1');
  await slider('Edge softness').fill('0');
  await expect.poll(() => pixel(900, 200)).toEqual([0, 0, 0]);
  const overlay = page.getByRole('group', {name:'Spotlight region'});
  const corner = overlay.locator('[data-handle="se"]');
  const before = await corner.getAttribute('cx');
  const box = await corner.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 19, box.y + box.height / 2 + 6, {steps: 3});
  await page.mouse.up();
  await expect(corner).not.toHaveAttribute('cx', before);
  await button('Use captured target').click();
  await expect(corner).toHaveAttribute('cx', before);

  const edge = slider('Spotlight start on clip 1');
  const edgeBox = await edge.boundingBox();
  const track = await page.locator('.effect-track').boundingBox();
  const x = edgeBox.x + edgeBox.width / 2, y = edgeBox.y + edgeBox.height / 2;
  await page.mouse.move(x, y); await page.mouse.down();
  await page.mouse.move(x + track.width * .25 / 2.2, y, {steps: 4}); await page.mouse.up();
  await expect(edge).toHaveAttribute('aria-valuenow', '0.25');
  await edge.press('Meta+z');
  await expect(edge).toHaveAttribute('aria-valuenow', '0');
  await edge.press('Meta+Shift+z');
  await expect(edge).toHaveAttribute('aria-valuenow', '0.25');
  await slider('Playhead').fill('0');
  await expect.poll(() => pixel(900, 200)).toEqual(original);

  await add('Background tint');
  await button('Color').click();
  const tint = page.getByRole('dialog', { name: 'Color', exact: true }).getByRole('textbox', { name: 'Hex', exact: true });
  await tint.fill('#ff00ff');
  await tint.press('Enter');
  await tint.press('Escape');
  await slider('Effect strength').fill('1');
  await expect.poll(() => pixel(1, 1)).toEqual([255, 0, 255]);
  await expect.poll(() => pixel(900, 200)).toEqual(original);
  await add('Callout');
  await page.getByRole('textbox', {name:'Label',exact:true}).fill('Choose a title');
  await add('Background blur');
  await add('Background vignette');
  await slider('Effect strength').fill('0');
  await add('Region blur');
  await expect.poll(async () => (await state()).cuts.tutorial.shots[0].effects?.length).toBe(6);
  await page.reload();
  await expect(button('Spotlight on clip 1')).toBeVisible();
  await expect(edge).toHaveAttribute('aria-valuenow', '0.25');
  await button('Callout on clip 1').click();
  await expect(page.getByRole('textbox', { name: 'Label', exact: true })).toHaveValue('Choose a title');
  await slider('Playhead').fill('0.5');
  await expect.poll(() => pixel(900, 200)).toEqual([0, 0, 0]);
  await submitAndWait(page, 'export', 'Export MP4');
  await expect(page.getByRole('link', {name:'Download MP4'})).toBeVisible({timeout: 30000});
  const project = await state();
  assert.equal(project.cuts.showcase.shots[0].effects, undefined);
  const file = path.join(directory, 'project', project.exports.tutorial.slice('/media/'.length));
  const sample = (x, y, time) => [...execFileSync('ffmpeg', ['-v', 'error', '-ss', String(time), '-i', file, '-frames:v', '1',
    '-vf', `crop=2:2:${x}:${y}`, '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-']).subarray(0, 3)];
  const background = sample(0, 0, 0.5);
  assert.ok(background[0] > 245 && background[2] > 245 && background[1] < 10);
  assert.ok(Math.max(...sample(900, 200, 0.5)) < 6);
  assert.ok(Math.max(...sample(900, 200, 0)) > 100);
  assert.deepEqual(errors, []);
});

test('import video clips and stack timed video lanes with a dissolve in Film and MP4', { timeout: 95000 }, async t => {
  const { origin, page, directory } = await openStudio(t, { duration, timeline });
  await page.goto(origin);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const button = name => page.getByRole('button', { name, exact: true });
  const scrub = page.getByRole('slider', { name: 'Playhead' });
  const film = page.getByRole('img', { name: 'Tutorial preview' });
  const sample = () => film.evaluate(c => [...c.getContext('2d').getImageData(640, 320, 1, 1).data].slice(0, 3));
  const state = () => fetch(origin + '/api/project').then(r => r.json());
  async function importClip(color, placement) {
    const file = path.join(directory, color + '.mp4');
    execFileSync('ffmpeg', ['-nostdin', '-v', 'error', '-f', 'lavfi', '-i', 'color=' + color + ':s=160x90:r=24:d=1',
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', file]);
    await chooseAction(page, 'Add', 'Video');
    const dialog = page.getByRole('dialog', { name: 'Add video' });
    await expect(dialog.getByRole('button', { name: 'Choose file' })).toBeFocused();
    await expect(dialog.getByRole('button', { name: 'Insert video' })).toBeDisabled();
    await expect(dialog.getByRole('radio', { name: 'Before selected clip' })).toBeVisible();
    await expect(dialog.getByRole('radio', { name: 'After selected clip' })).toBeChecked();
    await dialog.getByLabel('Video file').setInputFiles(file);
    await expect(dialog.getByText(color + '.mp4', { exact: true })).toBeVisible();
    await dialog.getByRole('radio', { name: placement, exact: true }).check();
    await dialog.getByRole('button', { name: 'Insert video' }).click();
    await expect(dialog).toBeHidden();
  }
  async function setSeconds(label, value) {
    const field = page.getByRole('spinbutton', { name: label });
    await field.fill(String(value));
    await field.press('Enter');
  }
  await importClip('red', 'After selected clip');
  await expect(page.getByRole('heading', {name:'Video clip'})).toBeVisible();
  await expect(button('Background shader')).toHaveCount(0);
  await expect(button('Jump to clip 2')).toContainText('red.mp4');
  await expect(scrub).toHaveAttribute('max', '3');
  await scrub.fill('1.25');
  await expect.poll(async () => (await sample())[0]).toBeGreaterThan(240);
  await scrub.fill('1');
  await importClip('blue', 'New video lane');
  await expect(button('Background shader')).toHaveCount(0);
  await setSeconds('Fade in (s)', .5);
  await scrub.fill('1.25');
  await expect.poll(async () => { const [r, g, b] = await sample(); return r > 110 && r < 145 && g < 12 && b > 110 && b < 145; }).toBe(true);
  await scrub.fill('1.75');
  await expect.poll(async () => (await sample())[2]).toBeGreaterThan(240);
  await importClip('yellow', 'New video lane');
  await scrub.fill('1.8');
  await expect.poll(async () => (await sample())[1]).toBeGreaterThan(240);
  await setSeconds('Timeline start (s)', 3);
  await setSeconds('Source in (s)', .25);
  await expect(scrub).toHaveAttribute('max', '3.75');
  await expect.poll(async () => (await state()).cuts.tutorial.videoLanes?.[1]?.[0].video.inFrame).toBe(6);
  await page.reload();
  await expect(scrub).toHaveAttribute('max', '3.75');
  await scrub.fill('3.25');
  await expect.poll(async () => (await sample())[1]).toBeGreaterThan(240);
  await button('yellow.mp4').click();
  await button('Remove clip').click();
  await expect(scrub).toHaveAttribute('max', '3');
  await page.keyboard.press('Meta+z');
  await expect(scrub).toHaveAttribute('max', '3.75');
  await submitAndWait(page, 'export', 'Export MP4');
  await expect(page.getByRole('link', {name:'Download MP4'})).toBeVisible({timeout:30000});
  const project = await state();
  assert.equal(project.cuts.showcase.shots.length, 2);
  assert.equal(project.cuts.showcase.videoLanes, undefined);
  const file = path.join(directory, 'project', project.exports.tutorial.slice('/media/'.length));
  const rgb = time => [...execFileSync('ffmpeg', ['-v', 'error', '-ss', String(time), '-i', file, '-frames:v', '1', '-vf', 'crop=2:2:640:320',
    '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-']).subarray(0, 3)];
  const [r, g, b] = rgb(1.25);
  assert.ok(r > 110 && r < 145 && g < 12 && b > 110 && b < 145, '50% dissolve: ' + [r, g, b]);
  assert.ok(rgb(1.75)[2] > 240 && rgb(3.25)[1] > 240);
  assert.deepEqual(errors, []);
});

test('a project can start with an imported video and export without recording a script', { timeout: 60000 }, async t => {
  const { origin, page, directory } = await openStudio(t);
  await page.goto(origin);
  const file = path.join(directory, 'intro.mp4');
  execFileSync('ffmpeg', ['-v','error','-f','lavfi','-i','color=orange:s=160x90:r=24:d=0.25','-c:v','libx264',file]);
  await chooseAction(page, 'Add', 'Video');
  await page.getByLabel('Video file').setInputFiles(file);
  await page.getByRole('button', {name:'Insert video'}).click();
  await expect(page.getByRole('button', {name:'Jump to clip 1'})).toContainText('intro.mp4');
  await submitAndWait(page, 'export', 'Export MP4');
  await expect(page.getByRole('link', {name:'Download MP4'})).toBeVisible({timeout:30000});
  const project = await fetch(origin + '/api/project').then(r=>r.json());
  assert.equal(project.capture, null);
  assert.equal(project.cuts.tutorial.shots[0].video.frames, 6);
  await page.reload();
  await expect(page.getByRole('slider', {name:'Playhead'})).toHaveAttribute('max', '0.25');
});

test('shader title frames in Film match 1080p and 4K exports of a title-only sequence', { timeout: 95000 }, async t => {
  const { origin, directory, page } = await openStudio(t);
  const state = () => fetch(origin + '/api/project').then(r => r.json());
  const project = await state();
  const baseCut = project.cuts.tutorial;
  const title = {
    id: 'release-title', text: 'Release notes\nSpring edition', lane: 0, x: .5, y: .5, align: 'center',
    startFrame: 3, durationFrames: 10,
    style: { preset: 'gradient', color: '#fff740', color2: '#dd28ff', speed: 4, intensity: 1, entranceFrames: 0 },
  };
  const save = await fetch(origin + '/api/save', { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ captureId: null, edits: [{ baseCut, cut: { ...baseCut, titles: [title] } }] }) });
  assert.equal(save.status, 200, await save.text());
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(origin);
  const scrub = page.getByRole('slider', { name: 'Playhead' });
  const canvas = page.getByRole('img', { name: 'Tutorial preview' });

  // Compare small RGB images to tolerate H.264 chroma subsampling and different glyph antialiasing at 4K.
  async function filmPixels(frame) {
    await scrub.fill(String((frame + .1) / 24));
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const png = await canvas.evaluate(source => source.toDataURL('image/png').split(',')[1]);
    return execFileSync('ffmpeg', ['-v', 'error', '-i', 'pipe:0', '-vf', 'scale=160:90:flags=area',
      '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-'], { input: Buffer.from(png, 'base64') });
  }
  await scrub.waitFor().catch(error => { throw new Error([...errors, error.message].join('\n')); });
  await openPublish(page);
  for (const height of [1080, 2160]) {
    let acknowledgeSave;
    await page.route('**/api/save', async route => {
      const response = await route.fetch();
      await new Promise(resolve => { acknowledgeSave = resolve; });
      await route.fulfill({ response });
    }, { times: 1 });
    await chooseOption(page, 'Export resolution', height * 16 / 9 + ' × ' + height);
    await expect.poll(() => canvas.evaluate(c => c.height)).toBe(height);
    const empty = await filmPixels(0);
    const frames = [2, 3, 8, 12];
    const previews = [];
    for (const frame of frames) previews.push(await filmPixels(frame));
    const mask = [];
    for (let i = 0; i < empty.length; i += 3) {
      if (previews[1][i] - empty[i] > 45) mask.push(i);
    }
    assert.ok(mask.length > 50, 'The first active frame contains the colored title.');
    const difference = (a, b) => mask.reduce((sum, i) => sum + Math.abs(a[i] - b[i]) +
      Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]), 0) / (3 * mask.length);
    assert.ok(difference(previews[2], previews[1]) > 5, 'The shader advances between frames.');
    assert.ok(difference(previews[0], empty) < 1, 'The title is absent before its start.');
    await expect.poll(() => typeof acknowledgeSave).toBe('function');
    const exporting = page.waitForResponse(response => response.url().endsWith('/api/export'));
    await page.getByRole('button', { name: 'Export MP4', exact: true }).click();
    acknowledgeSave();
    assert.equal((await exporting).status(), 202);
    const link = page.getByRole('link', {name:'Download MP4'});
    await expect(link).toBeVisible({timeout:30000});
    const result = await state();
    const file = path.join(directory, 'project', result.exports.tutorial.slice('/media/'.length));
    const stream = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0',
      '-show_entries', 'stream=height,nb_frames', '-of', 'json', file])).streams[0];
    assert.equal(stream.height, height);
    assert.equal(Number(stream.nb_frames), 13);
    const pixels = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-vf', 'scale=160:90:flags=area', '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-']);
    for (const [index, frame] of frames.entries()) {
      const encoded = pixels.subarray(frame * empty.length, (frame + 1) * empty.length);
      const error = difference(encoded, previews[index]);
      assert.ok(error < 15, 'Preview/export title pixel error at ' + height + 'p frame ' + frame + ' was ' + error);
    }
  }
});

test('edit and trim text on the timeline, position it in Film, and render over a video cutaway', { timeout: 95000 }, async t => {
  const { origin, directory, page } = await openStudio(t, { duration, timeline });
  await page.goto(origin);
  const button = name => page.getByRole('button', { name, exact: true });
  const scrub = page.getByRole('slider', { name: 'Playhead' });
  const state = () => fetch(origin + '/api/project').then(r => r.json());
  const title = () => state().then(p => p.cuts.tutorial.titles?.[0]);
  const videoFile = path.join(directory, 'cutaway.mp4');
  execFileSync('ffmpeg', ['-nostdin', '-v', 'error', '-f', 'lavfi', '-i', 'color=black:s=320x180:r=24:d=1',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', videoFile]);
  await chooseAction(page, 'Add', 'Video');
  const dialog = page.getByRole('dialog', { name: 'Add video' });
  await dialog.getByLabel('Video file').setInputFiles(videoFile);
  await dialog.getByRole('radio', { name: 'New video lane', exact: true }).check();
  await dialog.getByRole('button', { name: 'Insert video' }).click();
  await expect(dialog).toBeHidden();

  await chooseAction(page, 'Add', 'Title');
  await page.getByLabel('Title text', {exact:true}).fill('Spring\nrelease');
  await chooseShader(page, 'Title style', 'Gradient sweep');
  await expect.poll(async () => (await title())?.text).toBe('Spring\nrelease');
  const original = await title();
  const edge = page.getByRole('button', {name:/^Trim title end: Spring/});
  await edge.press('ArrowLeft');
  await expect.poll(async () => (await title()).durationFrames).toBe(original.durationFrames - 1);
  await button('Undo edit').click();
  await expect.poll(async () => (await title()).durationFrames).toBe(original.durationFrames);
  await page.getByRole('button', {name:/^Select title: Spring/}).press('ArrowRight');
  await expect.poll(async () => (await title()).startFrame).toBe(original.startFrame + 1);
  await scrub.fill('.5');
  const overlay = await button('Move title in Film').boundingBox();
  assert.ok(overlay);
  const x = overlay.x + overlay.width / 2, y = overlay.y + overlay.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 24, y - 15, {steps: 3});
  await page.mouse.up();
  await expect.poll(async () => (await title()).x).toBeGreaterThan(original.x);
  await button('Edit cut subtitles').click();
  await button('Cut subtitle style').click();
  const cutShaderGallery = page.getByRole('dialog', {name:'Cut subtitle style gallery'});
  await cutShaderGallery.getByRole('button', {name:'Close shader gallery'}).click();
  await button('Edit subtitle: Review the result').click();
  await page.getByLabel('Subtitle text', {exact:true}).fill('Ready for release');
  await page.getByLabel('Override subtitle style').check();
  await button('Subtitle style').click();
  await page.getByRole('dialog', {name:'Subtitle style gallery'}).getByRole('button', {name:'Soft glow', exact:true}).click();
  await expect(page.getByLabel('Override subtitle style')).toBeChecked();
  await expect.poll(async () => (await state()).cuts.tutorial.shots[1].captionStyle?.preset).toBe('glow');
  await button('Jump to clip 2').press('Alt+ArrowLeft');
  await expect.poll(async () => (await state()).cuts.tutorial.shots[0].caption).toBe('Ready for release');
  await button('Edit subtitle: Ready for release').click();
  await page.getByRole('switch', {name:'Subtitles'}).uncheck();
  await expect.poll(async () => (await state()).cuts.tutorial.subtitles).toBe(false);
  await page.reload();
  await scrub.fill('.5');
  const sample = () => page.getByRole('img', {name:'Tutorial preview'}).evaluate(canvas => {
    const ctx = canvas.getContext('2d');
    const count = (top, h) => {
      const px = ctx.getImageData(0, top, canvas.width, h).data;
      let lit = 0;
      for (let i = 0; i < px.length; i += 4) if (px[i + 2] > 120) lit++;
      return lit;
    };
    return [count(120, 450), count(630, 85)];
  });
  await expect.poll(async () => (await sample())[0]).toBeGreaterThan(200);
  assert.equal((await sample())[1], 0);
  await button('Edit subtitle: Ready for release').click();
  await page.getByRole('switch', {name:'Subtitles'}).check();
  await expect.poll(async () => (await sample())[1]).toBeGreaterThan(150);
  const preview = await sample();
  await submitAndWait(page, 'export', 'Export MP4');
  await expect(page.getByRole('link', {name:'Download MP4'})).toBeVisible({timeout:30000});
  const project = await state();
  const file = path.join(directory, 'project', project.exports.tutorial.slice('/media/'.length));
  const result = execFileSync('ffmpeg', ['-v', 'error', '-ss', '0.5', '-i', file, '-frames:v', '1',
    '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-'], {maxBuffer:4 * 1024 * 1024});
  for (const [index, [top, bottom]] of [[120, 570], [630, 715]].entries()) {
    let count = 0;
    for (let i = 3 * top * 1280 + 2; i < 3 * bottom * 1280; i += 3) if (result[i] > 120) count++;
    assert.ok(Math.abs(count - preview[index]) < preview[index] * .10, 'Exported text coverage matches Film.');
  }
  assert.equal(project.cuts.showcase.titles?.length ?? 0, 0);
});

test('Radiant gallery renders repeatable film backgrounds and title fills through the MP4 export', {timeout: 95000}, async t => {
  const { page, origin, directory } = await openStudio(t);
  await page.goto(origin);
  const button = name => page.getByRole('button', {name, exact:true});
  await chooseAction(page, 'Add', 'Title');
  await expect(button('Background shader')).toHaveCount(0);
  await button('Title style').click();
  const titleGallery = page.getByRole('dialog', {name:'Title style gallery'});
  await expect(titleGallery.getByRole('link', {name:'Radiant', exact:true})).toHaveAttribute('href', 'https://github.com/pbakaus/radiant');
  const plain = titleGallery.getByRole('button', {name:'Plain', exact:true});
  await titleGallery.getByRole('searchbox').press('Tab');
  await expect(plain).toBeFocused();
  await expect(plain.locator('.option-preview-canvas')).toBeVisible();
  await titleGallery.getByRole('button', {name:'Liquid Gold', exact:true}).click();
  await button('Appearance').click();
  await expect(button('Title style')).toBeHidden();
  await button('Appearance').click();
  await button('Cut settings').click();
  await expect(page.getByLabel('Title text', {exact:true})).toHaveCount(0);
  await expect(page.getByRole('region', {name:'Video preview'}).getByRole('button', {name:/shader/i})).toHaveCount(0);
  await page.getByRole('complementary', {name:'Cut inspector'}).getByRole('button', {name:'Background shader', exact:true}).click();
  const gallery = page.getByRole('dialog', {name:'Background shader gallery'});
  await expect(gallery.locator('.shader-tile')).toHaveCount(1 + radiantLibrary.length);
  await expect(gallery.getByRole('link', {name:'Open-source libraries'})).toHaveAttribute('href', 'https://studio.cobaltcode.ai/docs/libraries/');
  const tile = gallery.getByRole('button', {name:'Liquid Gold', exact:true});
  assert.ok(await tile.evaluate(el => el.lastElementChild.getBoundingClientRect().bottom <= el.getBoundingClientRect().bottom),
    'Each thumbnail and its name fit inside the tile.');
  await tile.hover();
  const demo = tile.locator('.option-preview-canvas');
  await expect(demo).toBeVisible();
  const firstDemo = await demo.evaluate(canvas => canvas.toDataURL());
  await expect.poll(() => demo.evaluate(canvas => canvas.toDataURL())).not.toBe(firstDemo);
  const search = gallery.getByRole('searchbox');
  await search.hover();
  await expect(demo).toHaveCount(0);
  await search.fill('Flow Field');
  await gallery.getByRole('button', {name:'Flow Field with Particle Trails'}).click();
  const slider = page.getByRole('slider', {name:'Playhead'});
  const canvas = page.getByRole('img', {name:'Tutorial preview'});
  const sample = () => canvas.evaluate(c => {
    const small = document.createElement('canvas');
    small.width = 160; small.height = 90;
    const ctx = small.getContext('2d'); ctx.drawImage(c, 0, 0, 160, 90);
    return Array.from(ctx.getImageData(0, 0, 160, 90).data).filter((_,i) => i % 4 !== 3);
  });
  const shaderFrames = () => page.locator('iframe[aria-hidden=true]').count();
  await expect.poll(shaderFrames).toBe(2);
  await slider.fill('0.5');
  const first = await sample();
  await slider.fill('0.875');
  await expect.poll(sample).not.toEqual(first);
  await slider.fill('0.5');
  await expect.poll(sample).toEqual(first);
  await submitAndWait(page, 'export', 'Export MP4');
  await expect(page.getByRole('link',{name:'Download MP4'})).toBeVisible({timeout:45000});
  const project = await (await fetch(origin + '/api/project')).json();
  assert.equal(project.cuts.tutorial.backgroundShader.preset, 'radiant-flow-field');
  assert.equal(project.cuts.tutorial.titles[0].style.preset, 'radiant-liquid-gold');
  const file = path.join(directory, 'project', project.exports.tutorial.slice('/media/'.length));
  const pixels = execFileSync('ffmpeg', ['-v','error','-ss','0.5','-i',file,'-frames:v','1','-vf','scale=160:90','-pix_fmt','rgb24','-f','rawvideo','-']);
  const difference = pixels.reduce((sum,value,i) => sum + Math.abs(value - first[i]), 0) / first.length;
  assert.ok(difference < 12, 'Film/export mean RGB error: ' + difference);
});

test('all bundled Radiant programs render a reproducible frame after a seek', {timeout: 240000}, async t => {
  const { page, origin } = await openStudio(t, undefined, { softwareRenderer: false });
  await page.goto(origin);
  const failures = await page.evaluate(async () => {
    const { radiantLibrary, radiantFrame, loadRadiantPreset, releaseRadiant } = await import('/radiant.mjs');
    const ctx = document.createElement('canvas').getContext('2d', {willReadFrequently:true});
    ctx.canvas.width = 120; ctx.canvas.height = 76;
    const pixels = (id, frame) => {
      ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
      ctx.drawImage(radiantFrame(id, frame / 24, 120, 76, 'test'), 0, 0, 120, 76);
      return ctx.getImageData(0, 0, 120, 76).data;
    };
    const failed = [];
    for (const { id } of radiantLibrary) {
      try {
        await loadRadiantPreset(id);
        const direct = pixels(id, 48);
        releaseRadiant();
        for (const frame of [0, 12, 24, 36]) radiantFrame(id, frame / 24, 120, 76, 'test');
        const played = pixels(id, 48);
        const error = played.reduce((sum, channel, i) => sum + Math.abs(channel - direct[i]), 0) / played.length;
        let low = 255, high = 0;
        for (let i = 0; i < played.length; i += 4) { low = Math.min(low, played[i]); high = Math.max(high, played[i]); }
        if (error > .12 || high - low < 3) failed.push({ id, error, contrast: high - low });
      } finally { releaseRadiant(); }
    }
    return failed;
  });
  assert.deepEqual(failures, []);
});

test('timeline zoom anchors the playhead and preserves seek and trim coordinates', { timeout: 60000 }, async t => {
  const { origin, page } = await openStudio(t, { duration, timeline });
  await page.goto(origin);

  const editor = page.getByRole('region', { name: 'Timeline', exact: true });
  const fit = editor.getByRole('button', { name: 'Fit timeline' });
  const zoomIn = editor.getByRole('button', { name: 'Zoom in' });
  const zoomOut = editor.getByRole('button', { name: 'Zoom out' });
  const range = editor.getByRole('slider', { name: 'Playhead' });
  const grid = editor.locator('.timeline-grid');
  const track = editor.locator('.clips');
  const playhead = track.locator('.playhead');
  const clipsLabel = editor.getByText('Clips', { exact: true });
  const fitWidth = (await track.boundingBox()).width;
  const labelX = (await clipsLabel.boundingBox()).x;
  await expect(fit).toBeDisabled();
  const initialRange = await range.boundingBox();
  await page.mouse.click(initialRange.x + initialRange.width * 0.6, initialRange.y + initialRange.height / 2);
  const initialTime = Number(await range.inputValue());
  assert.ok(Math.abs(initialTime - 1.2) < 0.03);
  const initialX = (await playhead.boundingBox()).x;

  await zoomIn.click();
  assert.ok(Math.abs((await track.boundingBox()).width - fitWidth * 2) < 2);
  await expect.poll(async () => grid.evaluate(element => element.scrollLeft)).toBeGreaterThan(0);
  assert.ok(Math.abs((await playhead.boundingBox()).x - initialX) < 2);
  assert.equal((await clipsLabel.boundingBox()).x, labelX);
  await expect(range).toHaveValue(String(initialTime));
  const zoomedRange = await range.boundingBox();
  await page.mouse.click(initialX + 30, zoomedRange.y + zoomedRange.height / 2);
  const soughtTime = Number(await range.inputValue());
  assert.ok(Math.abs(soughtTime - (initialTime + 30 / zoomedRange.width * duration)) < 0.03);

  await zoomIn.click();
  await zoomOut.click();
  assert.ok(Math.abs((await track.boundingBox()).width - fitWidth * 2) < 2);
  await grid.evaluate(element => { element.scrollLeft = element.scrollWidth; });
  const trim = editor.getByRole('slider', { name: 'Duration of clip 2' });
  const edge = await trim.boundingBox();
  const trimPixels = (await track.boundingBox()).width * 0.25 / 2.2;
  await page.mouse.move(edge.x + edge.width / 2, edge.y + edge.height / 2);
  await page.mouse.down();
  await page.mouse.move(edge.x + edge.width / 2 - trimPixels, edge.y + edge.height / 2, { steps: 4 });
  await page.mouse.up();
  await expect(trim).toHaveAttribute('aria-valuenow', '0.75');

  await fit.click();
  await expect(fit).toBeDisabled();
  assert.equal(await grid.evaluate(element => element.scrollLeft), 0);
  assert.ok(Math.abs((await track.boundingBox()).width - fitWidth) < 2);

  await page.setViewportSize({ width: 390, height: 844 });
  const toolbar = editor.locator('.timeline-bar');
  assert.equal(await toolbar.evaluate(element => element.scrollWidth), await toolbar.evaluate(element => element.clientWidth));
  await zoomIn.click();
  await expect.poll(async () => grid.evaluate(element => element.scrollWidth - element.clientWidth)).toBeGreaterThan(0);
});

test('color picker edits hex, swatches, and sliders with one undo step per gesture', { timeout: 35000 }, async t => {
  const { page, origin } = await openStudio(t);
  await page.goto(origin);
  const button = name => page.getByRole('button', { name, exact: true });
  const titleColor = () => fetch(origin + '/api/project').then(r => r.json()).then(p => p.cuts.tutorial.titles?.[0]?.style.color);
  await chooseAction(page, 'Add', 'Title');
  const trigger = button('Fill color');
  await trigger.press('Enter');
  const picker = page.getByRole('dialog', { name: 'Fill color' });
  await expect(picker).toBeVisible();
  await expect(trigger).toHaveAttribute('aria-expanded', 'true');
  await trigger.press('Tab');
  await expect(picker.getByRole('slider', { name: 'Color' })).toBeFocused();
  const hex = picker.getByRole('textbox', { name: 'Hex' });
  await hex.fill('#xyz');
  await expect(hex).toHaveAttribute('aria-invalid', 'true');
  await hex.fill('358');
  await hex.press('Enter');
  await expect.poll(titleColor).toBe('#335588');
  await picker.getByRole('button', { name: 'Cyan' }).click();
  await expect.poll(titleColor).toBe('#22d3ee');

  const pad = await picker.getByRole('slider', { name: 'Color' }).boundingBox();
  assert.ok(pad);
  await page.mouse.move(pad.x + pad.width * .2, pad.y + pad.height * .25);
  await page.mouse.down();
  await page.mouse.move(pad.x + pad.width * .8, pad.y + pad.height * .55, { steps: 6 });
  await page.mouse.up();
  await expect.poll(titleColor).not.toBe('#22d3ee');
  const dragColor = await titleColor();
  await picker.getByRole('slider', { name: 'Hue' }).press('ArrowRight');
  await expect.poll(titleColor).not.toBe(dragColor);
  await page.keyboard.press('Escape');
  await expect(picker).toBeHidden();
  await button('Undo edit').click();
  await expect.poll(titleColor).toBe(dragColor);
  await button('Undo edit').click();
  await expect.poll(titleColor).toBe('#22d3ee');
  await button('Undo edit').click();
  await expect.poll(titleColor).toBe('#335588');
  await button('Redo edit').click();
  await expect.poll(titleColor).toBe('#22d3ee');
});

test('overlapping audio clips stack on separate timeline lanes', async t => {
  const { origin, page } = await openStudio(t, { duration, timeline });
  await page.route('**/api/project', async route => {
    const response = await route.fetch();
    const project = await response.json();
    const asset = 'a'.repeat(64) + '.wav';
    Object.values(project.cuts)[0].audioClips = [
      { id: 'later', name: 'Later.wav', startFrame: 24 },
      { id: 'first', name: 'First.wav', startFrame: 0 },
      { id: 'overlapping', name: 'Overlapping.wav', startFrame: 12 },
    ].map(clip => ({ ...clip, asset, frames: 24, inFrame: 0, outFrame: 24, volume: 1, fadeIn: 0, fadeOut: 0 }));
    await route.fulfill({ response, json: project });
  });
  await page.goto(origin);

  const editor = page.getByRole('region', { name: 'Timeline', exact: true });
  const lanes = editor.locator('.audio-track');
  const audio = file => editor.getByRole('button', { name: 'Select audio: ' + file, exact: true });
  await expect(lanes).toHaveCount(2);
  await expect(lanes.nth(0).getByRole('button')).toHaveText(['First.wav', 'Later.wav']);
  await expect(lanes.nth(1).getByRole('button')).toHaveText('Overlapping.wav');
  const fitWidth = (await audio('First.wav').boundingBox()).width;
  await editor.getByRole('button', { name: 'Zoom in' }).click();
  assert.ok(Math.abs((await audio('First.wav').boundingBox()).width - fitWidth * 2) < 2);
  await audio('Overlapping.wav').click();
  await expect(audio('Overlapping.wav')).toHaveAttribute('aria-pressed', 'true');
  await expect(audio('First.wav')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByRole('heading', { name: 'Audio clip', exact: true })).toBeVisible();
});

test('publish trimmed audio with fades as landscape MP4 and vertical WebM', { timeout: 90000 }, async t => {
  const { page, origin, directory } = await openStudio(t);
  const wav = path.join(directory, 'voice.wav');
  execFileSync('ffmpeg', ['-nostdin', '-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2', wav]);
  await page.goto(origin);
  const button = name => page.getByRole('button', { name, exact: true });
  await chooseAction(page, 'Add', 'Audio');
  await page.getByLabel('Audio file').setInputFiles(wav);
  await button('Insert audio').click();
  await expect(page.getByRole('heading', { name: 'Audio clip' })).toBeVisible();
  for (const [label, value] of [['Source in (s)', '.5'], ['Timeline start (s)', '.25'], ['Fade in (s)', '.25'], ['Fade out (s)', '.25']]) {
    const field = page.getByRole('spinbutton', { name: label });
    await field.fill(value);
    await field.press('Enter');
  }
  await page.getByRole('slider', { name: 'Volume' }).fill('50');
  const state = () => fetch(origin + '/api/project').then(r => r.json());
  await expect.poll(async () => (await state()).cuts.tutorial.audioClips?.[0]?.volume).toBe(.5);
  await page.reload();
  await button('Select audio: voice.wav').click();
  await expect(page.getByRole('slider', { name: 'Volume' })).toHaveValue('50');
  await submitAndWait(page, 'export', 'Export MP4');
  await expect(page.getByRole('link', {name:'Download MP4'})).toBeVisible({timeout:30000});
  const project = await state();
  const file = path.join(directory, 'project', project.exports.tutorial.slice('/media/'.length));
  const pcm = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-map', '0:a:0', '-f', 'f32le', '-ar', '48000', '-ac', '1', 'pipe:1']);
  const samples = new Float32Array(pcm.buffer, pcm.byteOffset, pcm.byteLength / 4);
  function level(start) {
    const slice = samples.subarray(Math.round(start * 48000), Math.round((start + .03) * 48000));
    return Math.sqrt(slice.reduce((sum, value) => sum + value * value, 0) / slice.length);
  }
  const sustained = level(.8);
  assert.ok(sustained > .02 && sustained < .08, 'Audible tone at reduced level');
  assert.ok(level(.1) < .001, 'Silent before the clip');
  assert.ok(level(.27) < sustained * .3, 'Fade-in starts quietly');
  assert.ok(level(1.7) < sustained * .3, 'Fade-out ends quietly');
  await openPublish(page);
  await page.getByRole('button', { name: 'Switch to portrait' }).click();
  await chooseOption(page, 'Export format', 'WebM');
  await submitAndWait(page, 'export', 'Export WebM');
  await expect(page.getByRole('link', {name:'Download WebM'})).toBeVisible({timeout:30000});
  const published = await state();
  const url = published.exports.tutorial;
  assert.match(url, /\.webm$/);
  const response = await fetch(origin + url, { method: 'HEAD' });
  assert.equal(response.headers.get('content-type'), 'video/webm');
  const media = path.join(directory, 'project', url.slice('/media/'.length));
  const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', media]));
  const video = probe.streams.find(stream => stream.codec_type === 'video');
  assert.deepEqual([video.width, video.height, video.codec_name], [720, 1280, 'vp9']);
  assert.equal(probe.streams.find(stream => stream.codec_type === 'audio').codec_name, 'opus');
});

test('named presentations preserve pending edits and can be created, duplicated, renamed and deleted', { timeout: 60000 }, async t => {
  const { origin, page } = await openStudio(t, undefined, { singlePresentation: true });
  page.setDefaultTimeout(15000);
  await page.goto(origin);
  const timelineBar = page.getByRole('region', { name: 'Timeline', exact: true });
  const picker = timelineBar.getByRole('combobox', { name: 'Presentation', exact: true });
  const manage = timelineBar.getByRole('button', { name: 'Manage presentations', exact: true });
  const menu = page.getByRole('menu', { name: 'Presentation actions', exact: true });
  const dialog = page.locator('.presentation-dialog');
  const action = name => menu.getByRole('menuitem', { name, exact: true });
  async function namePresentation(operation, name) {
    await manage.click();
    await action(operation).click();
    const input = dialog.getByRole('textbox', { name: 'Presentation name' });
    await expect(input).toBeFocused();
    await input.fill(name);
    await dialog.getByRole('button', { name: operation + ' presentation', exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(picker).toHaveText(name);
  }
  await expect(picker).toHaveText('Main');
  await expect(picker).toHaveCSS('font-size', '12px');
  await expect(picker).toHaveCSS('font-weight', '640');
  await expect(picker).toHaveCSS('min-height', '26px');
  await picker.click();
  await expect(page.getByRole('option', { name: 'Main', exact: true })).toHaveCSS('font-size', '12px');
  await picker.press('Escape');
  await manage.press('ArrowDown');
  await expect(action('New')).toBeFocused();
  await expect(menu.getByRole('separator')).toBeVisible();
  const menuBounds = await menu.boundingBox();
  const manageBounds = await manage.boundingBox();
  assert.ok(menuBounds.y >= manageBounds.y + manageBounds.height || menuBounds.y + menuBounds.height <= manageBounds.y);
  assert.ok(manageBounds.x >= menuBounds.x && manageBounds.x < menuBounds.x + menuBounds.width);
  await expect(dialog).toBeHidden();
  await page.keyboard.press('End');
  await expect(action('Delete')).toBeFocused();
  await expect(action('Delete')).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(manage).toBeFocused();
  await manage.click();
  await expect(menu).toBeVisible();
  await page.getByRole('heading', { name: 'Timeline', exact: true }).click();
  await expect(menu).toBeHidden();
  await expect(page.locator('.title-track')).toHaveCount(0);
  await expect(page.locator('.effect-track')).toHaveCount(0);
  await chooseAction(page, 'Add', 'Title');
  await expect(page.locator('.title-track')).toHaveCount(1);
  await page.getByLabel('Title text', { exact: true }).fill('Pending edit');
  await namePresentation('Duplicate', 'Client copy');
  await expect(page.getByRole('button', { name: 'Select title: Pending edit' })).toBeVisible();
  await namePresentation('Rename', 'Client review');
  await namePresentation('New', 'Alternative');
  await expect(page.locator('.title-track')).toHaveCount(0);
  await selectPresentation(page, 'Client review');
  await expect(page.getByRole('button', { name: 'Select title: Pending edit' })).toBeVisible();
  await manage.click();
  await action('Delete').click();
  const confirmation = page.getByRole('alertdialog', { name: 'Delete presentation?' });
  await confirmation.getByRole('button', { name: 'Cancel' }).click();
  await expect(picker).toHaveText('Client review');
  await expect(manage).toBeFocused();
  await manage.click();
  await action('Delete').click();
  await confirmation.getByRole('button', { name: 'Delete presentation' }).click();
  await expect(dialog).toBeHidden();
  await expect(picker).toHaveText('Main');
  const project = await (await page.request.get(origin + '/api/project')).json();
  assert.deepEqual(Object.values(project.cuts).map(cut => cut.title), ['Main', 'Alternative']);
});

async function openElementStudio(t, extraMarkup = '') {
  const directory = await mkdtemp(path.join(tmpdir(), 'studio-element-editor-'));
  const cleanup = [() => rm(directory, { recursive: true, force: true })];
  t.after(async () => {
    for (const dispose of cleanup.reverse()) await dispose();
  });
  const stage = path.join(directory, 'stage');
  const take = path.join(directory, 'take');
  const storyboard = path.join(directory, 'script.json');
  await mkdir(stage);
  await Promise.all([
    writeFile(path.join(stage, 'index.html'), `<!doctype html>
      <style>body{display:grid;place-items:center;min-height:100vh;margin:0} button{padding:20px 60px}</style>
      <button data-studio-element="review" data-studio-label="Review changes">Review changes</button>${extraMarkup}`),
    writeFile(storyboard, JSON.stringify({
      version: 1, title: 'Review changes', viewport: { width: 640, height: 360 }, start: '/',
      ready: { role: 'button', name: 'Review changes' },
      clips: [{ id: 'review', action: 'expectText', text: 'Review changes', hold: 1700 }],
    })),
  ]);
  execFileSync(process.execPath, ['scripts/record.mjs', storyboard, take], {
    cwd: root, env: { ...process.env, STUDIO_STAGE_DIR: stage, STUDIO_CAPTURE_MODE: 'dom' }, timeout: 20000,
  });
  const origin = await startAuthor(path.join(directory, 'project'), take, dispose => cleanup.push(dispose));
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  cleanup.push(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(10000);
  page.setDefaultNavigationTimeout(30000);
  await page.goto(origin);
  await page.waitForLoadState('networkidle');
  return { page, origin };
}

test('pick a captured element and edit its clip animation with timeline history', { timeout: 50000 }, async t => {
  const { page, origin } = await openElementStudio(t);
  const { capture } = await (await page.request.get(origin + '/api/project')).json();
  const firstFrame = capture.timeline[0].elements[0].firstFrame ?? 0;
  const seconds = frame => String(Number((frame / 24).toFixed(3)));
  const initialTime = seconds(firstFrame);
  const movedTime = seconds(firstFrame + 1);
  await page.getByRole('button', { name: 'Pick element', exact: true }).click();
  await page.getByRole('button', { name: 'Select Review changes', exact: true }).click();
  await expect(page.getByRole('combobox', { name: 'Captured element' })).toHaveText('Review changes');
  await page.getByRole('button', { name: 'Add animation' }).click();
  await page.getByRole('combobox', { name: 'Animation preset' }).click();
  await page.getByRole('option', { name: 'Pulse', exact: true }).click();

  const animation = page.getByRole('button', { name: 'Pulse on Review changes', exact: true });
  await expect(animation).toBeVisible();
  const start = page.getByRole('spinbutton', { name: 'Start in clip (s)', exact: true });
  await expect(start).toHaveValue(initialTime);
  await animation.press('ArrowRight');
  await expect(start).toHaveValue(movedTime);
  await page.getByRole('button', { name: 'Undo edit' }).click();
  await expect(start).toHaveValue(initialTime);
  await page.getByRole('button', { name: 'Redo edit' }).click();
  await expect(start).toHaveValue(movedTime);

  const bar = await animation.boundingBox();
  await page.mouse.move(bar.x + bar.width / 2, bar.y + bar.height / 2);
  await page.mouse.down();
  await page.mouse.move(bar.x + bar.width / 2 + 70, bar.y + bar.height / 2, { steps: 4 });
  await page.mouse.up();
  await expect(start).not.toHaveValue(movedTime);
  await page.getByRole('button', { name: 'Undo edit' }).click();
  await expect(start).toHaveValue(movedTime);

  const duration = page.getByRole('spinbutton', { name: 'Duration (s)', exact: true });
  await duration.fill('0.5');
  await duration.press('Enter');
  await saveProject(page);
  await page.reload();
  await animation.click();
  await expect(start).toHaveValue(movedTime);
  await expect(duration).toHaveValue('0.5');
  await page.getByRole('button', { name: 'Remove animation' }).click();
  await expect(animation).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo edit' }).click();
  await expect(animation).toBeVisible();
});

test('Stage clips alpha-silhouette cast shadows to the recording plane', async t => {
  const { page, origin } = await openStudio(t);
  await page.goto(origin);
  const samples = await page.evaluate(async () => {
    const { renderStage, cameraGeometry, WIDTH, HEIGHT } = await import('/stage-renderer.mjs');
    const { elementShadow } = await import('/element-depth.mjs');
    const capture = { width: 640, height: 360 };
    const shot = { zoom: 1, focusX: .5, focusY: .5, tiltX: 0, tiltY: 0 };
    const cut = { cameraStyle: 'flat' };
    const geometry = cameraGeometry(capture, cut, shot);
    const project = ([x, y, z]) => [500 + x * 150, 300 - y * 120 - z * 170];
    const theme = { scheme: 'light', panel: '#ddd', canvas: '#eee', input: '#fff', border: '#ccc', textMuted: '#666' };
    const canvas = (width, height) => Object.assign(document.createElement('canvas'), { width, height });
    const plate = canvas(capture.width, capture.height);
    plate.getContext('2d').fillStyle = '#fff';
    plate.getContext('2d').fillRect(0, 0, plate.width, plate.height);
    const panel = canvas(210, 170);
    const ink = panel.getContext('2d');
    ink.fillStyle = '#ff00f5';
    ink.fillRect(0, 0, panel.width, panel.height);
    ink.clearRect(55, 45, 100, 80);
    const edge = canvas(65, 110);
    edge.getContext('2d').fillRect(0, 0, edge.width, edge.height);
    const layers = [
      { target: 'panel', bounds: { x: 120, y: 170, width: 210, height: 170 }, image: panel },
      { target: 'edge', bounds: { x: 575, y: 210, width: 65, height: 110 }, image: edge },
    ];
    const draw = depth => {
      const ctx = canvas(WIDTH, HEIGHT).getContext('2d');
      renderStage(ctx, plate, capture, shot, 0, project, geometry, theme, layers,
        new Map(depth ? layers.map(layer => [layer.target, depth]) : []));
      return (x, y) => {
        const [px, py] = project(geometry.plane.point(x / capture.width, y / capture.height));
        return ctx.getImageData(Math.round(px), Math.round(py), 1, 1).data[1];
      };
    };
    const ground = draw(0);
    const halfway = draw(.5);
    const shaded = draw(1);
    const shadow = elementShadow(1);
    const dx = shadow.x * capture.height;
    const dy = shadow.y * capture.height;
    const darkening = (x, y) => ground(x, y) - shaded(x, y);
    return {
      opaque: darkening(145 + dx, 195 + dy),
      hole: darkening(220 + dx, 255 + dy),
      insideEdge: darkening(634, 280 + dy),
      travel: halfway(634, 356) - shaded(634, 356),
      outsideEdge: darkening(647, 280 + dy),
    };
  });
  assert.ok(samples.opaque > 15, JSON.stringify(samples));
  assert.ok(samples.hole < 5, JSON.stringify(samples));
  assert.ok(samples.insideEdge > 15, JSON.stringify(samples));
  assert.ok(samples.travel > 15, JSON.stringify(samples));
  assert.equal(samples.outsideEdge, 0, JSON.stringify(samples));
});

test('explode selected Stage layers and edit their depth, order and timing', { timeout: 50000 }, async t => {
  const { page, origin } = await openElementStudio(t,
    '<button data-studio-element="checklist" data-studio-label="Checklist" style="background:#ff00f5">Checklist</button>');
  const raisedPixels = () => page.locator('#stage-pane canvas').evaluate(canvas => {
    const { width, height } = canvas;
    const pixels = canvas.getContext('2d').getImageData(0, 0, width, height).data;
    let count = 0;
    let rowSum = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i] > 220 && pixels[i + 1] < 55 && pixels[i + 2] > 200) {
        count++;
        rowSum += Math.floor(i / 4 / width);
      }
    }
    return { width, count, y: count ? rowSum / count : 0 };
  });
  await expect.poll(async () => (await raisedPixels()).count).toBeGreaterThan(30);
  const ground = await raisedPixels();
  await page.getByRole('button', { name: 'Stage', exact: true }).click();
  await expect.poll(async () => (await raisedPixels()).width).toBeGreaterThan(ground.width + 100);
  await expect.poll(async () => (await raisedPixels()).count).toBeGreaterThan(30);
  const stageGround = await raisedPixels();
  await page.getByRole('button', { name: 'Split', exact: true }).click();
  await page.getByRole('slider', { name: 'Zoom', exact: true }).press('End');
  await page.getByRole('button', { name: 'Pick element', exact: true }).click();
  await page.getByRole('button', { name: 'Select Review changes', exact: true }).click();
  await page.getByRole('button', { name: 'Select Checklist', exact: true }).click({ modifiers: ['Shift'] });
  const replay = page.waitForResponse(response => response.url().endsWith('/api/replay-frame') &&
    response.ok() && response.headers()['content-type']?.startsWith('application/json'));
  await page.getByRole('button', { name: 'Explode', exact: true }).click();
  assert.ok((await (await replay).json()).stageData, 'A cropped Film shot includes the full Stage replay underlay.');
  await expect.poll(async () => {
    const raised = await raisedPixels();
    return raised.count > 30 && raised.y < ground.y - 2;
  }).toBe(true);
  await page.getByRole('button', { name: 'Stage', exact: true }).click();
  await expect.poll(async () => {
    const raised = await raisedPixels();
    return raised.count > 30 && raised.y < stageGround.y - 2;
  }).toBe(true);

  const elevated = await raisedPixels();
  const angle = page.getByRole('combobox', { name: 'Stage angle' });
  await angle.click();
  await page.getByRole('option', { name: 'Front', exact: true }).click();
  await expect.poll(async () => {
    const changed = await raisedPixels();
    return changed.count > 30 && Math.abs(changed.y - elevated.y) > 2;
  }).toBe(true);
  await angle.click();
  await page.getByRole('option', { name: 'Perspective', exact: true }).click();

  await page.getByRole('button', { name: 'Split', exact: true }).click();
  const order = page.getByRole('list', { name: 'Layer order' });
  await expect(order.getByRole('listitem')).toHaveText(['Review changes', 'Checklist']);
  await order.getByRole('button', { name: 'Move Checklist up' }).click();
  await expect(order.getByRole('listitem')).toHaveText(['Checklist', 'Review changes']);

  const spacing = page.getByRole('slider', { name: 'Layer spacing', exact: true });
  const handle = page.getByRole('slider', { name: 'Z: layer spacing', exact: true });
  await expect(spacing).toHaveValue('0.5');
  const outline = page.getByRole('button', { name: 'Select Review changes', exact: true });
  const points = await outline.getAttribute('points');
  await handle.press('ArrowUp');
  await expect(spacing).toHaveValue('0.55');
  await expect(outline).not.toHaveAttribute('points', points);
  const laidOut = await raisedPixels();
  const end = await handle.locator('circle').boundingBox();
  let unblockReplay;
  const delayed = new Promise(resolve => { unblockReplay = resolve; });
  const replayRoute = '**/api/replay-frame';
  await page.route(replayRoute, async route => {
    await delayed;
    await route.continue().catch(() => {});
  });
  try {
    await page.mouse.move(end.x + end.width / 2, end.y + end.height / 2);
    await page.mouse.down();
    await page.mouse.move(end.x + end.width / 2, end.y + end.height / 2 - 20, { steps: 4 });
    await page.mouse.up();
    await expect(spacing).not.toHaveValue('0.55');
    await expect.poll(async () => {
      const lifted = await raisedPixels();
      return lifted.count > 30 && lifted.y < laidOut.y - 1;
    }).toBe(true);
  } finally {
    unblockReplay();
    await page.unroute(replayRoute);
  }
  await page.getByRole('button', { name: 'Undo edit' }).click();
  await expect(spacing).toHaveValue('0.55');

  const liftTime = page.getByRole('spinbutton', { name: 'Lift time (s)', exact: true });
  const holdTime = page.getByRole('spinbutton', { name: 'Hold time (s)', exact: true });
  const durationTime = page.getByRole('spinbutton', { name: 'Duration (s)', exact: true });
  const returnTime = page.getByRole('spinbutton', { name: 'Return time (s)', exact: true });
  const getFrames = async field => Math.round(Number(await field.inputValue()) * 24);
  const initialDuration = await getFrames(durationTime);
  const returnFrames = await getFrames(returnTime);
  await liftTime.fill('0.125');
  await liftTime.press('Enter');
  await expect.poll(() => getFrames(holdTime)).toBe(initialDuration - 3 - returnFrames);
  await holdTime.fill('0.5');
  await holdTime.press('Enter');
  const expectedDuration = 3 + 12 + returnFrames;
  await expect.poll(() => getFrames(durationTime)).toBe(expectedDuration);
  const bar = page.getByRole('button', { name: 'Explode on Checklist, Review changes', exact: true });
  const start = page.getByRole('spinbutton', { name: 'Start in clip (s)', exact: true });
  const expectedStart = Math.round(Number(await start.inputValue()) * 24) + 1;
  await bar.press('ArrowRight');
  await saveProject(page);
  const saved = await (await page.request.get(origin + '/api/project')).json();
  const [explosion] = Object.values(saved.cuts)[0].shots[0].elementAnimations;
  assert.equal(explosion.preset, 'explode');
  assert.deepEqual(explosion.targets, ['checklist', 'review']);
  assert.equal(explosion.depth, .55);
  assert.equal(explosion.startFrame, expectedStart);
  assert.equal(explosion.liftFrames, 3);
  assert.equal(explosion.returnFrames, returnFrames);
  assert.equal(explosion.durationFrames, expectedDuration);

  await page.getByRole('button', { name: 'Lift', exact: true }).click();
  await expect(page.getByRole('slider', { name: 'Z: lift height', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Lift on Checklist, Review changes', exact: true })).toBeVisible();
});

test('element controls use the sampled frames of subframe clips', { timeout: 50000 }, async t => {
  const { page, origin } = await openElementStudio(t);
  const project = await (await page.request.get(origin + '/api/project')).json();
  const [recorded] = project.capture.timeline;
  const [element] = recorded.elements;
  const elements = [{ ...element, firstFrame: 0, lastFrame: 0 }];
  const animation = { id: 'one-frame-animation', target: element.id, preset: 'pulse', startFrame: 0, durationFrames: 1 };
  project.capture.timeline = [
    { ...recorded, id: 'first', start: 0, end: .020, actionAt: 0, elements },
    { ...recorded, id: 'empty', start: .020, end: .035, actionAt: .020, elements },
    { ...recorded, id: 'one-frame', start: .035, end: .045, actionAt: .035, elements },
    { ...recorded, start: .045, actionAt: .045 },
  ];
  for (const cut of Object.values(project.cuts)) {
    const [shot] = cut.shots;
    cut.shots = [
      { ...shot, beatId: 'first' },
      { ...shot, beatId: 'empty' },
      { ...shot, beatId: 'one-frame', elementAnimations: [animation] },
      shot,
    ];
  }
  await page.route('**/api/project', route => route.fulfill({ json: project }));
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.reload();
  await page.waitForLoadState('networkidle');
  assert.deepEqual(pageErrors, []);
  await page.getByRole('button', { name: 'Jump to clip 2', exact: true }).press('Enter');
  await expect(page.getByRole('button', { name: 'Pick element', exact: true })).toHaveCount(0);
  await page.getByRole('combobox', { name: 'Captured element' }).click();
  await page.getByRole('option', { name: 'Review changes', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Add animation' })).toBeDisabled();

  const bar = page.getByRole('button', { name: 'Pulse on Review changes', exact: true });
  await bar.click();
  await expect(page.locator('.transport-time span').first()).toHaveText('00:00.041');
  await expect(page.getByRole('spinbutton', { name: 'Start in clip (s)' })).toHaveValue('0');
  await expect(page.getByRole('spinbutton', { name: 'Duration (s)' })).toHaveValue('0.042');
});

test('a stdio agent previews and edits the open project and Studio undoes the batch', async t => {
  const { page, origin } = await openElementStudio(t);
  const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
  const { StdioClientTransport } = await import('@modelcontextprotocol/sdk/client/stdio.js');
  const client = new Client({ name: 'studio-integration-test', version: '1' });
  await client.connect(new StdioClientTransport({
    command: process.execPath, args: [path.join(root, 'scripts/element-mcp.mjs'), origin],
  }));
  t.after(() => client.close());
  const call = (name, args) => client.callTool({ name, arguments: args });
  const result = await call('inspect_clip', { clip: 'review', query: 'Review changes' });
  const { clips, cut, revision } = JSON.parse(result.content[0].text);
  assert.deepEqual(clips[0].elements.map(item => item.id), ['review']);
  const edits = [{ cut, clip: 'review', upsert: [
    { id: 'appear', target: 'review', preset: 'fade-in', startFrame: 0, durationFrames: 8 },
    { id: 'emphasis', target: 'review', preset: 'pulse', startFrame: 12, durationFrames: 8 },
  ] }];
  const preview = await call('preview_frames', { cut, clip: 'review', frames: [0, 4], edits });
  const samples = preview.content.filter(item => item.type === 'image');
  assert.equal(samples.length, 2);
  assert.notEqual(samples[0].data, samples[1].data);
  await expect(page.getByRole('button', { name: 'Undo edit' })).toBeDisabled();
  const args = { expectedRevision: revision, edits };
  assert.deepEqual(JSON.parse((await call('apply_edits', args)).content[0].text).changedCuts, [cut]);
  assert.deepEqual(JSON.parse((await call('apply_edits', args)).content[0].text).changedCuts, []);
  const saved = async () => {
    const project = await (await page.request.get(origin + '/api/project')).json();
    return project.cuts[cut].shots[0].elementAnimations ?? [];
  };
  await expect.poll(saved).toEqual(edits[0].upsert);
  await page.getByRole('button', { name: 'Undo edit' }).click();
  await expect.poll(saved).toEqual([]);
  await page.getByRole('button', { name: 'Redo edit' }).click();
  await expect.poll(saved).toEqual(edits[0].upsert);
});

test('Film playback holds its clock and audio while replay frames buffer', { timeout: 50000 }, async t => {
  const { page, origin } = await openElementStudio(t);
  const asset = 'a'.repeat(64) + '.wav';
  const wav = execFileSync('ffmpeg', ['-nostdin', '-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2',
    '-f', 'wav', '-acodec', 'pcm_s16le', 'pipe:1']);
  await page.route('**/api/project', async route => {
    const response = await route.fetch();
    const project = await response.json();
    const cut = Object.values(project.cuts)[0];
    cut.shots[0].elementAnimations = [{ id: 'appear', target: 'review', preset: 'fade-in', startFrame: 1, durationFrames: 2 }];
    cut.audioClips = [
      { id: 'voice', name: 'Voice.wav', asset, frames: 48, startFrame: 0, inFrame: 0, outFrame: 48, volume: 1, fadeIn: 0, fadeOut: 0 },
    ];
    await route.fulfill({ response, json: project });
  });
  await page.route('**/media/audio/' + asset, route => route.fulfill({ contentType: 'audio/wav', body: wav }));
  let allowInitial, allowLater;
  const initial = new Promise(resolve => { allowInitial = resolve; });
  const later = new Promise(resolve => { allowLater = resolve; });
  t.after(() => { allowInitial(); allowLater(); });
  await page.route('**/api/replay-frame', async route => {
    const { frame } = route.request().postDataJSON();
    if (frame === 0) await initial;
    if (frame === 5) await later;
    await route.continue();
  });
  await page.addInitScript(() => {
    window.filmFrames = [];
    window.audioEvents = [];
    const draw = CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage = function (...args) {
      if (this.canvas.matches('#film-pane > canvas')) {
        const playhead = document.querySelector('[aria-label="Playhead"]');
        if (playhead) window.filmFrames.push(Math.round(Number(playhead.value) * 24));
      }
      return draw.apply(this, args);
    };
    const start = AudioBufferSourceNode.prototype.start;
    const stop = AudioBufferSourceNode.prototype.stop;
    AudioBufferSourceNode.prototype.start = function (when, offset, duration) {
      window.audioEvents.push({ offset });
      return start.call(this, when, offset, duration);
    };
    AudioBufferSourceNode.prototype.stop = function (...args) {
      window.audioEvents.push({ stop: true });
      return stop.apply(this, args);
    };
  });

  await page.goto(origin);
  await page.getByRole('button', { name: 'Film', exact: true }).click();
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  const buffering = page.getByText('Buffering Film', { exact: false });
  const playhead = page.getByRole('slider', { name: 'Playhead' });
  await expect(buffering).toBeVisible();
  await sleep(250);
  await expect(playhead).toHaveValue('0');
  assert.deepEqual(await page.evaluate(() => window.audioEvents), []);
  allowInitial();

  await expect.poll(() => page.evaluate(() => window.filmFrames.includes(4))).toBe(true);
  await expect(buffering).toBeVisible();
  const before = await playhead.inputValue();
  const bufferedAudio = await page.evaluate(() => window.audioEvents);
  assert.ok(bufferedAudio.some(event => event.offset !== undefined));
  assert.equal(bufferedAudio.at(-1).stop, true);
  await sleep(150);
  await expect(playhead).toHaveValue(before);
  assert.deepEqual(await page.evaluate(() => window.audioEvents), bufferedAudio);

  allowLater();
  await expect.poll(() => page.evaluate(() => window.filmFrames.includes(6))).toBe(true);
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  const frames = await page.evaluate(() => [...new Set(window.filmFrames)]);
  assert.deepEqual(frames.slice(0, 7), [0, 1, 2, 3, 4, 5, 6], 'each Film frame commits in order even when rendering stalls');
  const offsets = await page.evaluate(() => window.audioEvents.filter(event => !event.stop).map(event => event.offset));
  assert.ok(offsets.some(offset => offset >= 4 / 24 && offset < 6 / 24), 'audio resumes near the buffered picture');
});

test('an embedded host must opt in to named element preview and editing', { timeout: 50000 }, async t => {
  const { page, origin } = await openElementStudio(t);
  await page.route('**/api/project', async route => {
    const response = await route.fetch();
    const project = await response.json();
    Object.values(project.cuts)[0].shots[0].elementAnimations = [
      { id: 'appear', target: 'review', preset: 'fade-in', startFrame: 0, durationFrames: 8 },
    ];
    await route.fulfill({ response, json: project });
  });
  let replayRequests = 0;
  await page.route('**/api/replay-frame', route => {
    replayRequests++;
    return route.abort();
  });
  await page.addInitScript(() => { window.studioHost = { embedded: true }; });
  await page.goto(origin);
  await page.evaluate(async () => {
    const { mountStudio } = await import('/main.jsx');
    mountStudio(document.querySelector('#root'));
  });
  await page.getByRole('button', { name: 'Film', exact: true }).click();
  await expect(page.getByText('Named element animations are unavailable in preview.', { exact: false })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Pick element', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Fade in on Review changes', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect.poll(async () => Number(await page.getByRole('slider', { name: 'Playhead' }).inputValue())).toBeGreaterThan(.1);
  assert.equal(replayRequests, 0);
});

test('projection surface can be authored with an imported video and no recorded take', async t => {
  const { page, origin, directory } = await openStudio(t, null, { singlePresentation: true });
  page.setDefaultTimeout(15000);
  const video = path.join(directory, 'projection.mp4');
  execFileSync('ffmpeg', ['-loglevel', 'error', '-f', 'lavfi', '-i', 'color=red:s=256x144:r=24:d=2',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', video]);
  await page.goto(origin);
  await expect(page.getByText('Surfaces', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Video', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Add video' });
  await dialog.locator('input[type=file]').setInputFiles(video);
  await dialog.getByRole('radio', { name: 'New projection surface' }).check();
  await dialog.getByRole('button', { name: 'Attach video' }).click();
  const inspector = page.getByRole('complementary', { name: 'Projection surface inspector' });
  await expect(inspector.getByRole('combobox', { name: 'Source type' })).toHaveText('Imported video');
  await expect(page.getByText('Surfaces', { exact: true })).toBeVisible();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Timeline' }).getByText('Clips', { exact: true })).toBeVisible();
  await expect(page.locator('.clip-group')).toHaveCount(0);
  const surface = page.getByRole('button', { name: 'Select or move projection.mp4' });
  await expect(surface).toBeVisible();
  await expect.poll(() => page.locator('#film-pane canvas').evaluate(canvas => {
    const [red, green] = canvas.getContext('2d').getImageData(canvas.width / 2, canvas.height / 2, 1, 1).data;
    return red - green;
  })).toBeGreaterThan(80);
  await expect.poll(() => page.locator('#stage-pane canvas').evaluate(canvas => {
    const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    let redPixels = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i] - pixels[i + 1] > 80) redPixels++;
    }
    return redPixels;
  })).toBeGreaterThan(100);
  const moveStart = await surface.boundingBox();
  await page.mouse.move(moveStart.x + moveStart.width / 2, moveStart.y + moveStart.height / 2);
  await page.mouse.down();
  await page.mouse.move(moveStart.x + moveStart.width / 2 + 25, moveStart.y + moveStart.height / 2 + 8, { steps: 4 });
  await page.mouse.up();
  await expect(inspector.getByLabel('Position X')).not.toHaveValue('0.5');
  const depth = page.getByRole('button', { name: 'Move projection on Z' });
  const depthStart = await depth.boundingBox();
  await page.mouse.move(depthStart.x + depthStart.width / 2, depthStart.y + depthStart.height / 2);
  await page.mouse.down();
  await page.mouse.move(depthStart.x + depthStart.width / 2, depthStart.y + depthStart.height / 2 - 16, { steps: 4 });
  await page.mouse.up();
  const depthValue = inspector.getByRole('spinbutton', { name: 'Depth', exact: true });
  await expect(depthValue).not.toHaveValue('0');
  const rotate = page.getByRole('button', { name: 'Rotate projection around Z' });
  await rotate.focus();
  await rotate.press('ArrowRight');
  await expect(inspector.getByRole('spinbutton', { name: 'Rotation Z' })).toHaveValue('1');
  const corner = page.getByRole('button', { name: 'Adjust projection corner 1' });
  await corner.focus();
  await corner.press('ArrowRight');
  await inspector.getByRole('button', { name: 'Four-corner adjustment' }).click();
  await expect(inspector.getByLabel('Corner 1 X')).toHaveValue('0.01');
  await inspector.getByRole('button', { name: 'Add keyframe at playhead' }).click();
  await expect(inspector.getByRole('button', { name: 'Remove keyframe at playhead' })).toBeVisible();
  await inspector.getByRole('button', { name: 'Add focus key at playhead' }).click();
  await expect(inspector.getByRole('button', { name: 'Remove focus key at playhead' })).toBeVisible();
  await expect.poll(async () => {
    const project = await (await page.request.get(origin + '/api/project')).json();
    const cut = Object.values(project.cuts)[0];
    return { surface: cut.projectionSurfaces?.[0], camera: cut.projectionCamera };
  }, { timeout: 15000 }).toMatchObject({
    surface: {
      source: { type: 'video', video: { name: 'projection.mp4' } },
      cornerPin: [[.01, 0], [1, 0], [1, 1], [0, 1]],
      keyframes: [{ frame: 0, rotationZ: 1 }],
      z: expect.any(Number),
    },
    camera: { focusKeys: [{ frame: 0 }] },
  });

  const setups = inspector.getByRole('button', { name: 'Surface setups', exact: true });
  await setups.click();
  const setupName = inspector.getByRole('textbox', { name: 'Surface setup name' });
  await setupName.fill('Angled plate');
  await setupName.press('Enter');
  await expect(inspector.getByRole('combobox', { name: 'Apply surface setup' })).toHaveText('Angled plate');

  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Projection surface', exact: true }).click();
  await expect(dialog.getByRole('radio', { name: 'New projection surface' })).toBeChecked();
  await dialog.locator('input[type=file]').setInputFiles(video);
  await dialog.getByRole('button', { name: 'Attach video' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText('Surfaces 2', { exact: true })).toBeVisible();
  await expect(inspector.getByRole('spinbutton', { name: 'Rotation Z' })).toHaveValue('0');
  await inspector.getByRole('combobox', { name: 'Apply surface setup' }).click();
  await page.getByRole('option', { name: 'Angled plate' }).click();
  await expect(inspector.getByRole('spinbutton', { name: 'Rotation Z' })).toHaveValue('1');
  await expect(inspector.getByRole('spinbutton', { name: 'Depth', exact: true })).not.toHaveValue('0');
  await expect(inspector.getByRole('combobox', { name: 'Source type' })).toHaveText('Imported video');
});
