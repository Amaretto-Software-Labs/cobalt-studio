// SPDX-License-Identifier: MIT
import React, { useEffect, useRef, useState } from 'react';
import { Images, X } from 'lucide-react';
import { useHostCapability, hostFetch } from './host.mjs';
import { frameLink } from './film-navigation.mjs';
import { allVideos } from './video-clips.mjs';
import { reviewPlayback } from './browser-review.mjs';
import { frameStrip } from './review-rules.mjs';
import { ReviewFindings } from './review-findings.jsx';
import { reviewText as t } from './review-text.mjs';
import './review.css';

function Strip({ result, go, title }) {
  return <div className="review-strip">
    <div className="review-row">
      <strong>{title}</strong><span className="mono">{t.version(result.revision.slice(0,12))}</span>
      <a download={result.cut+'-'+result.frames[0].frame+'.jpg'} href={'data:image/jpeg;base64,'+result.sheet}>{t.link}</a>
    </div>
    <div className="review-pictures">
      {result.frames.map(f=><button type="button" key={f.frame} aria-label={t.goto(f.frame)} onClick={()=>go(f.frame)}
        title={f.sources.map(s=>s.id+' · '+s.frame).join('\n')}>
        <img src={'data:'+f.mimeType+';base64,'+f.data} alt="" />
        <span className="mono">{f.frame} · {f.seconds.toFixed(3)}s</span>
      </button>)}
    </div>
  </div>;
}

const identity = ({dismissals,...cut}) => JSON.stringify(cut);
export function ReviewDialog({ project, cut, playback, history, busy }) {
  const allowed = useHostCapability('frameReview');
  const [full,quality] = useState(false);
  const dialog = useRef(), task = useRef();
  const [center,setCenter] = useState(0), [compare,setCompare] = useState(false);
  const [result,show] = useState(null), [error,fail] = useState(''), [request,start] = useState('');
  const total = Math.ceil(playback.duration*24-1e-8);
  useEffect(()=>()=>task.current?.abort(),[]);
  useEffect(()=>{ if (dialog.current?.open) dialog.current.close(); },[cut.id]);
  if (!allowed) return null;
  const hasScene = allVideos(cut).some(v=>v.scene);
  const canChoose = allowed!=='playback' && hasScene && !project.capture?.uiReplaySha256;
  const quick = allowed==='playback' || (canChoose && !full);
  const stale = result && result.identity!==identity(cut);
  function close() { dialog.current.close(); }
  function stop() { task.current?.abort(); start(''); show(null); }
  function go(frame) { playback.seek(frame/24); close(); }
  async function render(frame,verify,withBase,useVideo=quick) {
    task.current?.abort();
    task.current = new AbortController();
    const {signal} = task.current;
    start(verify ? t.checking : t.rendering); fail('');
    try {
      const input = {cut,frames:frameStrip(frame,total),verify,compare:withBase};
      let data;
      if (useVideo) data = await reviewPlayback(project,input,signal);
      else {
        const response = await hostFetch('/api/elements/draft-film',{
          method:'POST',headers:{'Content-Type':'application/json'},signal,body:JSON.stringify(input),
        });
        data = await response.json();
        if (!response.ok) throw new Error(data.error || t.failed);
      }
      if (!signal.aborted) show({...data,identity:identity(cut)});
    } catch (e) { if (!signal.aborted) fail(e.message || t.failed); }
    finally { if (!signal.aborted) start(''); }
  }
  function open() {
    playback.pause();
    const f = Math.max(0,Math.min(playback.frame,total-1));
    setCenter(f); setCompare(false); dialog.current.showModal();
    void render(f,false,false);
  }
  return <>
    <button className="quiet-button" type="button" aria-label={t.title} title={t.title} disabled={busy || !total} onClick={open}>
      <Images size={15}/></button>
    <dialog className="script-dialog media-import review-dialog" onClose={stop} ref={dialog} aria-label={t.title}>
      <form onSubmit={e=>{ e.preventDefault(); void render(Number(center),false,compare); }}>
        <header className="media-import-heading review-row">
          <h2>{t.title}</h2><span>{cut.title}</span>
          <button type="button" aria-label={t.close} onClick={close} className="quiet-button"><X size={16}/></button>
        </header>
        <div className="media-import-body" aria-busy={!!request}>
          <div className="review-row">
            <label>{t.frame} <input type="number" min="0" max={total-1} required value={center}
              onChange={e=>setCenter(e.target.value)}/></label>
            <label><input type="checkbox" checked={compare} onChange={e=>setCompare(e.target.checked)}/> {t.compare}</label>
            {canChoose && <label><input type="checkbox" checked={full} onChange={e=>{
              quality(e.target.checked); show(null); void render(Number(center),false,compare,!e.target.checked);
            }}/> {t.full}</label>}
            <button type="submit" className="button">{t.strip}</button>
          </div>
          {quick && hasScene && <p>{t.previewNote}</p>}
          {quick && project.capture?.uiReplaySha256 && <p>{t.replayNote}</p>}
          {request && <p role="status">{request}</p>}
          {error && <p role="alert" className="media-import-error">{error}</p>}
          {stale && <p role="status">{t.stale}</p>}
          {result && !stale && <>
            {result.before && <Strip result={result.before} go={go} title={t.before}/>}
            <Strip result={result} go={go} title={result.candidate ? t.after : t.before}/>
            {result.report && <ReviewFindings report={result.report} {...{cut,history,go}}/>}
          </>}
        </div>
        <footer className="media-import-footer review-row">
          <p>{t.prompt}</p>
          {!globalThis.studioHost?.embedded && center!=='' && Number.isInteger(Number(center)) && center>=0 && center<total &&
            <a className="button" href={frameLink(cut.id,Number(center))} target="_blank" rel="noopener">{t.openFrame}</a>}
          {request ? <button className="button" type="button" onClick={()=>{ task.current.abort(); start(''); }}>{t.cancel}</button> :
            <button className="button primary" type="button" disabled={center==='' || !Number.isInteger(Number(center)) || center<0 || center>=total}
              onClick={()=>render(Number(center),true,compare)}>{t.verify}</button>}
        </footer>
      </form>
    </dialog>
  </>;
}
