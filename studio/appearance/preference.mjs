// SPDX-License-Identifier: MIT
import { themes as builtInThemes } from './catalog.mjs';
import { readThemePack, packThemes } from './theme-packs.mjs';

const packsKey = 'cobalt-studio-theme-packs';
function readPacks() {
  try {
    return JSON.parse(localStorage.getItem(packsKey) ?? '[]').map(readThemePack);
  } catch { return []; }
}
let themes = [...builtInThemes, ...readPacks().flatMap(packThemes)];
const storageKey = 'cobalt-studio-theme';
const system = window.matchMedia('(prefers-color-scheme: dark)');
const listeners = new Set();
const get = (id, scheme) => themes.find(t => t.id === id && t.scheme === scheme)
  ?? themes.find(t => t.id === 'cobalt-' + scheme);

function read() {
  let saved;
  try {
    const raw = localStorage.getItem(storageKey);
    saved = raw === 'dark' || raw === 'light' ? { mode: raw } : JSON.parse(raw);
  } catch { /* Start in system mode when storage is unavailable or malformed. */ }
  return {
    mode: ['dark', 'light'].includes(saved?.mode) ? saved.mode : 'system',
    light: get(saved?.light, 'light').id,
    dark: get(saved?.dark, 'dark').id,
  };
}

function buttonText(color) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16) / 255)
    .map(c => c <= .03928 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4);
  return .2126 * r + .7152 * g + .0722 * b > .17913 ? '#000000' : '#FFFFFF';
}

let state;
function apply(preference) {
  const systemScheme = system.matches ? 'dark' : 'light';
  const scheme = preference.mode === 'system' ? systemScheme : preference.mode;
  const theme = get(preference[scheme], scheme);
  const root = document.documentElement;
  root.dataset.theme = scheme;
  root.dataset.themeId = theme.id;
  for (const role of ['canvas','panel','input','border','text','textMuted','textBright','accent']) {
    const name = role.replace(/[A-Z]/g, c => '-' + c.toLowerCase());
    root.style.setProperty('--color-' + name, theme[role]);
  }
  for (const [role, token] of [['hover', '--color-hover'], ['accentDim', '--color-accent-dim']]) {
    if (theme[role]) root.style.setProperty(token, theme[role]);
    else root.style.removeProperty(token);
  }
  root.style.setProperty('--color-accent-contrast', theme.accentContrast ?? buttonText(theme.accent));
  state = { preference, theme, themes, systemScheme };
  for (const notify of listeners) notify();
}

function save(preference) {
  try { localStorage.setItem(storageKey, JSON.stringify(preference)); } catch { /* Session-only. */ }
  apply(preference);
}
export function setMode(mode) { save({ ...state.preference, mode }); }
export function selectTheme(theme) {
  const keepSystem = state.preference.mode === 'system' && theme.scheme === state.systemScheme;
  save({ ...state.preference, mode: keepSystem ? 'system' : theme.scheme, [theme.scheme]: theme.id });
}
export async function installThemePack(file) {
  if (file.size > 1024 * 1024) throw new Error('Choose a theme pack smaller than 1 MiB.');
  let value;
  try { value = JSON.parse(await file.text()); } catch { throw new Error('The selected file is not valid JSON.'); }
  const pack = readThemePack(value);
  const packs = [...readPacks().filter(prior => prior.id !== pack.id), pack];
  try { localStorage.setItem(packsKey, JSON.stringify(packs)); }
  catch { throw new Error('This browser could not save the theme pack.'); }
  themes = [...builtInThemes, ...packs.flatMap(packThemes)];
  const installed = packThemes(pack);
  const selected = installed.find(item => item.id === state.theme.id)
    ?? installed.find(item => item.scheme === state.theme.scheme) ?? installed[0];
  selectTheme(selected);
}
export function subscribe(notify) { listeners.add(notify); return () => listeners.delete(notify); }
export function snapshot() { return state; }

apply(read());
system.addEventListener('change', () => apply(state.preference));
window.addEventListener('storage', event => {
  if (event.key === packsKey || event.key === null) themes = [...builtInThemes, ...readPacks().flatMap(packThemes)];
  if ([storageKey, packsKey, null].includes(event.key)) apply(read());
});
