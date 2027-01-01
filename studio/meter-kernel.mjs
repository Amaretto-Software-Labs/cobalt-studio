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
function fn2(v0_0,v1_0,v2_0,v3_0){
const t41=Math.abs(v0_0);
const t42=Math.abs(v1_0);
const t43=fn6(t41,t42);
const t44=Math.abs(v2_0);
const t45=Math.abs(v3_0);
const t46=fn6(t44,t45);
const t47=fn6(t43,t46);
return t47;
}
function fn3(v0_0,v1_0,v2_0,v3_0){
let v4_0,v5_0,v6_0,v7_0,v8_0,v9_0,v10_0,v11_0,v12_0,v13_0,v14_0,v15_0,v16_0,v17_0;
const t48=add(v0_0,1);
v4_0=t48;
const t49=v4_0 === v1_0;
if (t49) {
v4_0=v0_0;
} else {
}
v5_0=Math.fround(0);
v6_0=Math.fround(0);
v7_0=Math.fround(0);
v8_0=Math.fround(0);
v9_0=Math.fround(0);
v10_0=Math.fround(0);
const t50=0;
const t51=32;
for (v11_0=t50;v11_0<t51;v11_0++) {
const t52=add(v0_0,v11_0);
const t53=at(0,4831,t52);
const t54=f[t53];
v12_0=t54;
const t55=add(v4_0,v11_0);
const t56=at(0,4831,t55);
const t57=f[t56];
v13_0=t57;
const t58=at(4836,64,v11_0);
const t59=f[t58];
v14_0=t59;
const t60=add(32,v11_0);
const t61=at(4836,64,t60);
const t62=f[t61];
v15_0=t62;
const t63=sub(31,v11_0);
const t64=at(4836,64,t63);
const t65=f[t64];
v16_0=t65;
const t66=Math.fround(v12_0*v14_0);
const t67=Math.fround(v5_0+t66);
v5_0=t67;
const t68=Math.fround(v13_0*v14_0);
const t69=Math.fround(v8_0+t68);
v8_0=t69;
const t70=Math.fround(v12_0*v15_0);
const t71=Math.fround(v6_0+t70);
v6_0=t71;
const t72=Math.fround(v13_0*v15_0);
const t73=Math.fround(v9_0+t72);
v9_0=t73;
const t74=Math.fround(v12_0*v16_0);
const t75=Math.fround(v7_0+t74);
v7_0=t75;
const t76=Math.fround(v13_0*v16_0);
const t77=Math.fround(v10_0+t76);
v10_0=t77;
}
const t78=fn2(v2_0,v5_0,v6_0,v7_0);
const t79=fn6(v3_0,t78);
v17_0=t79;
const t80=v0_0 === v4_0;
if (t80) {
return v17_0;
} else {
}
const t81=add(v4_0,31);
const t82=at(0,4831,t81);
const t83=f[t82];
const t84=fn2(t83,v8_0,v9_0,v10_0);
const t85=fn6(v17_0,t84);
return t85;
}
function fn4(v0_0){
let v1_0,v1_1,v2_0,v3_0,v4_0,v5_0,v6_0,v7_0,v8_0,v9_0,v10_0,v11_0,v12_0;
const t86=v0_0 > 4800;
if (t86) {
const t87=-(Math.fround(1));
return t87;
} else {
}
const t88=v0_0 === 0;
if (t88) {
return Math.fround(0);
} else {
}
if (0>5||5>5-0) fail('slice.bounds');
const t89=4831+0;
v1_0=t89;
v1_1=5;
const t90=at(v1_0,v1_1,0);
const t91=f[t90];
v2_0=t91;
const t92=at(v1_0,v1_1,1);
const t93=f[t92];
v3_0=t93;
const t94=at(v1_0,v1_1,2);
const t95=f[t94];
v4_0=t95;
const t96=at(v1_0,v1_1,3);
const t97=f[t96];
v5_0=t97;
const t98=at(v1_0,v1_1,4);
const t99=f[t98];
v6_0=t99;
v7_0=Math.fround(0);
const t100=0;
const t101=v0_0;
for (v8_0=t100;v8_0<t101;v8_0++) {
const t102=add(v8_0,31);
const t103=at(0,4831,t102);
const t104=f[t103];
v9_0=t104;
const t105=Math.fround(v9_0*Math.fround(1.5351249));
const t106=Math.fround(t105+v2_0);
v10_0=t106;
const t107=-(Math.fround(2.6916962));
const t108=Math.fround(v9_0*t107);
const t109=Math.fround(v10_0*Math.fround(1.6906593));
const t110=Math.fround(t108+t109);
const t111=Math.fround(t110+v3_0);
v2_0=t111;
const t112=Math.fround(v9_0*Math.fround(1.1983929));
const t113=Math.fround(v10_0*Math.fround(0.73248076));
const t114=Math.fround(t112-t113);
v3_0=t114;
const t115=Math.fround(v10_0+v4_0);
v11_0=t115;
const t116=Math.fround(Math.fround(2)*v10_0);
const t117=Math.fround(v5_0-t116);
const t118=Math.fround(Math.fround(1.9900475)*v11_0);
const t119=Math.fround(t117+t118);
v4_0=t119;
const t120=Math.fround(Math.fround(0.99007225)*v11_0);
const t121=Math.fround(v10_0-t120);
v5_0=t121;
const t122=Math.fround(v11_0*v11_0);
const t123=Math.fround(v7_0+t122);
v7_0=t123;
const t124=v8_0 & 1;
const t125=t124 === 0;
if (t125) {
const t126=fn3(v8_0,v0_0,v9_0,v6_0);
v6_0=t126;
} else {
}
}
const t127=0;
const t128=31;
for (v12_0=t127;v12_0<t128;v12_0++) {
const t129=at(0,4831,v12_0);
const t130=add(v12_0,v0_0);
const t131=at(0,4831,t130);
const t132=f[t131];
f[t129]=t132;
}
const t133=at(v1_0,v1_1,0);
f[t133]=v2_0;
const t134=at(v1_0,v1_1,1);
f[t134]=v3_0;
const t135=at(v1_0,v1_1,2);
f[t135]=v4_0;
const t136=at(v1_0,v1_1,3);
f[t136]=v5_0;
const t137=at(v1_0,v1_1,4);
f[t137]=v6_0;
return v7_0;
}
function fn6(v0_0,v1_0){
const t138=v0_0 > v1_0;
if (t138) {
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
return fn4(u32(a0));
};
return Object.freeze(api);
}

export const pcmOffset = 0;

export const meterOffset = 19324;
