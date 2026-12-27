// SPDX-License-Identifier: MIT
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const q = JSON.parse(readFileSync(0,'utf8'));
const caps = {version:1,provider:'cobalt3d',fps:24,build:'a'.repeat(64),device:'fixture',
  deviceBuild:'c'.repeat(64),space:'srgb',alpha:'opaque',rowOrder:'top-down'};
const send = result => process.stdout.write(JSON.stringify({...caps,...result})+'\n');
if (q.op === 'capabilities') send({});
else {
  const data = readFileSync('model.glb');
  if (data.toString('ascii',0,4)!=='glTF' || data.includes(Buffer.from('"uri"')) ||
      createHash('sha256').update(data).digest('hex')+'.glb' !== q.asset) throw Error('Expected an embedded model.');
  if (q.op === 'inspect') send({ animations:[{index:0,name:'Slide',frames:30}], environments:['studio'] });
  else if (q.op === 'render') {
    const { width,height,start,count,scene } = q;
    for (let index=start;index<start+count;index++) {
      const yaw = scene.camera.yawDegrees;
      if (yaw === 359) throw new Error('Rejected camera');
      if (yaw === 358) await new Promise(resolve=>setTimeout(resolve,30000));
      const pixels = Buffer.alloc(width*height*4);
      for (let y=0;y<height;y++) for(let x=0;x<width;x++) {
        const pos = (y*width+x)*4;
        pixels[pos] = index*8;
        pixels[pos+1] = Math.round(x*255/(width-1));
        pixels[pos+2] = y===0 ? 255 : Math.abs(yaw);
        pixels[pos+3] = 255;
      }
      send({index:yaw===357 ? index+1 : index,width,height,bytes:pixels.length,format:'rgba8',
        rowOrder:yaw===355 ? 'bottom-up' : 'top-down',space:yaw===354 ? 'linear' : 'srgb',
        alpha:yaw===353 ? 'straight' : 'opaque',camera:scene.camera,pose:'frame-'+index,reused:false});
      process.stdout.write(yaw===356 ? pixels.subarray(0,8) : pixels);
      if (yaw===352) process.exitCode = 1;
      if (yaw===351) process.stdout.write('trailing');
    }
  }
}
