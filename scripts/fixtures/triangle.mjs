// SPDX-License-Identifier: MIT
// A single triangle translates along X. No models or textures from third parties.
export function triangle({ external = false } = {}) {
  const floats = new Float32Array([-.5,-.5,0,.5,-.5,0,0,.5,0, 0,1.25, 0,0,0,.5,0,0]);
  const data = Buffer.from(floats.buffer);
  const document = {
    asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0}],
    buffers:[{ byteLength:data.length,...(external ? {uri:'not-embedded.bin'} : {}) }],
    bufferViews:[{buffer:0,byteLength:36},{buffer:0,byteOffset:36,byteLength:8},{buffer:0,byteOffset:44,byteLength:24}],
    accessors:[
      {bufferView:0,componentType:5126,count:3,type:'VEC3',min:[-.5,-.5,0],max:[.5,.5,0]},
      {bufferView:1,componentType:5126,count:2,type:'SCALAR',min:[0],max:[1.25]},
      {bufferView:2,componentType:5126,count:2,type:'VEC3'}
    ],
    meshes:[{primitives:[{attributes:{POSITION:0}}]}],
    animations:[{ name:'Slide',channels:[{sampler:0,target:{node:0,path:'translation'}}],
      samplers:[{input:1,output:2,interpolation:'LINEAR'}] }]
  };
  const raw = JSON.stringify(document);
  const json = Buffer.from(raw.padEnd(Math.ceil(raw.length/4)*4,' '));
  const header = Buffer.alloc(20), bin = Buffer.alloc(8);
  header.write('glTF'); header.writeUInt32LE(2,4); header.writeUInt32LE(28+json.length+data.length,8);
  header.writeUInt32LE(json.length,12); header.write('JSON',16);
  bin.writeUInt32LE(data.length); bin.write('BIN',4);
  return Buffer.concat([header,json,bin,data]);
}
