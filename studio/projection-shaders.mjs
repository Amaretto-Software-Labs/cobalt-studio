// SPDX-License-Identifier: MIT
export const vertex = `#version 300 es
precision highp float;
in vec3 position;
in vec2 uv;
uniform float aspect;
uniform vec3 lamp;
uniform bool shadowPass;
uniform bool useStageCamera;
uniform mat4 stageCamera;
out vec2 tex;
out vec3 world;
vec4 perspective(vec2 xy, float distance, float farPlane) {
  const float nearPlane = 0.025;
  return vec4(xy, ((farPlane + nearPlane) * distance - 2.0 * farPlane * nearPlane) / (farPlane - nearPlane), distance);
}
vec4 lightView(vec3 p) {
  vec3 forward = normalize(vec3(aspect * 0.5, 0.5, -0.36) - lamp);
  vec3 right = normalize(cross(forward, vec3(0,1,0)));
  vec3 down = cross(right, forward);
  vec3 delta = p - lamp;
  return perspective(vec2(dot(delta, right), -dot(delta, down)) * 0.58, dot(delta,forward), 25.0);
}
out vec4 lightClip;
void main() {
  tex = uv;
  world = position;
  lightClip = lightView(position);
  float distance = 3.5 * max(aspect, 1.0);
  vec2 centered = vec2(2.0 * position.x / aspect - 1.0, 1.0 - 2.0 * position.y);
  gl_Position = shadowPass ? lightClip : useStageCamera ? stageCamera * vec4(position,1.0) : perspective(centered * distance, distance - position.z, 40.0);
}`;

export const fragment = `#version 300 es
precision highp float;
uniform sampler2D source;
uniform highp sampler2D shadowMap;
uniform sampler2D casterMap;
uniform float objectId;
uniform vec4 crop;
uniform vec2 sourceSize;
uniform vec2 panelSize;
uniform vec3 lamp;
uniform float intensity;
uniform float opacity;
uniform float blur;
uniform bool chrome;
uniform bool ground;
uniform bool lit;
uniform bool receive;
uniform bool shadowPass;
in vec2 tex;
in vec3 world;
in vec4 lightClip;
out vec4 color;

float shadowAt() {
  if (!receive || lightClip.w <= 0.0 || intensity <= 0.0) return 0.0;
  vec3 q = lightClip.xyz / lightClip.w * 0.5 + 0.5;
  if (any(lessThan(q, vec3(0.0))) || any(greaterThan(q, vec3(1.0)))) return 0.0;
  // Slope bias prevents a receiver from shadowing itself at oblique angles.
  float bias = max(0.000035, min(0.001, 2.0 * fwidth(q.z)));
  // Store the casting surface and opacity beside depth. A tilted screen must never
  // darken its own pixels when neighbouring map samples sit at a different depth.
  float radius = ground ? 5.0 : 3.0;
  vec2 texel = 1.0 / vec2(textureSize(shadowMap, 0));
  float blocked = 0.0;
  for (int i = 0; i < 24; ++i) {
    float index = float(i) + 0.5;
    float angle = index * 2.399963;
    vec2 uv = q.xy + texel * radius * sqrt(index/24.0) * vec2(cos(angle),sin(angle));
    vec2 caster = texture(casterMap,uv).rg;
    float other = step(0.5/255.0, abs(caster.r - objectId));
    blocked += other * caster.g * step(texture(shadowMap, uv).r + bias, q.z);
  }
  return blocked * intensity / 24.0;
}

vec4 windowPixel() {
  // Window chrome is measured in panel space, so its controls rotate with the screen.
  vec2 px = tex * panelSize;
  float bar = panelSize.y * 0.06;
  float rim = min(panelSize.x,panelSize.y) * 0.005;
  vec2 lo = vec2(-rim,-bar), hi = panelSize + rim;
  float radius = min(panelSize.x,panelSize.y) * 0.016;
  vec2 d = abs(px - (lo + hi) * 0.5) - ((hi - lo) * 0.5 - radius);
  if (length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) > radius) discard;
  if (any(lessThan(px,vec2(0))) || any(greaterThan(px,panelSize))) {
    vec3 fill = vec3(0.11, 0.14, 0.18);
    for (int i = 0; i < 3; i++) {
      vec2 center = vec2(bar * (0.53 + 0.48 * float(i)), -bar * 0.49);
      vec3 dotColor = i == 0 ? vec3(1.0,0.38,0.36) : (i == 1 ? vec3(1.0,0.74,0.18) : vec3(0.16,0.78,0.25));
      fill = mix(fill, dotColor, 1.0 - smoothstep(bar * 0.16, bar * 0.20, length(px-center)));
    }
    return vec4(fill,1);
  }
  return vec4(0);
}

void main() {
  if (ground) {
    float alpha = shadowAt() * 0.48;
    if (alpha <= 0.0) discard;
    color = vec4(0.008,0.015,0.035,alpha);
    return;
  }
  vec4 pixel = chrome ? windowPixel() : vec4(0);
  if (pixel.a == 0.0) {
    vec2 sampleUV = crop.xy + clamp(tex,0.0,1.0) * crop.zw;
    vec2 low = crop.xy + 0.5/sourceSize, high = max(low,crop.xy+crop.zw-0.5/sourceSize);
    pixel = texture(source,clamp(sampleUV,low,high));
    if (blur > 0.01 && !shadowPass) {
      const float weights[5] = float[5](1.0,4.0,6.0,4.0,1.0);
      vec4 sum = vec4(0);
      for (int y = 0; y < 5; y++) {
        for (int x = 0; x < 5; x++) {
          vec2 offset = vec2(x-2,y-2) * 0.35 * blur * crop.zw / panelSize;
          sum += texture(source,clamp(sampleUV + offset,low,high)) * weights[x] * weights[y];
        }
      }
      pixel = sum / 256.0;
    }
  }
  pixel.a *= opacity;
  if (pixel.a < (shadowPass ? 0.12 : 0.004)) discard;
  if (shadowPass) { color = vec4(objectId,pixel.a,0,1); return; }
  vec3 normal = normalize(cross(dFdx(world), dFdy(world)));
  float falloff = lit ? 0.24 * intensity * (1.0 - abs(dot(normal,normalize(lamp-world)))) : 0.0;
  pixel.rgb *= (1.0 - falloff) * (1.0 - 0.50 * shadowAt());
  color = pixel;
}`;
