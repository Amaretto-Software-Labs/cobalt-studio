// SPDX-License-Identifier: MIT

const vertexSource = `
  attribute vec2 position;
  varying vec2 uv;
  void main() {
    uv = position * 0.5 + 0.5;
    gl_Position = vec4(position, 0.0, 1.0);
  }
`;

const fragmentSource = `
  precision highp float;
  varying vec2 uv;
  uniform sampler2D mask;
  uniform sampler2D horizontalBlur;
  uniform vec2 texel;
  uniform vec3 fill;
  uniform vec3 accent;
  uniform float intensity;
  uniform float phase;
  uniform float radius;
  uniform int pass;

  float blur(sampler2D source, vec2 stepSize) {
    return texture2D(source, uv).a * 0.227027
      + (texture2D(source, uv + stepSize * 1.384615).a
        + texture2D(source, uv - stepSize * 1.384615).a) * 0.316216
      + (texture2D(source, uv + stepSize * 3.230769).a
        + texture2D(source, uv - stepSize * 3.230769).a) * 0.070270;
  }

  uniform vec2 gradientRange;
  void main() {
    float glyph = texture2D(mask, uv).a;
    if (pass == 0) {
      gl_FragColor = vec4(0.0, 0.0, 0.0, blur(mask, vec2(texel.x * radius, 0.0)));
    } else if (pass == 1) {
      float position = (uv.x - gradientRange.x) / gradientRange.y + (0.5 - uv.y) * 0.15;
      float sweep = max(0.0, 1.0 - 2.0 * abs(position - (0.5 - 0.7 * cos(phase))));
      gl_FragColor = vec4(mix(fill, accent, sweep * intensity), glyph);
    } else {
      float glow = blur(horizontalBlur, vec2(0.0, texel.y * radius))
        * intensity * (0.8 + 0.2 * cos(phase)) * (1.0 - glyph);
      float alpha = glyph + glow;
      vec3 color = (fill * glyph + accent * glow) / max(alpha, 0.0001);
      gl_FragColor = vec4(color, alpha);
    }
  }
`;

function linkShader(gl) {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertexSource], [gl.FRAGMENT_SHADER, fragmentSource]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  return program;
}

function createTexture(gl, unit) {
  const texture = gl.createTexture();
  gl.activeTexture(unit);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return texture;
}

function rgb(color) {
  return [1, 3, 5].map(start => Number.parseInt(color.slice(start, start + 2), 16) / 255);
}

function createTextShader() {
  const surface = document.createElement('canvas');
  const gl = surface.getContext('webgl', { alpha: true, antialias: false, premultipliedAlpha: false });
  if (!gl) throw new Error('WebGL is required to render text shaders.');
  const program = linkShader(gl);
  gl.useProgram(program);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const position = gl.getAttribLocation(program, 'position');
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
  const uniforms = Object.fromEntries(['mask', 'horizontalBlur', 'texel', 'fill', 'accent', 'intensity', 'phase',
    'radius', 'pass', 'gradientRange'].map(key => [key, gl.getUniformLocation(program, key)]));
  const mask = createTexture(gl, gl.TEXTURE0);
  const blur = createTexture(gl, gl.TEXTURE1);
  const framebuffer = gl.createFramebuffer();
  gl.uniform1i(uniforms.mask, 0);
  gl.uniform1i(uniforms.horizontalBlur, 1);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  let blurWidth = 0;
  let blurHeight = 0;

  function setUpBlur(width, height) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    // Keep the output texture unbound while writing it in the first pass.
    gl.activeTexture(gl.TEXTURE1);
    if (blurWidth !== width || blurHeight !== height) {
      gl.bindTexture(gl.TEXTURE_2D, blur);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, blur, 0);
      blurWidth = width;
      blurHeight = height;
    }
    gl.bindTexture(gl.TEXTURE_2D, mask);
  }

  function draw(glyphs, style, radius, phase, gradientLeft, gradientWidth) {
    const { width, height } = glyphs;
    if (surface.width !== width) surface.width = width;
    if (surface.height !== height) surface.height = height;
    gl.viewport(0, 0, width, height);
    gl.activeTexture(gl.TEXTURE0);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, glyphs);
    gl.uniform2f(uniforms.texel, 1 / width, 1 / height);
    gl.uniform3fv(uniforms.fill, rgb(style.color));
    gl.uniform3fv(uniforms.accent, rgb(style.color2));
    gl.uniform1f(uniforms.phase, phase);
    gl.uniform1f(uniforms.intensity, style.intensity);
    gl.uniform1f(uniforms.radius, radius);
    gl.uniform2f(uniforms.gradientRange, gradientLeft, gradientWidth);
    const glow = style.preset === 'glow';
    if (glow) {
      setUpBlur(width, height);
      gl.uniform1i(uniforms.pass, 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindTexture(gl.TEXTURE_2D, blur);
    } else {
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, mask);
    }
    gl.uniform1i(uniforms.pass, glow ? 2 : 1);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    return surface;
  }

  return { draw, isLost: () => gl.isContextLost() };
}

let shader;
export function shadeTextMask(...args) {
  if (!shader || shader.isLost()) shader = createTextShader();
  return shader.draw(...args);
}
