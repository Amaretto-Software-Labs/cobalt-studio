import { validateDismissals } from '../studio/review-rules.mjs';
import { validateMix } from '../studio/audio-mix.mjs';
import { validateAnchors } from '../studio/film-clock.mjs';
import { validateProjectionSurfaces } from '../studio/projection-surfaces.mjs';
import { validateScriptVideos } from '../studio/script-video.mjs';
import { validateElementAnimations } from '../studio/element-animations.mjs';
import { validPresentationId, validPresentationTitle, validatePublishSettings, validateBackgroundColor } from '../studio/presentations.mjs';
import { validateAudioClips } from '../studio/audio-clips.mjs';
import { MIN_CAMERA_ZOOM, MAX_CAMERA_ZOOM } from '../studio/composition.mjs';
import { validateBackgroundShader } from '../studio/radiant.mjs';
import { validateTextStyle, validateTitles } from '../studio/text-layers.mjs';
import { expect } from '@playwright/test';
import { beatId } from '../studio/script-editorial.mjs';

export { beatCaption, beatId } from '../studio/script-editorial.mjs';

const isName = value => typeof value === 'string' && value.trim().length > 0;

export function validate(plan) {
  const actions = ['click', 'type', 'expect', 'expectText', 'press', 'select'];
  if (!isName(plan?.title) || !Number.isInteger(plan.viewport?.width) || !Number.isInteger(plan.viewport?.height) ||
      [plan.viewport.width, plan.viewport.height].some(value => value < 200 || value > 4096 || value % 2 !== 0))
    throw new Error('Provide a title and even viewport dimensions from 200 to 4096 pixels.');
  if (plan.version !== 1 || typeof plan.start !== 'string' || !plan.start.startsWith('/') || plan.start.startsWith('//') ||
      !isName(plan.ready?.role) || !isName(plan.ready?.name) || Object.hasOwn(plan, 'beats') || !Array.isArray(plan.clips) || !plan.clips.length || plan.clips.length > 100)
    throw new Error('Expected a v1 storyboard with a local route, ready locator and 1–100 clips.');
  if (plan.showActionLabels !== undefined && typeof plan.showActionLabels !== 'boolean')
    throw new Error('showActionLabels must be true or false.');
  if (plan.conversation !== undefined && (!Array.isArray(plan.conversation) ||
      plan.conversation.some(turn => !isName(turn?.instruction) || !isName(turn.reply)))) {
    throw new Error('Invalid script conversation.');
  }
  const ids = new Set();
  for (const [index, beat] of plan.clips.entries()) {
    if (!actions.includes(beat?.action) || (beat.action !== 'expectText' && (!isName(beat.role) || !isName(beat.name))) ||
        (['expectText', 'type', 'press', 'select'].includes(beat.action) && typeof beat.text !== 'string') ||
        !Number.isInteger(beat.hold ?? 0) || (beat.hold ?? 0) < 0 || (beat.hold ?? 0) > 30000)
      throw new Error('Invalid clip: ' + JSON.stringify(beat));
    const id = beatId(beat, index);
    if (typeof id !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/.test(id) || ids.has(id))
      throw new Error('Clip IDs must be unique and use letters, numbers, hyphens or underscores: ' + id);
    ids.add(id);
    if (beat.caption != null && (typeof beat.caption !== 'string' || beat.caption.length > 300))
      throw new Error('Clip captions must be strings of at most 300 characters: ' + id);
    if (beat.captionStyle !== undefined) validateTextStyle(beat.captionStyle);
    if (beat.zoom !== undefined && (!Number.isFinite(beat.zoom) || beat.zoom < MIN_CAMERA_ZOOM || beat.zoom > MAX_CAMERA_ZOOM))
      throw new Error('Invalid camera zoom at clip ' + id);
    if (beat.focus !== undefined && (!isName(beat.focus?.role) || !isName(beat.focus?.name)))
      throw new Error('A camera focus needs an accessible role and name: ' + id);
    if (beat.focus?.selector !== undefined && (typeof beat.focus.selector !== 'string' || !beat.focus.selector.trim()))
      throw new Error('A camera focus descendant needs a selector: ' + id);
  }
  validateCutEditorial(plan.cuts, ids);
}

