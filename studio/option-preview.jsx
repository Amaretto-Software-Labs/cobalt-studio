// SPDX-License-Identifier: MIT
import React, { useEffect, useRef, useState } from 'react';
import { paintEffectPreview, paintShaderPreview, previewEffect, PREVIEW_HEIGHT, PREVIEW_WIDTH } from './option-preview.mjs';
import { createRadiantRenderer, isRadiantPreset, loadRadiantPreset } from './radiant.mjs';
import { loadTextFont } from './text-layers.mjs';
import './option-preview.css';

function PreviewCanvas({ active, effect, preset, background }) {
  const canvas = useRef(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let cancelled = false;
    let request;
    const renderer = createRadiantRenderer();
    const treatment = effect ? previewEffect(effect) : null;
    const ctx = canvas.current.getContext('2d');
    const animate = active && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const asset = isRadiantPreset(preset) ? loadRadiantPreset(preset) : undefined;
    const font = !background && (!effect || effect === 'callout') ? loadTextFont() : undefined;
    let frame = 0;
    let nextPaint;
    function draw(now) {
      if (nextPaint === undefined || now >= nextPaint) {
        try {
          const seconds = animate ? frame / 24 : .75;
          if (treatment) paintEffectPreview(ctx, treatment, seconds);
          else paintShaderPreview(ctx, preset, background, seconds, renderer);
          if (!frame) setReady(true);
          nextPaint = Math.max((nextPaint ?? now) + 1000 / 24, now);
          frame++;
        } catch (error) {
          renderer.release();
          console.warn('Could not render the option preview.', error);
          return;
        }
      }
      if (animate) request = requestAnimationFrame(draw);
    }
    Promise.all([asset, font]).then(() => {
      if (!cancelled) request = requestAnimationFrame(draw);
    }).catch(error => {
      if (!cancelled) console.warn('Could not load the option preview.', error);
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(request);
      renderer.release();
    };
  }, [active, effect, preset, background]);
  return <canvas aria-hidden="true" className="option-preview-canvas" hidden={!ready}
    width={PREVIEW_WIDTH} height={PREVIEW_HEIGHT} ref={canvas} />;
}

export function LiveOptionPreview({ active, effect, preset, background, children }) {
  return <span aria-hidden="true" className={'option-preview' + (effect ? ' effect-option-preview' : '')}>
    {children}
    {(effect || active) && <PreviewCanvas key={effect ?? preset} active={active} effect={effect} preset={preset} background={background} />}
  </span>;
}
