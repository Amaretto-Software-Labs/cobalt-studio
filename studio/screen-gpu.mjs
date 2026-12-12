// SPDX-License-Identifier: MIT
import { WIDTH, HEIGHT } from './film-settings.mjs';

let perspectiveRenderer;

function makeProjector() {
  const surface = document.createElement('canvas');
  surface.width = WIDTH;
  surface.height = HEIGHT;
  const gl = surface.getContext('webgl', { alpha: true, premultipliedAlpha: false, antialias: true, preserveDrawingBuffer: true });
  if (!gl) return null;

  const shaders = [
    [gl.VERTEX_SHADER, `
      attribute vec3 position;
      attribute vec2 texturePoint;
      varying vec2 uv;
      varying float pointDepth;
      void main() {
        gl_Position = vec4(position.xy, 0.0, position.z);
        uv = texturePoint;
        pointDepth = position.z;
      }`],
    [gl.FRAGMENT_SHADER, `
      precision mediump float;
      uniform sampler2D frame;
      uniform vec2 texel;
      uniform float aperture;
      varying vec2 uv;
      varying float pointDepth;
      void main() {
        float circle = min(7.0, abs(pointDepth - 1.0) * aperture * 42.0);
        vec2 radius = texel * circle;
        vec4 color = texture2D(frame, uv);
        gl_FragColor = (color * 3.0
          + texture2D(frame, uv + vec2(radius.x, 0.0))
          + texture2D(frame, uv - vec2(radius.x, 0.0))
          + texture2D(frame, uv + vec2(0.0, radius.y))
          + texture2D(frame, uv - vec2(0.0, radius.y))) / 7.0;
      }`],
  ];
  const program = gl.createProgram();
  for (const [type, source] of shaders) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  const position = gl.getAttribLocation(program, 'position');
  const texturePoint = gl.getAttribLocation(program, 'texturePoint');
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 3, gl.FLOAT, false, 20, 0);
  gl.enableVertexAttribArray(texturePoint);
  gl.vertexAttribPointer(texturePoint, 2, gl.FLOAT, false, 20, 12);
  const texel = gl.getUniformLocation(program, 'texel');
  const aperture = gl.getUniformLocation(program, 'aperture');
  const frame = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, frame);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  let frameWidth;
  let frameHeight;
  return {
    surface,
    isLost: () => gl.isContextLost(),
    draw(source, corners, region, bounds, depthOfField, size) {
      const left = (region.x - bounds.x) / bounds.width;
      const right = (region.x + region.width - bounds.x) / bounds.width;
      const top = (region.y - bounds.y) / bounds.height;
      const bottom = (region.y + region.height - bounds.y) / bounds.height;
      const coordinates = [[left, top], [right, top], [left, bottom], [right, bottom]];
      const vertices = new Float32Array(corners.flatMap(({ x, y, depth }, i) => [
        (x / size.width * 2 - 1) * depth, (1 - y / size.height * 2) * depth, depth, ...coordinates[i],
      ]));
      gl.viewport(0, 0, surface.width, surface.height);
      gl.clear(gl.COLOR_BUFFER_BIT);
      const width = source.videoWidth || source.width;
      const height = source.videoHeight || source.height;
      if (frameWidth !== width || frameHeight !== height) {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
        frameWidth = width;
        frameHeight = height;
      } else {
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, source);
      }
      gl.uniform2f(texel, 1 / bounds.width, 1 / bounds.height);
      gl.uniform1f(aperture, depthOfField);
      gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.DYNAMIC_DRAW);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
  };
}

export function drawProjected(ctx, source, corners, region, bounds, depthOfField, size) {
  if (!perspectiveRenderer || perspectiveRenderer.isLost()) perspectiveRenderer = makeProjector();
  if (!perspectiveRenderer) throw new Error('WebGL is required to render the perspective shots.');
  const { surface } = perspectiveRenderer;
  if (surface.width !== ctx.canvas.width || surface.height !== ctx.canvas.height) {
    surface.width = ctx.canvas.width;
    surface.height = ctx.canvas.height;
  }
  perspectiveRenderer.draw(source, corners, region, bounds, depthOfField, size);
  ctx.drawImage(surface, 0, 0, size.width, size.height);
}
