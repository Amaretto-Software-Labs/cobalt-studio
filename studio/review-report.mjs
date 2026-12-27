// SPDX-License-Identifier: MIT
import { declaredCuts, filmSources, inspectChanges } from './review-rules.mjs';

export async function reviewDigest(value) {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
  return Array.from(digest,byte=>byte.toString(16).padStart(2,'0')).join('');
}

function extend(items, open, current) {
  const key = current.rule+'\0'+current.subject;
  const previous = open.get(key);
  if (!previous || previous.end !== current.start) {
    items.push(current);
    open.set(key,current);
    return;
  }
  previous.end = current.end;
  if (current.evidence.overflow > previous.evidence.overflow) {
    previous.worst = current.worst;
    previous.evidence = current.evidence;
  }
}

// A long warning can cross an inspection batch boundary. Its range and reason
// must stay the same when a browser uses smaller batches to keep input responsive.
export async function layoutReport(capture, cut, total, signal, inspect, batch = 600) {
  const findings = [], open = new Map(), measured = new Set(), skipped = new Set();
  for (let first=0; first<total; first+=batch) {
    signal?.throwIfAborted();
    const report = await inspect(first,Math.min(first+batch,total));
    for (const item of report.findings) extend(findings,open,item);
    for (const id of report.measured) measured.add(id);
    for (const id of report.skipped) skipped.add(id);
  }
  for (const beat of capture.timeline) if (beat.video || !beat.elements?.length) skipped.add('picture/'+beat.id);
  for (const clip of (cut.videoLanes ?? []).flat()) skipped.add('video/'+clip.id);
  return { findings, measured:[...measured], uninspected:[...skipped], frames:total };
}

export function reviewFrames(capture,cut,frames,revision,samples) {
  const byFrame = new Map(samples.map(s=>[s.frame,s]));
  return frames.map(frame=>{
    const { data,mimeType } = byFrame.get(frame);
    return { data,mimeType,cut:cut.id,frame,seconds:frame/24,sources:filmSources(capture,cut,frame),revision };
  });
}

export async function finishReview(report,capture,cut,samples,additional) {
  if (!report) return;
  report.sampled = samples.map(s=>s.frame);
  const chosen = new Set(report.sampled);
  report.truncated = additional.some(f=>!chosen.has(f));
  const reasons = new Map((cut.dismissals ?? []).map(d=>[d.fingerprint,d.reason]));
  report.findings.push(...inspectChanges(samples,declaredCuts(capture,cut)));
  for (const item of report.findings) {
    const {subject,rule,start,end,evidence} = item;
    item.fingerprint = await reviewDigest([subject,rule,start,end,evidence]);
    if (item.severity!=='error' && reasons.has(item.fingerprint))
      item.dismissed = reasons.get(item.fingerprint);
  }
}