function validateCutEditorial(cuts, beatIds) {
  if (cuts === undefined) return;
  if (!cuts || typeof cuts !== 'object' || Array.isArray(cuts) ||
      !Object.keys(cuts).length || Object.keys(cuts).some(id => !validPresentationId(id)))
    throw new Error('Provide at least one named presentation with a valid ID.');
  for (const cut of Object.values(cuts)) {
    if (!cut || typeof cut !== 'object' || Array.isArray(cut) ||
        Object.keys(cut).some(key => !['format', 'aspectRatio', 'outputHeight', 'title', 'cameraStyle', 'videoLanes', 'pictureVideos', 'projectionSurfaces', 'projectionLight', 'projectionCamera', 'clock', 'mix', 'dismissals', 'audioClips', 'backgroundColor', 'backgroundShader', 'titles', 'captionStyle', 'beatCaptionStyles', 'pictureStartFrame', 'subtitles', 'beatCaptions', 'beatElementAnimations'].includes(key)))
      throw new Error('Invalid storyboard cut settings.');
    if (cut.title !== undefined && !validPresentationTitle(cut.title)) throw new Error('Invalid presentation name.');
    if (cut.cameraStyle !== undefined && !['flat', 'angled'].includes(cut.cameraStyle)) throw new Error('Invalid presentation camera style.');
    if (cut.subtitles !== undefined && typeof cut.subtitles !== 'boolean')
      throw new Error('Cut subtitles must be true or false.');
    validateBackgroundColor(cut.backgroundColor);
    validateBackgroundShader(cut.backgroundShader);
    validateAudioClips(cut.audioClips);
    validateProjectionSurfaces(cut.projectionSurfaces, cut.projectionLight, cut.projectionCamera);
    validateScriptVideos(cut, beatIds);
    validatePublishSettings(cut);
    if (cut.pictureStartFrame !== undefined && (!Number.isSafeInteger(cut.pictureStartFrame) || cut.pictureStartFrame < 0))
      throw new Error('Cut pictureStartFrame must be a nonnegative frame number.');
    if (cut.titles !== undefined) validateTitles(cut.titles);
    validateAnchors(cut);
    validateMix(cut.mix);
    validateDismissals(cut.dismissals);
    if (cut.captionStyle !== undefined) validateTextStyle(cut.captionStyle);
    if (cut.beatCaptions !== undefined) {
      if (!cut.beatCaptions || typeof cut.beatCaptions !== 'object' || Array.isArray(cut.beatCaptions))
        throw new Error('Cut beatCaptions must be keyed by storyboard clip ID.');
      for (const [id, caption] of Object.entries(cut.beatCaptions)) {
        if (!beatIds.has(id) || typeof caption !== 'string' || caption.length > 300)
          throw new Error('Invalid cut caption or clip ID: ' + id);
      }
    }
    if (cut.beatElementAnimations !== undefined) {
      if (!cut.beatElementAnimations || typeof cut.beatElementAnimations !== 'object' || Array.isArray(cut.beatElementAnimations)) {
        throw new Error('Cut beatElementAnimations must be keyed by storyboard clip ID.');
      }
      for (const [id, animations] of Object.entries(cut.beatElementAnimations)) {
        if (!beatIds.has(id)) throw new Error('Unknown clip ID in cut beatElementAnimations: ' + id);
        validateElementAnimations(animations);
      }
    }
    if (cut.beatCaptionStyles === undefined) continue;
    if (!cut.beatCaptionStyles || typeof cut.beatCaptionStyles !== 'object' || Array.isArray(cut.beatCaptionStyles))
      throw new Error('Cut beatCaptionStyles must be keyed by storyboard clip ID.');
    for (const [id, style] of Object.entries(cut.beatCaptionStyles)) {
      if (!beatIds.has(id)) throw new Error('Unknown clip ID in cut beatCaptionStyles: ' + id);
      if (style !== null) validateTextStyle(style);
    }
  }
}

async function selectOption(page, target, value) {
  if (await target.evaluate(element => element.tagName === 'SELECT')) {
    await target.selectOption(value);
    return;
  }
  await target.click();
  const selectors = await target.evaluate((element, value) => ({
    list: element.getAttribute('aria-controls')?.split(/\s+/).filter(Boolean).map(id => '#' + CSS.escape(id)).join(', '),
    value: '[role="option"][data-value="' + CSS.escape(value) + '"]',
  }), value);
  const list = selectors.list ? page.locator(selectors.list) : page.getByRole('listbox');
  await list.getByRole('option').first().waitFor();
  const byValue = list.locator(selectors.value);
  const option = await byValue.count() ? byValue : list.getByRole('option', { name: value, exact: true });
  await option.click();
}

export async function playBeat(page, beat, typingDelay = 32, { measureTarget = false, onAction } = {}) {
  const target = beat.action === 'expectText' ? page.getByText(beat.text, { exact: true })
    : page.getByRole(beat.role, { name: beat.name, exact: true });
  let bounds;
  // Clicks and keypresses can dismiss or replace their targets.
  if (measureTarget && !beat.focus && ['click', 'press'].includes(beat.action)) {
    await target.scrollIntoViewIfNeeded();
    bounds = await target.boundingBox();
  }
  switch (beat.action) {
    case 'click': await target.click(); break;
    case 'type': await target.fill(''); await target.pressSequentially(beat.text, { delay: typingDelay }); break;
    case 'press': await target.press(beat.text); break;
    case 'select': await selectOption(page, target, beat.text); break;
    default: await target.waitFor();
  }
  if (beat.contains) await expect(target).toContainText(beat.contains);
  onAction?.();
  if (!measureTarget) return;
  if (beat.focus) {
    const region = page.getByRole(beat.focus.role, { name: beat.focus.name, exact: true });
    const focus = beat.focus.selector ? region.locator(beat.focus.selector) : region;
    await focus.waitFor();
    return focus.boundingBox();
  }
  return bounds ?? target.boundingBox({ timeout: 750 }).catch(() => null);
}
