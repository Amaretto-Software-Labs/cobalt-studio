// SPDX-License-Identifier: MIT
export const motionText = {
  graphic: 'Benchmark race', replace: 'Replace with benchmark race', subtitle: 'Subtitle', note: 'Source note',
  slowdown: 'Slowdown', delay: 'Start delay (frames)', label: 'Label', milliseconds: 'Time (ms)',
  add: 'Add row', remove: 'Remove row', opaque: 'Solid background', marker: 'Use {slowdown} for the current multiplier.',
  headline: 'Benchmark', sample: 'Sample data · {slowdown}× slower', timing: 'Motion',
  run: i => 'Run ' + i, rows: 'Measurements', cue: 'Add keyframe', drop: 'Remove keyframe',
  position: n => 'Local frame ' + n, x: 'Horizontal', y: 'Vertical', opacity: 'Opacity', curve: 'Easing to next key',
  smooth: 'Smooth', linear: 'Linear', spring: 'Spring', hold: 'Hold', jump: n => 'Go to keyframe ' + n,
  path: 'Curve path to next key', handle: n => 'Control point ' + n, soft: 'Wipe softness',
  point: (x,y) => 'X ' + x.toFixed(1) + '%, Y ' + y.toFixed(1) + '%',
  pathHint: 'Drag either handle to shape the path. Arrow keys move the selected handle.',
  reveal: 'Wipe', stagger: 'Stagger characters', fade: 'Fade', entrance: 'Entrance', outside: 'Seek inside the title to add a keyframe.',
  clipped: 'This clip ends before the slowest row finishes.', limited: 'A title can have up to 128 keys.',
};

export function sampleBenchmark() {
  const t = motionText;
  return { kind: 'benchmark', version: 1, subtitle: t.sample, note: '', opaque: true, delay: 6, slowdown: 80,
    rows: [10,20,40].map((ms,i) => ({ label: t.run(i+1), ms })) };
}
