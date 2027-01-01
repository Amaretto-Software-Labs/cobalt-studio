// Generated from scripts/motion.rime using scripts/build-motion.mjs.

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

function mulHigh(x,y){const a=x>>>16,b=x&65535,c=y>>>16,d=y&65535;return a*c+Math.floor((a*d+b*c+((b*d)>>>16))/65536);}
export const arenaBytes=320;
export function create(arena=new ArrayBuffer(arenaBytes)){
if(!(arena instanceof ArrayBuffer)||arena.resizable||arena.byteLength!==arenaBytes) fail('abi.arena');
const b=new Uint8Array(arena),u=new Uint32Array(arena),f=new Float32Array(arena);
const api=Object.create(null);
function fn0(v0_0){
const t0=fn14(v0_0,Math.fround(0),Math.fround(1));
return t0;
}
function fn1(v0_0){
const t1=Math.fround(v0_0*v0_0);
const t2=Math.fround(Math.fround(2)*v0_0);
const t3=Math.fround(Math.fround(3)-t2);
const t4=Math.fround(t1*t3);
return t4;
}
function fn2(v0_0,v1_0,v2_0,v3_0,v4_0){
let v5_0,v6_0,v7_0,v8_0;
const t5=fn0(v4_0);
v5_0=t5;
const t6=fn15(v0_0,v1_0,v5_0);
v6_0=t6;
const t7=fn15(v1_0,v2_0,v5_0);
v7_0=t7;
const t8=fn15(v2_0,v3_0,v5_0);
v8_0=t8;
const t9=fn15(v6_0,v7_0,v5_0);
const t10=fn15(v7_0,v8_0,v5_0);
const t11=fn15(t9,t10,v5_0);
return t11;
}
function fn3(v0_0,v1_0,v2_0,v3_0){
let v4_0,v5_0;
const t12=v2_0 <= Math.fround(0);
if (t12) {
return v0_0;
} else {
}
const t13=v2_0 >= Math.fround(1);
if (t13) {
return v1_0;
} else {
}
const t14=v3_0 === 3;
if (t14) {
return v0_0;
} else {
}
const t15=v3_0 === 2;
if (t15) {
const t16=Math.fround(Math.fround(1)-v2_0);
v4_0=t16;
const t17=Math.fround(v4_0*v4_0);
const t18=Math.fround(t17*v4_0);
const t19=Math.fround(t18*v4_0);
const t20=Math.fround(v2_0*Math.fround(630));
const t21=Math.fround(t20+Math.fround(90));
const t22=fn18(t21);
const t23=Math.fround(t19*t22);
const t24=Math.fround(Math.fround(1)-t23);
v5_0=t24;
const t25=fn15(v0_0,v1_0,v5_0);
return t25;
} else {
}
const t26=v3_0 === 1;
if (t26) {
const t27=fn1(v2_0);
const t28=fn15(v0_0,v1_0,t27);
return t28;
} else {
}
const t29=fn15(v0_0,v1_0,v2_0);
return t29;
}
function fn4(v0_0,v1_0,v2_0,v3_0){
const t30=v3_0 <= Math.fround(0);
if (t30) {
return Math.fround(1);
} else {
}
const t31=Math.fround(v1_0);
const t32=Math.fround(t31*v2_0);
const t33=Math.fround(v0_0-t32);
const t34=Math.fround(t33/v3_0);
const t35=fn0(t34);
const t36=fn1(t35);
return t36;
}
function fn5(v0_0,v1_0,v2_0){
const t37=v1_0 <= Math.fround(0);
if (t37) {
const t38=v2_0 <= v0_0;
if (t38) {
return Math.fround(1);
} else {
}
return Math.fround(0);
} else {
}
const t39=Math.fround(v0_0-v2_0);
const t40=Math.fround(t39/v1_0);
const t41=Math.fround(t40+Math.fround(0.5));
const t42=fn0(t41);
const t43=fn1(t42);
return t43;
}
function fn6(v0_0,v1_0,v2_0,v3_0){
const t44=v2_0 <= Math.fround(0);
let t45;
t45=t44;
if (!t45) {
const t46=v3_0 <= Math.fround(0);
t45=t46;
}
if (t45) {
return Math.fround(0);
} else {
}
const t47=Math.fround(v0_0-v1_0);
const t48=Math.fround(t47*Math.fround(1000));
const t49=Math.fround(Math.fround(24)*v2_0);
const t50=Math.fround(t49*v3_0);
const t51=Math.fround(t48/t50);
const t52=fn0(t51);
return t52;
}
function fn7(v0_0,v1_0,v2_0){
const t53=v1_0 === 0;
if (t53) {
return Math.fround(0);
} else {
}
const t54=Math.fround(v0_0);
const t55=Math.fround(t54*Math.fround(0.574));
const t56=Math.fround(v1_0);
const t57=Math.fround(t55/t56);
const t58=Math.fround(Math.fround(0.296)+t57);
const t59=Math.fround(v2_0*t58);
return t59;
}
function fn8(v0_0,v1_0,v2_0,v3_0,v4_0,v5_0,v6_0,v7_0,v8_0){
let v9_0,v10_0,v11_0,v12_0,v13_0,v14_0,v14_1;
const t60=v1_0 > 8;
let t61;
t61=t60;
if (!t61) {
const t62=v0_0 >= v1_0;
t61=t62;
}
let t63;
t63=t61;
if (!t63) {
const t64=v2_0 <= Math.fround(0);
t63=t64;
}
let t65;
t65=t63;
if (!t65) {
const t66=v3_0 <= Math.fround(0);
t65=t66;
}
if (t65) {
return false;
} else {
}
const t67=v6_0 <= Math.fround(0);
let t68;
t68=t67;
if (!t68) {
const t69=v7_0 <= Math.fround(0);
t68=t69;
}
if (t68) {
return false;
} else {
}
const t70=Math.fround(v3_0*Math.fround(0.574));
const t71=Math.fround(v1_0);
const t72=Math.fround(t70/t71);
v9_0=t72;
const t73=fn7(v0_0,v1_0,v3_0);
v10_0=t73;
const t74=fn6(v4_0,v5_0,v6_0,v7_0);
v11_0=t74;
v12_0=Math.fround(0);
let t75;
t75=v8_0;
if (t75) {
const t76=v11_0 >= Math.fround(1);
t75=t76;
}
if (t75) {
const t77=Math.fround(v4_0-v5_0);
const t78=Math.fround(v6_0*v7_0);
const t79=Math.fround(t78*Math.fround(0.024));
const t80=Math.fround(t77-t79);
v13_0=t80;
const t81=fn4(v13_0,0,Math.fround(0),Math.fround(12));
const t82=Math.fround(Math.fround(1)-t81);
v12_0=t82;
} else {
}
const t83=mul(v0_0,10);
if (t83>80||10>80-t83) fail('slice.bounds');
const t84=0+t83;
v14_0=t84;
v14_1=10;
const t85=v2_0 < v3_0;
if (t85) {
const t86=at(v14_0,v14_1,0);
const t87=Math.fround(v2_0*Math.fround(0.052));
f[t86]=t87;
const t88=at(v14_0,v14_1,1);
const t89=Math.fround(v9_0*Math.fround(0.28));
const t90=Math.fround(v10_0+t89);
f[t88]=t90;
const t91=at(v14_0,v14_1,3);
const t92=Math.fround(v9_0*Math.fround(0.53));
const t93=Math.fround(v3_0*Math.fround(0.159));
const t94=fn12(t92,t93);
f[t91]=t94;
const t95=at(v14_0,v14_1,5);
const t96=Math.fround(v9_0*Math.fround(0.1));
const t97=Math.fround(v10_0+t96);
f[t95]=t97;
const t98=at(v14_0,v14_1,6);
const t99=Math.fround(v9_0*Math.fround(0.24));
f[t98]=t99;
} else {
const t100=at(v14_0,v14_1,0);
const t101=Math.fround(v2_0*Math.fround(0.158));
f[t100]=t101;
const t102=at(v14_0,v14_1,1);
f[t102]=v10_0;
const t103=at(v14_0,v14_1,3);
const t104=Math.fround(v9_0*Math.fround(0.74));
const t105=Math.fround(v3_0*Math.fround(0.159));
const t106=fn12(t104,t105);
f[t103]=t106;
const t107=at(v14_0,v14_1,5);
const t108=at(v14_0,v14_1,3);
const t109=f[t108];
const t110=Math.fround(t109*Math.fround(0.5));
const t111=Math.fround(v10_0+t110);
f[t107]=t111;
const t112=at(v14_0,v14_1,6);
const t113=Math.fround(v9_0*Math.fround(0.42));
f[t112]=t113;
}
const t114=at(v14_0,v14_1,4);
const t115=Math.fround(v2_0*Math.fround(0.947));
const t116=at(v14_0,v14_1,0);
const t117=f[t116];
const t118=Math.fround(t115-t117);
f[t114]=t118;
const t119=at(v14_0,v14_1,2);
const t120=at(v14_0,v14_1,4);
const t121=f[t120];
const t122=Math.fround(v11_0*t121);
f[t119]=t122;
const t123=at(v14_0,v14_1,7);
f[t123]=v10_0;
const t124=at(v14_0,v14_1,8);
f[t124]=v11_0;
const t125=at(v14_0,v14_1,9);
f[t125]=v12_0;
return true;
}
function fn9(v0_0,v1_0){
let v2_0,v3_0;
const t126=Math.imul(v1_0,2654435761) >>> 0;
const t127=(v0_0+t126) >>> 0;
v2_0=t127;
const t128=v2_0 >>> 16;
const t129=(v2_0^t128) >>> 0;
const t130=Math.imul(t129,2246822519) >>> 0;
v3_0=t130;
const t131=v3_0 >>> 13;
const t132=(v3_0^t131) >>> 0;
const t133=t132 & 65535;
const t134=Math.fround(t133);
const t135=Math.fround(t134/Math.fround(32768));
const t136=Math.fround(t135-Math.fround(1));
return t136;
}
function fn10(v0_0){
const t137=(v0_0 >= 4294967295 ? 4294967295 : v0_0 > 0 ? Math.trunc(v0_0) : 0);
const t138=Math.fround(t137);
const t139=Math.fround(v0_0-t138);
const t140=Math.fround(t139*Math.fround(360));
const t141=fn18(t140);
return t141;
}
function fn11(v0_0,v1_0,v2_0,v3_0){
let v4_0,v5_0,v6_0,v7_0,v8_0,v9_0;
const t142=v3_0 < 2;
let t143;
t143=t142;
if (!t143) {
const t144=v2_0 >= v3_0;
t143=t144;
}
if (t143) {
return Math.fround(0);
} else {
}
const t145=Math.fround(v2_0);
const t146=Math.fround(t145/Math.fround(48000));
v4_0=t146;
const t147=Math.fround(v2_0);
const t148=sub(v3_0,1);
const t149=Math.fround(t148);
const t150=Math.fround(t147/t149);
v5_0=t150;
const t151=Math.fround(Math.fround(1)-v5_0);
v6_0=t151;
const t152=fn9(v1_0,v2_0);
v7_0=t152;
const t153=Math.fround(v2_0);
const t154=Math.fround(t153/Math.fround(12));
const t155=fn0(t154);
v8_0=t155;
const t156=v0_0 === 0;
if (t156) {
const t157=Math.fround(v8_0*v6_0);
const t158=Math.fround(t157*v6_0);
const t159=Math.fround(t158*v6_0);
const t160=Math.fround(t159*v6_0);
const t161=Math.fround(v7_0*Math.fround(0.68));
const t162=Math.fround(Math.fround(412)*v5_0);
const t163=Math.fround(Math.fround(1870)-t162);
const t164=Math.fround(v4_0*t163);
const t165=fn10(t164);
const t166=Math.fround(Math.fround(0.32)*t165);
const t167=Math.fround(t161+t166);
const t168=Math.fround(t160*t167);
return t168;
} else {
}
const t169=v0_0 === 1;
if (t169) {
const t170=Math.fround(v8_0*v6_0);
const t171=Math.fround(t170*v6_0);
const t172=Math.fround(t171*v6_0);
const t173=Math.fround(Math.fround(64)*v5_0);
const t174=Math.fround(Math.fround(142)-t173);
const t175=Math.fround(v4_0*t174);
const t176=fn10(t175);
const t177=Math.fround(Math.fround(0.78)*t176);
const t178=Math.fround(Math.fround(0.22)*v7_0);
const t179=Math.fround(t178*v6_0);
const t180=Math.fround(t177+t179);
const t181=Math.fround(t172*t180);
return t181;
} else {
}
const t182=Math.fround(v5_0*v6_0);
const t183=Math.fround(t182*Math.fround(4));
v9_0=t183;
const t184=Math.fround(v9_0*v9_0);
const t185=Math.fround(v7_0*Math.fround(0.59));
const t186=Math.fround(Math.fround(640)*v5_0);
const t187=Math.fround(Math.fround(172)+t186);
const t188=Math.fround(v4_0*t187);
const t189=fn10(t188);
const t190=Math.fround(t189*Math.fround(0.24));
const t191=Math.fround(t185+t190);
const t192=Math.fround(t184*t191);
return t192;
}
function fn12(v0_0,v1_0){
const t193=v0_0 < v1_0;
if (t193) {
return v0_0;
} else {
}
return v1_0;
}
function fn13(v0_0,v1_0){
const t194=v0_0 > v1_0;
if (t194) {
return v0_0;
} else {
}
return v1_0;
}
function fn14(v0_0,v1_0,v2_0){
const t195=fn13(v0_0,v1_0);
const t196=fn12(t195,v2_0);
return t196;
}
function fn15(v0_0,v1_0,v2_0){
const t197=Math.fround(v1_0-v0_0);
const t198=Math.fround(t197*v2_0);
const t199=Math.fround(v0_0+t198);
return t199;
}
function fn18(v0_0){
let v1_0,v2_0,v3_0;
v1_0=v0_0;
const t200=v1_0 < Math.fround(0);
if (t200) {
const t201=Math.fround(v1_0+Math.fround(360));
v1_0=t201;
} else {
}
const t202=v1_0 >= Math.fround(360);
if (t202) {
const t203=Math.fround(v1_0-Math.fround(360));
v1_0=t203;
} else {
}
const t204=v1_0 > Math.fround(270);
if (t204) {
const t205=Math.fround(v1_0-Math.fround(360));
v1_0=t205;
} else {
}
const t206=v1_0 > Math.fround(90);
if (t206) {
const t207=Math.fround(Math.fround(180)-v1_0);
v1_0=t207;
} else {
}
const t208=Math.fround(v1_0*Math.fround(0.017453292));
v2_0=t208;
const t209=Math.fround(v2_0*v2_0);
v3_0=t209;
const t210=Math.fround(v3_0*Math.fround(2.505e-8));
const t211=Math.fround(Math.fround(0.00000275573)-t210);
const t212=Math.fround(v3_0*t211);
const t213=Math.fround(Math.fround(0.0001984127)-t212);
const t214=Math.fround(v3_0*t213);
const t215=Math.fround(Math.fround(0.008333334)-t214);
const t216=Math.fround(v3_0*t215);
const t217=Math.fround(Math.fround(0.16666667)-t216);
const t218=Math.fround(v3_0*t217);
const t219=Math.fround(Math.fround(1)-t218);
const t220=Math.fround(v2_0*t219);
return t220;
}
api["path"]=function(a0,a1,a2,a3,a4){
if(arguments.length!==5) fail('abi.arity');
return fn2(f32(a0),f32(a1),f32(a2),f32(a3),f32(a4));
};
api["key"]=function(a0,a1,a2,a3){
if(arguments.length!==4) fail('abi.arity');
return fn3(f32(a0),f32(a1),f32(a2),u32(a3));
};
api["stagger"]=function(a0,a1,a2,a3){
if(arguments.length!==4) fail('abi.arity');
return fn4(f32(a0),u32(a1),f32(a2),f32(a3));
};
api["mask"]=function(a0,a1,a2){
if(arguments.length!==3) fail('abi.arity');
return fn5(f32(a0),f32(a1),f32(a2));
};
api["race"]=function(a0,a1,a2,a3){
if(arguments.length!==4) fail('abi.arity');
return fn6(f32(a0),f32(a1),f32(a2),f32(a3));
};
api["bar_top"]=function(a0,a1,a2){
if(arguments.length!==3) fail('abi.arity');
return fn7(u32(a0),u32(a1),f32(a2));
};
api["bar"]=function(a0,a1,a2,a3,a4,a5,a6,a7,a8){
if(arguments.length!==9) fail('abi.arity');
return fn8(u32(a0),u32(a1),f32(a2),f32(a3),f32(a4),f32(a5),f32(a6),f32(a7),bool(a8));
};
api["fx"]=function(a0,a1,a2,a3){
if(arguments.length!==4) fail('abi.arity');
return fn11(u32(a0),u32(a1),u32(a2),u32(a3));
};
return Object.freeze(api);
}

export const barOffset = 0;
