// SPDX-License-Identifier: MIT
export const soundText = {
  fx: 'Sound effect', edit: 'Edit sound', click: 'Click', impact: 'Impact', sweep: 'Sweep',
  seed: 'Seed', duration: 'Frames', pan: 'Pan', level: 'Gain', attack: 'Attack (samples)', release: 'Release (samples)',
  offset: 'Offset (samples)', range: 'The envelope is longer than the sound.', audition: 'Audition effect',
  add: 'Add sound', cancel: 'Cancel', save: 'Apply sound', busy: 'Saving sound…', failed: 'Could not save this sound.',
  bus: 'Bus', mix: 'Mix and loudness', main: 'Main', voice: 'Voice', effects: 'Effects', music: 'Music',
  duck: 'Lower music during voice', attackFrames: 'Attack (frames)', releaseFrames: 'Release (frames)',
  measureFailed: 'Studio could not read the 48 kHz stereo mix.', estimate: 'Browser estimate before encoding',
  meter: 'Measure mix', measuring: 'Measuring…', clipping: 'True peak reaches 0 dBTP. Lower the main level.',
  reading: ({ peak,lufs }) => (lufs ?? '−∞') + ' LUFS · ' + (peak ?? '−∞') + ' dBTP',
  meterLabel: 'Integrated loudness and true peak before encoding', stale: 'The clip changed. Reopen this sound.',
  effect: 'Sound', render: 'Build WAV', sampleRate: 'Stereo · 48 kHz',
};
