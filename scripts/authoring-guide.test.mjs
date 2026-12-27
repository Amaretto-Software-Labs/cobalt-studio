// SPDX-License-Identifier: MIT
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { validate } from './storyboard.mjs';
import { filmEdits } from './film-schema.mjs';
import { createCuts, validateCut } from '../studio/composition.mjs';
import { anchorAt } from '../studio/film-clock.mjs';
import { raceAt } from '../studio/benchmark.mjs';

test('the bundled guide gives a working timed benchmark, mixer and scene operation',async ()=>{
  const guide = await readFile(new URL('../.agents/skills/author-demo-storyboard/SKILL.md',import.meta.url),'utf8');
  const section = guide.split('## Animate a title or a benchmark')[1];
  const example = JSON.parse(section.split('```json')[1].split('```')[0]);
  const script = JSON.parse(await readFile(new URL('../examples/style-title.json',import.meta.url),'utf8'));
  script.cuts = {main:example};
  validate(script);
  const cut = createCuts(null,script).main;
  validateCut(cut,null);
  assert.deepEqual(cut.mix,example.mix);
  const [title] = cut.titles;
  assert.equal(title.startFrame,12);
  assert.deepEqual(anchorAt(cut.clock,title.anchor,true),{startFrame:12,sampleOffset:0});
  assert.deepEqual(raceAt(title.graphic,title.durationFrames-1,720).map(row=>row.progress),[1,1]);
  const camera = JSON.parse(section.match(/\x60(\{"type":"scene".*?\})\x60/)[1]);
  assert.equal(filmEdits.parse([camera])[0].saveAs,'Orbit');
});
