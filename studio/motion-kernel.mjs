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
let v9_0,v10_0,v11_0,v12_0,v13_0,v14_0,v15_0,v16_0,v17_0,v18_0,v19_0,v20_0;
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
const t70=mul(v0_0,10);
v9_0=t70;
const t71=Math.fround(v3_0*Math.fround(0.574));
const t72=Math.fround(v1_0);
const t73=Math.fround(t71/t72);
v10_0=t73;
const t74=fn7(v0_0,v1_0,v3_0);
v11_0=t74;
const t75=Math.fround(v2_0*Math.fround(0.158));
v12_0=t75;
v13_0=v11_0;
const t76=Math.fround(v10_0*Math.fround(0.74));
const t77=Math.fround(v3_0*Math.fround(0.159));
const t78=fn12(t76,t77);
v14_0=t78;
const t79=Math.fround(v14_0*Math.fround(0.5));
const t80=Math.fround(v13_0+t79);
v15_0=t80;
const t81=Math.fround(v10_0*Math.fround(0.42));
v16_0=t81;
const t82=v2_0 < v3_0;
if (t82) {
const t83=Math.fround(v2_0*Math.fround(0.052));
v12_0=t83;
const t84=Math.fround(v10_0*Math.fround(0.28));
const t85=Math.fround(v11_0+t84);
v13_0=t85;
const t86=Math.fround(v10_0*Math.fround(0.53));
const t87=Math.fround(v3_0*Math.fround(0.159));
const t88=fn12(t86,t87);
v14_0=t88;
const t89=Math.fround(v10_0*Math.fround(0.1));
const t90=Math.fround(v11_0+t89);
v15_0=t90;
const t91=Math.fround(v10_0*Math.fround(0.24));
v16_0=t91;
} else {
}
const t92=Math.fround(v2_0*Math.fround(0.947));
const t93=Math.fround(t92-v12_0);
v17_0=t93;
const t94=fn6(v4_0,v5_0,v6_0,v7_0);
v18_0=t94;
const t95=Math.fround(v4_0-v5_0);
const t96=Math.fround(v6_0*v7_0);
const t97=Math.fround(t96*Math.fround(0.024));
const t98=Math.fround(t95-t97);
v19_0=t98;
v20_0=Math.fround(0);
let t99;
t99=v8_0;
if (t99) {
const t100=v18_0 >= Math.fround(1);
t99=t100;
}
if (t99) {
const t101=fn4(v19_0,0,Math.fround(0),Math.fround(12));
const t102=Math.fround(Math.fround(1)-t101);
v20_0=t102;
} else {
}
const t103=at(0,80,v9_0);
f[t103]=v12_0;
const t104=add(v9_0,1);
const t105=at(0,80,t104);
f[t105]=v13_0;
const t106=add(v9_0,2);
const t107=at(0,80,t106);
const t108=Math.fround(v18_0*v17_0);
f[t107]=t108;
const t109=add(v9_0,3);
const t110=at(0,80,t109);
f[t110]=v14_0;
const t111=add(v9_0,4);
const t112=at(0,80,t111);
f[t112]=v17_0;
const t113=add(v9_0,5);
const t114=at(0,80,t113);
f[t114]=v15_0;
const t115=add(v9_0,6);
const t116=at(0,80,t115);
f[t116]=v16_0;
const t117=add(v9_0,7);
const t118=at(0,80,t117);
f[t118]=v11_0;
const t119=add(v9_0,8);
const t120=at(0,80,t119);
f[t120]=v18_0;
const t121=add(v9_0,9);
const t122=at(0,80,t121);
f[t122]=v20_0;
return true;
}
function fn9(v0_0,v1_0){
let v2_0,v3_0;
const t123=Math.imul(v1_0,2654435761) >>> 0;
const t124=(v0_0+t123) >>> 0;
v2_0=t124;
const t125=v2_0 >>> 16;
const t126=(v2_0^t125) >>> 0;
const t127=Math.imul(t126,2246822519) >>> 0;
v3_0=t127;
const t128=v3_0 >>> 13;
const t129=(v3_0^t128) >>> 0;
const t130=t129 & 65535;
const t131=Math.fround(t130);
const t132=Math.fround(t131/Math.fround(32768));
const t133=Math.fround(t132-Math.fround(1));
return t133;
}
function fn10(v0_0){
const t134=(v0_0 >= 4294967295 ? 4294967295 : v0_0 > 0 ? Math.trunc(v0_0) : 0);
const t135=Math.fround(t134);
const t136=Math.fround(v0_0-t135);
const t137=Math.fround(t136*Math.fround(360));
const t138=fn18(t137);
return t138;
}
function fn11(v0_0,v1_0,v2_0,v3_0){
let v4_0,v5_0,v6_0,v7_0,v8_0,v9_0;
const t139=v3_0 < 2;
let t140;
t140=t139;
if (!t140) {
const t141=v2_0 >= v3_0;
t140=t141;
}
if (t140) {
return Math.fround(0);
} else {
}
const t142=Math.fround(v2_0);
const t143=Math.fround(t142/Math.fround(48000));
v4_0=t143;
const t144=Math.fround(v2_0);
const t145=sub(v3_0,1);
const t146=Math.fround(t145);
const t147=Math.fround(t144/t146);
v5_0=t147;
const t148=Math.fround(Math.fround(1)-v5_0);
v6_0=t148;
const t149=fn9(v1_0,v2_0);
v7_0=t149;
const t150=Math.fround(v2_0);
const t151=Math.fround(t150/Math.fround(12));
const t152=fn0(t151);
v8_0=t152;
const t153=v0_0 === 0;
if (t153) {
const t154=Math.fround(v8_0*v6_0);
const t155=Math.fround(t154*v6_0);
const t156=Math.fround(t155*v6_0);
const t157=Math.fround(t156*v6_0);
const t158=Math.fround(v7_0*Math.fround(0.68));
const t159=Math.fround(Math.fround(412)*v5_0);
const t160=Math.fround(Math.fround(1870)-t159);
const t161=Math.fround(v4_0*t160);
const t162=fn10(t161);
const t163=Math.fround(Math.fround(0.32)*t162);
const t164=Math.fround(t158+t163);
const t165=Math.fround(t157*t164);
return t165;
} else {
}
const t166=v0_0 === 1;
if (t166) {
const t167=Math.fround(v8_0*v6_0);
const t168=Math.fround(t167*v6_0);
const t169=Math.fround(t168*v6_0);
const t170=Math.fround(Math.fround(64)*v5_0);
const t171=Math.fround(Math.fround(142)-t170);
const t172=Math.fround(v4_0*t171);
const t173=fn10(t172);
const t174=Math.fround(Math.fround(0.78)*t173);
const t175=Math.fround(Math.fround(0.22)*v7_0);
const t176=Math.fround(t175*v6_0);
const t177=Math.fround(t174+t176);
const t178=Math.fround(t169*t177);
return t178;
} else {
}
const t179=Math.fround(v5_0*v6_0);
const t180=Math.fround(t179*Math.fround(4));
v9_0=t180;
const t181=Math.fround(v9_0*v9_0);
const t182=Math.fround(v7_0*Math.fround(0.59));
const t183=Math.fround(Math.fround(640)*v5_0);
const t184=Math.fround(Math.fround(172)+t183);
const t185=Math.fround(v4_0*t184);
const t186=fn10(t185);
const t187=Math.fround(t186*Math.fround(0.24));
const t188=Math.fround(t182+t187);
const t189=Math.fround(t181*t188);
return t189;
}
function fn12(v0_0,v1_0){
const t190=v0_0 < v1_0;
if (t190) {
return v0_0;
} else {
}
return v1_0;
}
function fn13(v0_0,v1_0){
const t191=v0_0 > v1_0;
if (t191) {
return v0_0;
} else {
}
return v1_0;
}
function fn14(v0_0,v1_0,v2_0){
const t192=fn13(v0_0,v1_0);
const t193=fn12(t192,v2_0);
return t193;
}
function fn15(v0_0,v1_0,v2_0){
const t194=Math.fround(v1_0-v0_0);
const t195=Math.fround(t194*v2_0);
const t196=Math.fround(v0_0+t195);
return t196;
}
function fn18(v0_0){
let v1_0,v2_0,v3_0;
v1_0=v0_0;
const t197=v1_0 < Math.fround(0);
if (t197) {
const t198=Math.fround(v1_0+Math.fround(360));
v1_0=t198;
} else {
}
const t199=v1_0 >= Math.fround(360);
if (t199) {
const t200=Math.fround(v1_0-Math.fround(360));
v1_0=t200;
} else {
}
const t201=v1_0 > Math.fround(270);
if (t201) {
const t202=Math.fround(v1_0-Math.fround(360));
v1_0=t202;
} else {
}
const t203=v1_0 > Math.fround(90);
if (t203) {
const t204=Math.fround(Math.fround(180)-v1_0);
v1_0=t204;
} else {
}
const t205=Math.fround(v1_0*Math.fround(0.017453292));
v2_0=t205;
const t206=Math.fround(v2_0*v2_0);
v3_0=t206;
const t207=Math.fround(v3_0*Math.fround(2.505e-8));
const t208=Math.fround(Math.fround(0.00000275573)-t207);
const t209=Math.fround(v3_0*t208);
const t210=Math.fround(Math.fround(0.0001984127)-t209);
const t211=Math.fround(v3_0*t210);
const t212=Math.fround(Math.fround(0.008333334)-t211);
const t213=Math.fround(v3_0*t212);
const t214=Math.fround(Math.fround(0.16666667)-t213);
const t215=Math.fround(v3_0*t214);
const t216=Math.fround(Math.fround(1)-t215);
const t217=Math.fround(v2_0*t216);
return t217;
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
