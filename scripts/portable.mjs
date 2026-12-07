// SPDX-License-Identifier: MIT
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL("../", import.meta.url));
process.chdir(root);
if (!process.env.CHROMIUM_PATH) {
  const localChromes = [
    '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    path.join(homedir(), 'Applications/Google Chrome.app/Contents/MacOS/Google Chrome'),
    ...[process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA]
      .filter(Boolean)
      .map(directory => path.join(directory, 'Google/Chrome/Application/chrome.exe')),
  ];
  const chrome = localChromes.find(file => path.isAbsolute(file) && existsSync(file));
  if (chrome) process.env.CHROMIUM_PATH = chrome;
}
const [command, ...args] = process.argv.slice(2);
const entries = { studio: './author.mjs', record: './record.mjs', headless: './headless.mjs' };
if (!Object.hasOwn(entries, command)) throw new Error('Choose studio, record or headless.');
if (command === 'studio' && !args.some(arg => arg === '--project' || arg.startsWith('--project='))) args.push('--project', 'project');
if (existsSync(path.join(root, 'stage/index.html'))) process.env.STUDIO_STAGE_DIR = path.join(root, 'stage');
if (existsSync(path.join(root, 'library/samples.json'))) {
  process.env.STUDIO_LIBRARY_DIR = path.join(root, 'library');
  process.env.STUDIO_DEFAULT_SCRIPT = path.join(root, 'library/starter.json');
}
const entry = new URL(entries[command], import.meta.url);
process.argv = [process.execPath, fileURLToPath(entry), ...args];
await import(entry);
