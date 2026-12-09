// Rebuild the public tutorials with the same recorder and compositor the editor uses.
import { execFile } from 'node:child_process';
import { copyFile, mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { exportCut } from './export-cut.mjs';
import { projectFromTake, writeJson } from '../studio/project-store.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const dir = path.resolve(process.argv[2] || 'artifacts/walkthroughs');
await mkdir(path.dirname(dir), { recursive: true });
await mkdir(dir); // Keep previous captures and edits intact.
const names = JSON.parse(await readFile(path.join(root, 'examples/samples.json'), 'utf8'));
for (const name of names) {
  const projectDir = path.join(dir, name);
  const take = path.join(projectDir, 'take');
  const script = path.join(root, 'examples', name + '.json');
  await promisify(execFile)(process.execPath, ['scripts/record.mjs', script, take], {
    cwd: root, env: { ...process.env, STUDIO_APP_URL: '', STUDIO_STAGE_DIR: '', STUDIO_CAPTURE_MODE: 'video' },
  });
  const project = await projectFromTake(projectDir, take);
  const cut = Object.values(project.cuts)[0];
  cut.outputHeight = 1080;
  if (name === 'first-recording') {
    // Shorten the wait while the inner editor records its sample on camera.
    cut.shots.find(shot => shot.beatId === 'wait').durationSeconds = 1.5;
  }
  const id = project.capture.id;
  const relative = 'exports/' + id + '/' + cut.id + '-walkthrough.' + (cut.format ?? 'mp4');
  const output = path.join(projectDir, relative);
  await exportCut({
    capture: project.capture, cut, videoPath: path.join(projectDir, 'takes', id, 'demo.mp4'),
    outputPath: output, videosDir: path.join(projectDir, 'videos'), audioDir: path.join(projectDir, 'audio'),
  });
  project.exports[cut.id] = '/media/' + relative;
  await writeJson(path.join(projectDir, 'project.json'), project);
  await copyFile(output, path.join(dir, name + '.' + (cut.format ?? 'mp4')));
  console.log('Exported ' + name);
}
