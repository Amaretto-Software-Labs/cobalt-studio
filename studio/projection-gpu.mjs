// SPDX-License-Identifier: MIT
// Both passes use the same world-space mesh. The shadow map is rendered from the light.
import { vertex, fragment } from './projection-shaders.mjs';

function buildProgram(gl) {
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ]) {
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

function texture(gl, filter) {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return t;
}

export function meshGrid(surface, size) {
  const cols = surface.surface === 'curved' ? 24 : 10,
    rows = 8;
  const rim = Math.min(surface.width * size.width, surface.height * size.height) * 0.005;
  const us = Array.from({ length: cols + 1 }, (_, i) => i / cols);
  const vs = Array.from({ length: rows + 1 }, (_, i) => i / rows);
  if (surface.desktopFrame) {
    us.unshift(-rim / (size.width * surface.width));
    us.push(1 + rim / (size.width * surface.width));
    vs.unshift(-0.06);
    vs.push(1 + rim / (size.height * surface.height));
  }
  return { us, vs };
}

function vertices(entry, size, point) {
  const { surface } = entry;
  const { us, vs } = meshGrid(surface, size);
  const grid = vs.map((v) => us.map((u) => [...point(surface, u, v, size).map((n) => n / size.height), u, v]));
  const data = [];
  for (let y = 1; y < vs.length; y++)
    for (let x = 1; x < us.length; x++) {
      const a = grid[y - 1][x - 1],
        b = grid[y - 1][x],
        c = grid[y][x],
        d = grid[y][x - 1];
      data.push(...a, ...b, ...c, ...a, ...c, ...d);
    }
  return new Float32Array(data);
}

const renderers = new WeakMap();
function createRenderer() {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', { alpha: true, depth: true, antialias: true, premultipliedAlpha: true });
  if (!gl) throw new Error('Projection surfaces require WebGL 2.');
  const program = buildProgram(gl);
  gl.useProgram(program);
  const uniform = {};
  for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) {
    const { name } = gl.getActiveUniform(program, i);
    uniform[name] = gl.getUniformLocation(program, name);
  }
  const vbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  for (const [name, n, offset] of [
    ['position', 3, 0],
    ['uv', 2, 12],
  ]) {
    const slot = gl.getAttribLocation(program, name);
    gl.enableVertexAttribArray(slot);
    gl.vertexAttribPointer(slot, n, gl.FLOAT, false, 20, offset);
  }
  const shadow = texture(gl, gl.NEAREST),
    resolution = 1024;
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.DEPTH_COMPONENT24,
    resolution,
    resolution,
    0,
    gl.DEPTH_COMPONENT,
    gl.UNSIGNED_INT,
    null
  );
  const owners = texture(gl, gl.NEAREST);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, resolution, resolution, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  const target = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, target);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shadow, 0);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, owners, 0);
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
    throw new Error('Could not create the projection shadow map.');
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  const placeholder = texture(gl, gl.NEAREST);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 0]));
  gl.uniform1i(uniform.source, 0);
  gl.uniform1i(uniform.shadowMap, 1);
  gl.uniform1i(uniform.casterMap, 2);
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const textures = [];

  function draw(item, size) {
    const { surface, image, region, alpha, data, tex } = item;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    const w = image.videoWidth || image.width,
      h = image.videoHeight || image.height;
    gl.uniform1f(uniform.objectId, item.objectId);
    gl.uniform4f(uniform.crop, region.x / w, region.y / h, region.width / w, region.height / h);
    gl.uniform2f(uniform.sourceSize, w, h);
    gl.uniform2f(uniform.panelSize, surface.width * size.width, surface.height * size.height);
    gl.uniform1i(uniform.chrome, Boolean(surface.desktopFrame));
    gl.uniform1i(uniform.receive, Boolean(surface.receiveShadow));
    gl.uniform1i(uniform.lit, surface.source.type !== 'element');
    gl.uniform1f(uniform.opacity, alpha);
    gl.uniform1f(uniform.blur, surface.focusBlur ?? 0);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STREAM_DRAW);
    gl.drawArrays(gl.TRIANGLES, 0, data.length / 5);
  }

  return {
    canvas,
    gl,
    paint(entries, size, light, point, stage) {
      const viewport = stage?.viewport ?? size;
      if (canvas.width !== viewport.width) canvas.width = viewport.width;
      if (canvas.height !== viewport.height) canvas.height = viewport.height;
      const aspect = size.width / size.height;
      gl.uniform1f(uniform.aspect, aspect);
      gl.uniform1i(uniform.useStageCamera, Boolean(stage));
      if (stage) gl.uniformMatrix4fv(uniform.stageCamera, false, stage.matrix);
      gl.uniform3f(uniform.lamp, light.x * aspect, light.y, light.z);
      gl.uniform1f(uniform.intensity, light.intensity);
      gl.activeTexture(gl.TEXTURE0);
      const sources = new Map();
      const items = entries.map((entry, index) => {
        let tex = sources.get(entry.image);
        if (!tex) {
          const index = sources.size;
          tex = textures[index] ??= texture(gl, gl.LINEAR);
          gl.bindTexture(gl.TEXTURE_2D, tex);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, entry.image);
          sources.set(entry.image, tex);
        }
        return { ...entry, objectId: (index + 1) / 255, tex, data: vertices(entry, size, point) };
      });
      while (textures.length > sources.size) gl.deleteTexture(textures.pop());
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, placeholder);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, placeholder);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, target);
      gl.viewport(0, 0, resolution, resolution);
      gl.disable(gl.BLEND);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniform1i(uniform.ground, 0);
      gl.uniform1i(uniform.shadowPass, 1);
      if (light.intensity) for (const item of items) if (item.surface.castShadow) draw(item, size);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, viewport.width, viewport.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, shadow);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, owners);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, placeholder);
      gl.uniform1i(uniform.shadowPass, 0);
      gl.enable(gl.BLEND);
      if (light.intensity) {
        gl.uniform1i(uniform.receive, 1);
        gl.uniform1i(uniform.ground, 1);
        gl.uniform1f(uniform.objectId, 0);
        const ground = [-8, -8, 8, -8, 8, 8, -8, -8, 8, 8, -8, 8].reduce((data, x, i, xy) => {
          if (i % 2 === 0) data.push(x * aspect, xy[i + 1], -0.36, 0, 0);
          return data;
        }, []);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(ground), gl.STREAM_DRAW);
        gl.depthMask(false);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
        gl.depthMask(true);
      }
      gl.uniform1i(uniform.ground, 0);
      for (const item of items.sort((a, b) => a.surface.z - b.surface.z)) draw(item, size);
    },
  };
}

export function paintProjectionMeshes(ctx, entries, size, light, worldPoint, stage) {
  if (!entries.length) return;
  let renderer = renderers.get(ctx);
  if (!renderer || renderer.gl.isContextLost()) {
    renderer = createRenderer();
    renderers.set(ctx, renderer);
  }
  renderer.paint(entries, size, light, worldPoint, stage);
  ctx.save();
  if (stage) ctx.resetTransform();
  ctx.drawImage(renderer.canvas, 0, 0);
  ctx.restore();
}
