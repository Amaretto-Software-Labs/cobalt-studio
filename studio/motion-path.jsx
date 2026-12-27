// SPDX-License-Identifier: MIT
import React, { useRef } from 'react';
import { motionText as t } from './motion-text.mjs';

const bounded = value => Math.round(Math.max(0, Math.min(1, value))*1000)/1000;
const handle = (a,b) => bounded((a*2+b)/3);
function defaults(a,b) {
  return { x1:handle(a.x,b.x), y1:handle(a.y,b.y), x2:handle(b.x,a.x), y2:handle(b.y,a.y) };
}

// Control points live in normalized stage space, independently of timing and export size.
export function MotionPath({ from, to, change }) {
  const dragging = useRef(null);
  const position = (i,x,y) => change({ ...from.path, ['x'+i]:bounded(x), ['y'+i]:bounded(y) });
  function move(e) {
    if (!dragging.current || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const point = new DOMPoint(e.clientX,e.clientY).matrixTransform(e.currentTarget.getScreenCTM().inverse());
    position(dragging.current,point.x/200,point.y/112);
  }
  function key(e,i) {
    const delta = e.shiftKey ? .05 : .005;
    const arrow = { ArrowLeft:[-delta,0],ArrowRight:[delta,0],ArrowUp:[0,-delta],ArrowDown:[0,delta] }[e.key];
    if (!arrow) return;
    e.preventDefault();
    e.stopPropagation();
    position(i,from.path['x'+i]+arrow[0],from.path['y'+i]+arrow[1]);
  }
  const {x1,y1,x2,y2} = from.path ?? {};
  const start = [200*from.x,112*from.y], end = [200*to.x,112*to.y];
  const a = [200*x1,112*y1], b = [200*x2,112*y2];
  return <>
    <label><input type="checkbox" checked={!!from.path}
      onChange={event=>change(event.target.checked ? defaults(from,to) : null)}/>{t.path}</label>
    {from.path && <>
      <svg className="motion-path" viewBox="-8 -8 216 128" role="group" aria-label={t.path}
        onPointerMove={move} onLostPointerCapture={()=>{ dragging.current = null; }}>
        <rect x="0" y="0" width="200" height="112" rx="3"/>
        <path className="motion-tangents" d={'M'+start+'L'+a+' M'+end+'L'+b} />
        <path d={'M'+start+'C'+a+' '+b+' '+end}/>
        {[start,end].map(([x,y],i)=><circle key={i} cx={x} cy={y} r={2.8}/>)}
        {[a,b].map(([x,y],i)=><circle className="motion-handle" key={i} cx={x} cy={y} r={5} tabIndex={0}
          role="slider" aria-label={t.handle(i+1)} aria-valuemin={0} aria-valuemax={100} aria-valuenow={x/2}
          aria-valuetext={t.point(x/2,y/1.12)} onKeyDown={e=>key(e,i+1)}
          onPointerDown={e=>{
            e.currentTarget.focus();
            dragging.current = i+1;
            e.currentTarget.ownerSVGElement.setPointerCapture(e.pointerId);
          }}/>)}
      </svg>
      <p>{t.pathHint}</p>
    </>}
  </>;
}
