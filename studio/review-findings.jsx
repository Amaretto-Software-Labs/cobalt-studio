// SPDX-License-Identifier: MIT
import React, { useState } from 'react';
import { reviewText as t } from './review-text.mjs';

const names = { overflow:t.outside, 'invalid-transform':t.invalid, 'low-contrast':t.contrast, jump:t.jump, flash:t.flash };
function Finding({ item, reason, dismiss, go, full }) {
  const [editing, edit] = useState(false), [note, setNote] = useState('');
  function save() { dismiss(item.fingerprint,note.trim()); edit(false); }
  return <li data-severity={item.severity} data-dismissed={!!reason}>
    <button className="button" type="button" onClick={()=>go(item.worst)} title={t.goto(item.worst)}>{t.range(item.start,item.end)}</button>
    <div><strong>{names[item.rule]}</strong> · {item.subject}
      <p>{t.metric(item.rule,item.evidence)}</p>{reason && <p>{reason}</p>}</div>
    {item.severity!=='error' && <button className="button" type="button" disabled={!reason && full}
      title={!reason && full ? t.max : undefined} onClick={()=>reason ? dismiss(item.fingerprint,null) : edit(!editing)}>
      {reason ? t.restore : editing ? t.cancel : t.dismiss}</button>}
    {editing && <div className="review-row review-reason">
      <input type="text" maxLength="200" value={note} aria-label={t.reason} placeholder={t.reason}
        onKeyDown={event=>{ if (event.key==='Enter') { event.preventDefault(); if (note.trim()) save(); } }}
        onChange={event=>setNote(event.target.value)} />
      <button type="button" disabled={!note.trim()} className="button primary" onClick={save}>{t.dismiss}</button>
    </div>}
  </li>;
}

export function ReviewFindings({ report, cut, history, go }) {
  const reasons = new Map((cut.dismissals ?? []).map(d=>[d.fingerprint,d.reason]));
  function dismiss(fingerprint,reason) {
    const next = new Map(reasons);
    if (reason) next.set(fingerprint,reason); else next.delete(fingerprint);
    history.editCut({...cut,dismissals:Array.from(next,([fingerprint,reason])=>({fingerprint,reason}))});
  }
  const open = report.findings.filter(f=>f.severity==='error' || !reasons.has(f.fingerprint));
  return <div className="review-findings">
    <div className="review-row"><strong>{t.issues}</strong><span>{t.count(open.length)}</span>
      <span className="mono">{t.checked(report.frames,report.sampled.length)}</span></div>
    {!report.findings.length && <p>{t.empty}</p>}
    <ul>{report.findings.map(item=><Finding key={item.fingerprint} {...{item,go,dismiss}}
      full={reasons.size>=256} reason={item.severity!=='error' && reasons.get(item.fingerprint)}/>)}</ul>
    <details><summary>{t.coverage(report.measured.length,report.uninspected.length)}</summary>
      {report.measured.map(s=><p key={s}>{s}</p>)}
      <p>{report.uninspected.join(', ')}</p>
    </details>
    <p>{t.note} {report.truncated && t.limited}</p>
  </div>;
}
