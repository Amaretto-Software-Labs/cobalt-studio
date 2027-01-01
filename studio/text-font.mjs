// SPDX-License-Identifier: MIT
// Inter v4.1 variable font, distributed under LICENSE-Inter.txt.
export const TEXT_FONT_FILE = 'studio-inter.woff2';
const FAMILY = 'Studio Inter';
let fontLoad;

export function loadTextFont() {
  fontLoad ??= new FontFace(FAMILY, `url("${new URL('./studio-inter.woff2', import.meta.url)}")`, { weight: '100 900' })
    .load().then(face => { document.fonts.add(face); });
  return fontLoad;
}

export function setFilmFont(ctx, weight, size) {
  // Keep fractional advances during wrapping and painting, including on hinted Linux canvases.
  ctx.textRendering = 'geometricPrecision';
  ctx.font = weight + ' ' + size + 'px "' + FAMILY + '", sans-serif';
}
