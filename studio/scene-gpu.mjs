// SPDX-License-Identifier: MIT
import { sceneApi } from './scene-client.mjs';

export function draftDevice(build) {
  const worker=new Worker(new URL('./scene-gpu-worker.mjs',import.meta.url),{type:'module'});
  const controller=new AbortController(),pending=new Map();
  let next=0;
  function close() {
    controller.abort();
    worker.terminate();
    for (const item of pending.values()) item.reject(new Error('WebGPU unavailable.'));
    pending.clear();
  }
  worker.onerror=close;
  worker.onmessage=({data})=>{
    if (data.failed) { close(); return; }
    pending.get(data.id)?.resolve(data.pixels);
    pending.delete(data.id);
  };
  async function send(op,body,signal) {
    const response=await sceneApi(op,body,signal);
    const info=JSON.parse(response.headers.get('X-Draft'));
    if (info?.build!==build || info.format!==op || (op==='packed' && info.index!==body.frame)) throw Error();
    const data=await response.arrayBuffer();
    signal.throwIfAborted();
    controller.signal.throwIfAborted();
    const id=++next;
    const pixels=await new Promise((resolve,reject)=>{
      const timer=setTimeout(close,60000);
      function done(callback,x) {
        clearTimeout(timer);
        signal.removeEventListener('abort',cancel);
        pending.delete(id);
        callback(x);
      }
      const cancel=()=>done(reject,signal.reason);
      signal.addEventListener('abort',cancel,{once:true});
      pending.set(id,{resolve:x=>done(resolve,x),reject:e=>done(reject,e)});
      worker.postMessage({id,info,data},[data]);
    });
    return { ...info, pixels:new Uint8ClampedArray(pixels) };
  }
  const ready=send('program',{},controller.signal);
  ready.catch(close);
  return {close,async render(body,signal) {
    await ready;
    signal.throwIfAborted();
    controller.signal.throwIfAborted();
    return send('packed',body,signal);
  }};
}
