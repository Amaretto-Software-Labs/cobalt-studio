// SPDX-License-Identifier: MIT
import path from 'node:path';
import { launchRenderer, openFramePage, sampleExportFrames } from './export-cut.mjs';
import { verifySource } from '../studio/project-store.mjs';
import { verifyVideos } from '../studio/video-store.mjs';
import { verifyAudio } from '../studio/audio-store.mjs';
import { readBackground } from '../studio/background-store.mjs';
import { captureForCut, validateCut, outputSize } from '../studio/composition.mjs';
import { filmFrames, reviewSamples, verificationFrames } from '../studio/review-rules.mjs';
import { finishReview, layoutReport, reviewFrames } from '../studio/review-report.mjs';

export async function inspectMedia(dir,source,cut) {
  validateCut(cut,source);
  await verifyVideos(dir,cut);
  await verifyAudio(dir,cut);
  return {
    videoPath:source ? await verifySource(dir,source) : null,
    background:cut.backgroundImage ? await readBackground(dir,cut.backgroundImage) : null,
    videosDir:path.join(dir,'videos')
  };
}

function layout(page,capture,cut,total,signal) {
  return layoutReport(capture,cut,total,signal,(first,end) =>
    page.evaluate(async ({capture,cut,first,end}) => {
      const { inspectLayout } = await import('./frame-analysis.mjs');
      return inspectLayout(document.querySelector('canvas'),capture,cut,first,end);
    },{capture,cut,first,end}));
}

export async function reviewFilm(dir,project,cut,{ revision,frames,verify=false,media,signal }={}) {
  const capture = captureForCut(project.capture,cut);
  const total = filmFrames(capture,cut);
  if (!capture || total < 1 || total > 345600) throw new Error('Review a nonempty presentation of up to four hours.');
  if (!Array.isArray(frames) || !frames.length || frames.length>16 ||
      frames.some(f=>!Number.isSafeInteger(f) || f<0 || f>=total)) throw new Error('Choose 1–16 frames within this presentation.');
  const sources = media ?? await inspectMedia(dir,project.capture,cut);
  signal?.throwIfAborted();
  const browser = await launchRenderer();
  const abort = () => { void browser.close().catch(()=>{}); };
  signal?.addEventListener('abort',abort,{ once:true });
  try {
    const page = await openFramePage(browser,outputSize(cut),sources.background);
    const report = verify ? await layout(page,capture,cut,total,signal) : null;
    const additional = verify ? verificationFrames(capture,cut) : [];
    const sorted = reviewSamples(frames,additional);
    const records=[];
    const samples = await sampleExportFrames({ ...sources, capture,cut,frames:sorted,reviewPage:page,signal,
      onSceneFrame:({id,index,pose,build,reused,camera})=>records.push({id,index,pose,build,reused,camera}) });
    const queried = reviewFrames(capture,cut,frames,revision,samples);
    const label = cut.title+'   /   '+cut.id+'   /   '+(revision?.slice(0,12) ?? '');
    const sheet = await page.evaluate(async ({frames,label}) => {
      const { contactSheet }=await import('./frame-analysis.mjs');
      return contactSheet(frames,label);
    },{frames:queried,label});
    await finishReview(report,capture,cut,samples,additional);
    return { revision,cut:cut.id,total,frames:queried,records,sheet,report };
  } finally {
    signal?.removeEventListener('abort',abort);
    await browser.close();
  }
}
