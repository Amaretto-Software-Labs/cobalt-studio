// SPDX-License-Identifier: MIT
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { outputSize } from '../studio/film-settings.mjs';
import { allVideos, validateVideo } from '../studio/video-clips.mjs';
import { scriptVideos } from '../studio/script-video.mjs';
import { sceneDigest, verifyScenes } from '../studio/scene-store.mjs';
import { prepareScene } from './scene-media.mjs';

// Produce a separate portable snapshot. Render each distinct scene and resolution once.
export async function freezeScenes(dir, source, options = {}) {
  const snapshot = structuredClone(source);
  const completed = new Map();
  async function render(cut, videos) {
    await verifyScenes(dir, videos);
    const size = outputSize(cut);
    for (const clip of videos) {
      if (!clip.scene) continue;
      validateVideo(clip);
      const key = [sceneDigest(clip.scene), size.width, size.height].join('/');
      if (!completed.has(key)) {
        const media = await prepareScene(dir, clip.scene, size, { ...options, final: true });
        completed.set(key, media);
      }
      Object.assign(clip, completed.get(key));
      delete clip.scene;
    }
  }
  async function freezeScript(script) {
    for (const cut of Object.values(script?.cuts ?? {})) await render(cut, scriptVideos(cut));
  }
  const { project, library } = snapshot;
  for (const cut of Object.values(project.cuts)) await render(cut, allVideos(cut));
  await freezeScript(project.storyboard);
  await freezeScript(project.scriptDraft);
  for (const item of [...(library ?? []), ...(project.scriptLibrary ?? [])]) await freezeScript(item.storyboard);
  if (project.editorText) {
    let script;
    try { script = JSON.parse(project.editorText); }
    catch { throw new Error('Resolve the draft script errors before freezing this project.'); }
    await freezeScript(script);
    project.editorText = JSON.stringify(script, null, 2);
  }
  return snapshot;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const input = JSON.parse(readFileSync(0,'utf8'));
  if (process.argv[3] === '--verify') {
    for (const video of input) validateVideo(video);
    await verifyScenes(process.argv[2], input);
  } else {
    const snapshot = await freezeScenes(process.argv[2], input, {
      progress: (n,total) => process.stderr.write('Freezing scene ' + n + '/' + total + '\n')
    });
    process.stdout.write(JSON.stringify(snapshot));
  }
}
