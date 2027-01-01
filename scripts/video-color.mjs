// SPDX-License-Identifier: MIT
// Canvas JPEGs and renderer RGBA use the full range. Convert the samples and
// signal the same video range even when FFmpeg preserves the input by default.
export function videoColor(prefix = '') {
  return ['-vf', prefix + 'scale=in_range=full:out_range=tv:out_color_matrix=bt601,format=yuv420p',
    '-color_range', 'tv', '-colorspace', 'bt470bg'];
}
