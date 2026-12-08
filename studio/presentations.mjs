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

export const ASPECT_LABELS = {
  '21:9': 'Ultrawide', '16:9': 'Wide', '16:10': 'Laptop', '3:2': 'Photo',
  '4:3': 'Classic', '5:4': 'Landscape', '1:1': 'Square', '4:5': 'Portrait',
  '3:4': 'Classic', '2:3': 'Photo', '10:16': 'Portrait', '9:16': 'Vertical',
};
export const ASPECT_RATIOS = Object.keys(ASPECT_LABELS);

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
