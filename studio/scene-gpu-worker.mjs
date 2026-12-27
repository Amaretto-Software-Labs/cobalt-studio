// SPDX-License-Identifier: MIT
// Only the installed provider supplies executable code. Project data consists of
// typed buffer regions. A failed prepare or a nonzero device fault discards the frame.
async function open({ arenaBytes,wasmBytes },program) {
  const adapter=await navigator.gpu?.requestAdapter({powerPreference:'high-performance'});
  if (!adapter || adapter.info?.isFallbackAdapter || !Number.isInteger(arenaBytes) ||
      arenaBytes>Math.min(128*1024**2,adapter.limits.maxStorageBufferBindingSize) ||
      !Number.isInteger(wasmBytes) || wasmBytes<=0 || wasmBytes>=program.byteLength) throw Error();
  const api=(await WebAssembly.instantiate(program.slice(0,wasmBytes))).instance.exports;
  const memory=new Uint8Array(api.memory.buffer,0,arenaBytes);
  const code=new TextDecoder('utf-8',{fatal:true}).decode(program.slice(wasmBytes));
  const device=await adapter.requestDevice();
  device.lost.then(()=>postMessage({failed:true}));
  device.addEventListener('uncapturederror',()=>postMessage({failed:true}));
  const pipeline=await device.createComputePipelineAsync({layout:'auto',
    compute:{module:device.createShaderModule({code}),entryPoint:'cobaltTrace'}});
  const flags=GPUBufferUsage;
  const buffer=(size,usage)=>device.createBuffer({size,usage});
  const arena=buffer(arenaBytes,flags.COPY_DST|flags.STORAGE);
  const params=buffer(32,flags.COPY_DST|flags.UNIFORM);
  return async function render({width:w,height:h,depth,spans},data) {
    if (![w,h,depth].every(Number.isInteger) || w<1 || w>640 || h<1 || h>4096 ||
        w*h>1048576 || depth<0 || depth>4 || !Array.isArray(spans) || spans.length>4) throw Error();
    let cursor=0;
    memory.fill(0);
    for (const [offset,length] of spans) {
      if (![offset,length].every(Number.isSafeInteger) || offset<0 || length<0 || offset+length>memory.length)
        throw Error();
      memory.set(new Uint8Array(data,cursor,length),offset);
      cursor+=length;
    }
    if (cursor!==data.byteLength || !api.prepare()) throw Error();
    const history=buffer(w*h*16,flags.STORAGE);
    const film=buffer(w*h*4,flags.STORAGE|flags.COPY_SRC);
    const fault=buffer(4,flags.STORAGE|flags.COPY_SRC);
    const read=buffer(4+w*h*4,flags.COPY_DST|flags.MAP_READ);
    try {
      const group=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),
        entries:[arena,history,film,params,fault].map((buffer,binding)=>({binding,resource:{buffer}}))});
      device.queue.writeBuffer(arena,0,memory);
      const rows=Math.max(8,Math.floor(65536/w/8)*8);
      for (let row=0;row<h;row+=rows) {
        const height=Math.min(rows,h-row);
        const job=new Uint32Array([w,h,0,1,depth,0,row,height]);
        new Float32Array(job.buffer)[5]=1;
        device.queue.writeBuffer(params,0,job);
        const commands=device.createCommandEncoder();
        const pass=commands.beginComputePass();
        pass.setPipeline(pipeline); pass.setBindGroup(0,group);
        pass.dispatchWorkgroups(Math.ceil(w/8),Math.ceil(height/8)); pass.end();
        device.queue.submit([commands.finish()]);
      }
      const copy=device.createCommandEncoder();
      copy.copyBufferToBuffer(fault,0,read,0,4);
      copy.copyBufferToBuffer(film,0,read,4,film.size);
      device.queue.submit([copy.finish()]);
      await read.mapAsync(GPUMapMode.READ);
      const result=read.getMappedRange();
      if (new Uint32Array(result,0,1)[0]) throw Error();
      return result.slice(4);
    } finally { for (const b of [history,film,fault,read]) b.destroy(); }
  };
}

let render,queue=Promise.resolve();
self.onmessage=({data:{id,info,data}})=>{
  queue=queue.then(async ()=>{
    if (info.format==='program') {
      render=await open(info,data);
      postMessage({id});
    } else {
      const pixels=await render(info,data);
      postMessage({id,pixels},[pixels]);
    }
  }).catch(()=>postMessage({failed:true}));
};
