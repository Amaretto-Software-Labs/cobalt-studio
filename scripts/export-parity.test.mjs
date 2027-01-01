// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { exportCut, launchRenderer, openFramePage } from './export-cut.mjs';
import { defaultTextStyle } from '../studio/text-layers.mjs';

const subtitle = 'Processing 10 s of 48 kHz stereo audio   /   Timing replay at 1/16 speed';
const title = {
  id: 'timing', lane: 0, text: 'Studio audio meter', x: .5, y: .5, align: 'center',
  startFrame: 0, durationFrames: 3, style: defaultTextStyle(),
  graphic: { kind: 'benchmark', version: 1, opaque: true, delay: 0, slowdown: 16,
    subtitle, note: 'Lower is faster', rows: [{ label: 'Before', ms: 128 }, { label: 'After', ms: 94 }] },
};

test('titles, captions and benchmark labels preserve fractional Inter advances', async t => {
  const browser = await launchRenderer();
  t.after(() => browser.close());
  const page = await openFramePage(browser, { width: 1280, height: 720 });
  const result = await page.evaluate(async title => {
    const { drawBenchmark } = await import('./benchmark.mjs');
    const { titleBounds } = await import('./text-layers.mjs');
    const ctx = document.querySelector('canvas').getContext('2d');
    const fill = ctx.fillText.bind(ctx);
    const widths = {};
    ctx.fillText = (text, ...args) => {
      widths[text] = ctx.measureText(text).width;
      fill(text, ...args);
    };
    drawBenchmark(ctx, title, 1280, 720);
    const plain = { ...title, graphic: undefined, text: title.graphic.subtitle,
      style: { weight: 500, fontSize: 28 } };
    const bounds = titleBounds(ctx, plain, 1280, 720);
    const caption = titleBounds(ctx, plain, 1280, 720, true);
    return { widths, bounds, caption, rendering: ctx.textRendering };
  }, title);
  // Pinned Inter on macOS and Linux. Integer glyph advances shift this subtitle by 16 px.
  assert.ok(Math.abs(result.widths[subtitle] - 881.1) < .25, JSON.stringify(result));
  assert.ok(Math.abs(result.widths[title.text] - 828.93) < .25);
  assert.ok(Math.abs(result.bounds.width - 853.76) < .25, JSON.stringify(result));
  assert.equal(result.caption.width, result.bounds.width + 48);
  assert.equal(result.rendering, 'auto');
});

for (const format of ['mp4', 'webm']) {
  test(format + ' exports convert full-range canvas samples and signal video range', async t => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-color-'));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const outputPath = join(dir, 'sample.' + format);
    const cut = { id: 'main', title: 'Color', subtitles: false, aspectRatio: '16:9', format, shots: [], titles: [title] };
    await exportCut({ cut, outputPath });
    const [video] = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0',
      '-show_entries', 'stream=pix_fmt,color_range,color_space', '-of', 'json', outputPath])).streams;
    assert.equal(video.pix_fmt, 'yuv420p');
    assert.equal(video.color_range, 'tv');
    assert.equal(video.color_space, 'bt470bg');
    // Read native Y samples. Merely tagging full-range samples would leave the background near 2.
    const first = execFileSync('ffmpeg', ['-v', 'error', '-i', outputPath, '-frames:v', '1',
      '-vf', 'extractplanes=y', '-f', 'rawvideo', 'pipe:1']);
    assert.equal(first.length, 1280 * 720);
    assert.ok(Math.abs(first[0] - 18) <= 2, 'dark background Y=' + first[0]);
    const white = first.subarray(40 * 1280, 96 * 1280).filter(y => y >= 230 && y <= 240);
    assert.ok(white.length > 5000, 'white title must stay near 235');
  });
}
