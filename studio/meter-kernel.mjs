// Generated from scripts/meter.rime using scripts/build-motion.mjs.

// Generated from checked rime.ir/1. One instance owns one arena.
function fail(property){throw new RangeError(property);}
function u32(x){if(!Number.isInteger(x)||x<0||x>4294967295) fail('abi.u32');return x>>>0;}
function bool(x){if(typeof x!=='boolean') fail('abi.bool');return x;}
function f32(x){if(typeof x!=='number') fail('abi.f32');return Math.fround(x);}
function at(base,len,i){if(i>=len) fail('buffer.bounds');return base+i;}
function add(x,y){const z=x+y;if(z>4294967295) fail('u32.add.no_overflow');return z;}
function sub(x,y){if(x<y) fail('u32.sub.no_underflow');return x-y;}
function mul(x,y){const z=x*y;if(z>4294967295) fail('u32.mul.no_overflow');return z;}
function div(x,y){if(!y) fail('u32.div.nonzero');return Math.floor(x/y);}
function rem(x,y){if(!y) fail('u32.rem.nonzero');return x%y;}

export const arenaBytes=19600;
export function create(arena=new ArrayBuffer(arenaBytes)){
if(!(arena instanceof ArrayBuffer)||arena.resizable||arena.byteLength!==arenaBytes) fail('abi.arena');
const b=new Uint8Array(arena),u=new Uint32Array(arena),f=new Float32Array(arena);
const api=Object.create(null);
function fn0(v0_0){
let v1_0,v2_0,v3_0,v4_0;
const t0=Math.fround(v0_0*v0_0);
const t1=Math.fround(t0/Math.fround(256));
const t2=Math.fround(Math.fround(1)-t1);
const t3=Math.fround(Math.fround(20.25)*t2);
v1_0=t3;
v2_0=Math.fround(1);
v3_0=Math.fround(1);
const t4=1;
const t5=21;
for (v4_0=t4;v4_0<t5;v4_0++) {
const t6=Math.fround(v2_0*v1_0);
const t7=mul(v4_0,v4_0);
const t8=Math.fround(t7);
const t9=Math.fround(t6/t8);
v2_0=t9;
const t10=Math.fround(v3_0+v2_0);
v3_0=t10;
}
return v3_0;
}
function fn1(){
let v0_0,v1_0,v2_0,v3_0,v4_0,v5_0,v6_0;
const t11=0;
const t12=31;
for (v0_0=t11;v0_0<t12;v0_0++) {
const t13=at(0,4831,v0_0);
f[t13]=Math.fround(0);
}
const t14=0;
const t15=5;
for (v1_0=t14;v1_0<t15;v1_0++) {
const t16=at(4831,5,v1_0);
f[t16]=Math.fround(0);
}
const t17=fn0(Math.fround(0));
const t18=Math.fround(Math.fround(3.1415927)*t17);
const t19=Math.fround(Math.fround(1)/t18);
v2_0=t19;
const t20=0;
const t21=32;
for (v3_0=t20;v3_0<t21;v3_0++) {
const t22=Math.fround(v3_0);
const t23=Math.fround(t22-Math.fround(15.25));
v4_0=t23;
const t24=Math.fround(v3_0);
const t25=Math.fround(t24-Math.fround(15.5));
v5_0=t25;
v6_0=Math.fround(1);
const t26=v3_0 & 1;
const t27=t26 === 1;
if (t27) {
const t28=-(Math.fround(1));
v6_0=t28;
} else {
}
const t29=at(4836,64,v3_0);
const t30=Math.fround(v6_0*Math.fround(0.70710677));
const t31=fn0(v4_0);
const t32=Math.fround(t30*t31);
const t33=Math.fround(t32*v2_0);
const t34=Math.fround(t33/v4_0);
f[t29]=t34;
const t35=add(v3_0,32);
const t36=at(4836,64,t35);
const t37=fn0(v5_0);
const t38=Math.fround(v6_0*t37);
const t39=Math.fround(t38*v2_0);
const t40=Math.fround(t39/v5_0);
f[t36]=t40;
}
return true;
}
function fn2(v0_0){
let v1_0,v2_0,v3_0,v4_0,v5_0,v6_0,v7_0,v8_0,v9_0,v10_0,v11_0,v12_0,v13_0,v14_0,v15_0,v16_0,v17_0;
const t41=v0_0 > 4800;
if (t41) {
const t42=-(Math.fround(1));
return t42;
} else {
}
const t43=at(4831,5,0);
const t44=f[t43];
v1_0=t44;
const t45=at(4831,5,1);
const t46=f[t45];
v2_0=t46;
const t47=at(4831,5,2);
const t48=f[t47];
v3_0=t48;
const t49=at(4831,5,3);
const t50=f[t49];
v4_0=t50;
const t51=at(4831,5,4);
const t52=f[t51];
v5_0=t52;
v6_0=Math.fround(0);
const t53=0;
const t54=v0_0;
for (v7_0=t53;v7_0<t54;v7_0++) {
const t55=add(v7_0,31);
const t56=at(0,4831,t55);
const t57=f[t56];
v8_0=t57;
const t58=Math.fround(v8_0*Math.fround(1.5351249));
const t59=Math.fround(t58+v1_0);
v9_0=t59;
const t60=-(Math.fround(2.6916962));
const t61=Math.fround(v8_0*t60);
const t62=Math.fround(v9_0*Math.fround(1.6906593));
const t63=Math.fround(t61+t62);
const t64=Math.fround(t63+v2_0);
v1_0=t64;
const t65=Math.fround(v8_0*Math.fround(1.1983929));
const t66=Math.fround(v9_0*Math.fround(0.73248076));
const t67=Math.fround(t65-t66);
v2_0=t67;
const t68=Math.fround(v9_0+v3_0);
v10_0=t68;
const t69=Math.fround(Math.fround(2)*v9_0);
const t70=Math.fround(v4_0-t69);
const t71=Math.fround(Math.fround(1.9900475)*v10_0);
const t72=Math.fround(t70+t71);
v3_0=t72;
const t73=Math.fround(Math.fround(0.99007225)*v10_0);
const t74=Math.fround(v9_0-t73);
v4_0=t74;
const t75=Math.fround(v10_0*v10_0);
const t76=Math.fround(v6_0+t75);
v6_0=t76;
v11_0=Math.fround(0);
v12_0=Math.fround(0);
v13_0=Math.fround(0);
const t77=0;
const t78=32;
for (v14_0=t77;v14_0<t78;v14_0++) {
const t79=add(v7_0,v14_0);
const t80=at(0,4831,t79);
const t81=f[t80];
v15_0=t81;
const t82=at(4836,64,v14_0);
const t83=f[t82];
const t84=Math.fround(v15_0*t83);
const t85=Math.fround(v11_0+t84);
v11_0=t85;
const t86=add(v14_0,32);
const t87=at(4836,64,t86);
const t88=f[t87];
const t89=Math.fround(v15_0*t88);
const t90=Math.fround(v12_0+t89);
v12_0=t90;
const t91=sub(31,v14_0);
const t92=at(4836,64,t91);
const t93=f[t92];
const t94=Math.fround(v15_0*t93);
const t95=Math.fround(v13_0+t94);
v13_0=t95;
}
const t96=Math.abs(v8_0);
const t97=Math.abs(v11_0);
const t98=fn4(t96,t97);
const t99=Math.abs(v12_0);
const t100=Math.abs(v13_0);
const t101=fn4(t99,t100);
const t102=fn4(t98,t101);
v16_0=t102;
const t103=fn4(v5_0,v16_0);
v5_0=t103;
}
const t104=0;
const t105=31;
for (v17_0=t104;v17_0<t105;v17_0++) {
const t106=at(0,4831,v17_0);
const t107=add(v17_0,v0_0);
const t108=at(0,4831,t107);
const t109=f[t108];
f[t106]=t109;
}
const t110=at(4831,5,0);
f[t110]=v1_0;
const t111=at(4831,5,1);
f[t111]=v2_0;
const t112=at(4831,5,2);
f[t112]=v3_0;
const t113=at(4831,5,3);
f[t113]=v4_0;
const t114=at(4831,5,4);
f[t114]=v5_0;
return v6_0;
}
function fn4(v0_0,v1_0){
const t115=v0_0 > v1_0;
if (t115) {
return v0_0;
} else {
}
return v1_0;
}
api["reset"]=function(){
if(arguments.length!==0) fail('abi.arity');
return fn1();
};
api["analyze"]=function(a0){
if(arguments.length!==1) fail('abi.arity');
return fn2(u32(a0));
};
return Object.freeze(api);
}

export const pcmOffset = 0;

export const meterOffset = 19324;
