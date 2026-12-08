// SPDX-License-Identifier: MIT
export function validPresentationId(id) {
  return typeof id === 'string' && /^[a-z][a-z0-9-]{0,63}$/.test(id) && !Object.hasOwn(Object.prototype, id);
}

export function presentationSpecs(storyboard) {
  return storyboard?.cuts ?? { main: { title: 'Main' } };
}

export function presentationTitle(id) {
  return id[0].toUpperCase() + id.slice(1).replaceAll('-', ' ');
}

export function validPresentationTitle(title) {
  return typeof title === 'string' && Boolean(title.trim()) && title.length <= 120;
}

export const ASPECT_FORMATS = [
  { landscape: '16:9', portrait: '9:16', label: 'Widescreen' },
  { landscape: '16:10', portrait: '10:16', label: 'Laptop' },
  { landscape: '21:9', portrait: '9:21', label: 'Ultrawide' },
  { landscape: '3:2', portrait: '2:3', label: 'Photo' },
  { landscape: '4:3', portrait: '3:4', label: 'Classic' },
  { landscape: '5:4', portrait: '4:5', label: 'Print' },
  { landscape: '1:1', portrait: '1:1', label: 'Square' },
];
export const ASPECT_RATIOS = [...new Set(ASPECT_FORMATS.flatMap(format => [format.landscape, format.portrait]))];

export function validateBackgroundColor(value) {
  if (value !== undefined && (typeof value !== 'string' || !/^#[0-9a-f]{6}$/i.test(value))) {
    throw new Error('Use a six-digit hex color for the film background.');
  }
}
export const PUBLISH_FORMATS = ['mp4', 'webm'];
export const OUTPUT_RESOLUTIONS = [720, 1080, 1440, 2160];

export function validatePublishSettings(cut) {
  if (cut.format !== undefined && !PUBLISH_FORMATS.includes(cut.format)) throw new Error('Choose MP4 or WebM.');
  if (cut.aspectRatio !== undefined && !ASPECT_RATIOS.includes(cut.aspectRatio)) throw new Error('Choose a supported aspect ratio.');
  if (cut.outputHeight !== undefined && !OUTPUT_RESOLUTIONS.includes(cut.outputHeight)) throw new Error('Choose a supported export resolution.');
}
