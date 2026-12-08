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

export const ASPECT_RATIOS = ['16:9', '9:16', '1:1', '4:5'];
export const PUBLISH_FORMATS = ['mp4', 'webm'];
export const OUTPUT_RESOLUTIONS = [720, 1080, 1440, 2160];

export function validatePublishSettings(cut) {
  if (cut.format !== undefined && !PUBLISH_FORMATS.includes(cut.format)) throw new Error('Choose MP4 or WebM.');
  if (cut.aspectRatio !== undefined && !ASPECT_RATIOS.includes(cut.aspectRatio)) throw new Error('Choose a supported aspect ratio.');
  if (cut.outputHeight !== undefined && !OUTPUT_RESOLUTIONS.includes(cut.outputHeight)) throw new Error('Choose a supported export resolution.');
}
