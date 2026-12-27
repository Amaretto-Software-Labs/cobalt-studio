// SPDX-License-Identifier: MIT
import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';
import { createCuts } from './studio/composition.mjs';
import { validate } from './scripts/storyboard.mjs';
import { resolve } from 'node:path';

export default defineConfig({
  base: './',
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  plugins: [{
    name: 'studio-sample',
    generateBundle() {
      const storyboard = JSON.parse(readFileSync(new URL('./examples/style-title.json', import.meta.url), 'utf8'));
      validate(storyboard);
      const project = { storyboard, capture: null, cuts: createCuts(null, storyboard), exports: {} };
      this.emitFile({ type: 'asset', fileName: 'authoring-guide.md',
        source: readFileSync(new URL('./.agents/skills/author-demo-storyboard/SKILL.md', import.meta.url), 'utf8') });
      this.emitFile({ type: 'asset', fileName: 'sample.json', source: JSON.stringify(project) });
    },
  }],
  build: {
    outDir: 'dist/embedded',
    lib: {
      entry: resolve(import.meta.dirname, 'studio/main.jsx'),
      formats: ['es'],
      fileName: 'studio',
      cssFileName: 'studio',
    },
  },
});
