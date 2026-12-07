// SPDX-License-Identifier: MIT
// Studio uses the UI palette from Cobalt's portable v1 packs. Syntax rules belong to the code editor.
const identifier = /^[a-z0-9][a-z0-9._-]{0,95}$/;
const color = /^#[0-9a-f]{6}(?:[0-9a-f]{2})?$/i;
const roles = ['canvas', 'panel', 'input', 'border', 'text', 'textMuted', 'textBright', 'accent', 'warning',
  'accentContrast', 'accentDim', 'hover'];
const name = value => typeof value === 'string' && value.trim() && value.length <= 128;
const id = value => typeof value === 'string' && identifier.test(value);

export function readThemePack(pack) {
  if (pack?.version !== 1 || !id(pack.id) || !name(pack.name) || !Array.isArray(pack.themes)
      || !pack.themes.length || pack.themes.length > 8) throw new Error('Choose a Cobalt theme pack (.json, version 1).');
  const keys = new Set();
  return { version: 1, id: pack.id, name: pack.name, themes: pack.themes.map(theme => {
    if (!id(theme?.key) || keys.has(theme.key) || !name(theme.name) || !['light', 'dark'].includes(theme.scheme)
        || !roles.every(role => typeof theme.ui?.[role] === 'string' && color.test(theme.ui[role])))
      throw new Error('The theme pack contains an invalid UI palette or duplicate theme key.');
    keys.add(theme.key);
    return { key: theme.key, name: theme.name, scheme: theme.scheme,
      ui: Object.fromEntries(roles.map(role => [role, theme.ui[role]])) };
  }) };
}

export function packThemes(pack) {
  return pack.themes.map(theme => ({ ...theme.ui, label: theme.name, id: 'custom:' + pack.id + ':' + theme.key,
    scheme: theme.scheme, packName: pack.name }));
}
