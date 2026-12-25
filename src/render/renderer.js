import { PointBatch, StripBatch, createProgram } from './gl.js';
import {
  COPY_FRAG, FULL_VERT, KEY_FRAG, KEY_VERT, POINT_FRAG, POINT_VERT, RING_FRAG, RING_VERT, SKY_FRAG, STRIP_FRAG, STRIP_VERT,
} from './shaders.js';

export const RING_POINTS = 721;

// Draws whatever the stage describes. Holds GPU resources and nothing about the game.
export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance', desynchronized: false });
    if (!gl) throw new Error('webgl2');
    this.gl = gl;
    this.letterText = ['D', 'F', 'J', 'K'];
    this.build();
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.lost = true;
    });
    canvas.addEventListener('webglcontextrestored', () => {
      this.build();
      this.resize(this.width, this.height, this.ratio);
      this.lost = false;
    });
  }

  build() {
    const { gl } = this;
    this.sky = createProgram(gl, FULL_VERT, SKY_FRAG);
    this.copy = createProgram(gl, FULL_VERT, COPY_FRAG);
    this.strip = createProgram(gl, STRIP_VERT, STRIP_FRAG);
    this.point = createProgram(gl, POINT_VERT, POINT_FRAG);
    this.key = createProgram(gl, KEY_VERT, KEY_FRAG);
    this.ring = createProgram(gl, RING_VERT, RING_FRAG);
    this.strips = new StripBatch(gl);
    this.points = new PointBatch(gl);
    this.empty = gl.createVertexArray();
    // Shapes built from gl_VertexID need no data, but desktop drivers are quicker with slot 0 filled.
    gl.bindVertexArray(this.empty);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(4), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 1, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    this.skyTexture = gl.createTexture();
    this.skyTarget = gl.createFramebuffer();
    this.letters = gl.createTexture();
    this.drawLetters(this.letterText);
    this.buildRing();
    gl.enable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
  }

  buildRing() {
    const { gl } = this;
    this.ringData = new Float32Array(RING_POINTS * 2 * 6);
    this.ringBuffer = gl.createBuffer();
    this.ringVao = gl.createVertexArray();
    gl.bindVertexArray(this.ringVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.ringBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.ringData.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 24, 16);
    gl.bindVertexArray(null);
    this.ringDirty = true;
  }

  drawLetters(text) {
    this.letterText = text;
    const { gl } = this;
    const board = document.createElement('canvas');
    board.width = 512;
    board.height = 128;
    const pen = board.getContext('2d');
    pen.fillStyle = '#000';
    pen.fillRect(0, 0, 512, 128);
    pen.fillStyle = '#fff';
    pen.textAlign = 'center';
    pen.textBaseline = 'middle';
    text.forEach((t, i) => {
      pen.font = `600 ${t.length > 2 ? 34 : 58}px "Outfit Variable", system-ui, sans-serif`;
      pen.fillText(t, i * 128 + 64, 68);
    });
    gl.bindTexture(gl.TEXTURE_2D, this.letters);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, board);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  resize(width, height, ratio) {
    this.width = width;
    this.height = height;
    this.ratio = ratio;
    this.pixel = 1 / ratio;
    this.canvas.width = Math.round(width * ratio);
    this.canvas.height = Math.round(height * ratio);
    const { gl } = this;
    this.skyWidth = Math.max(64, Math.round(width / 3));
    this.skyHeight = Math.max(64, Math.round(height / 3));
    gl.bindTexture(gl.TEXTURE_2D, this.skyTexture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, this.skyWidth, this.skyHeight, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const name of ['TEXTURE_MIN_FILTER', 'TEXTURE_MAG_FILTER']) gl.texParameteri(gl.TEXTURE_2D, gl[name], gl.LINEAR);
    for (const name of ['TEXTURE_WRAP_S', 'TEXTURE_WRAP_T']) gl.texParameteri(gl.TEXTURE_2D, gl[name], gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.skyTarget);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.skyTexture, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  drawSky({ time, energy, hush, tintA, tintB, focus }) {
    const { gl, sky, copy } = this;
    gl.disable(gl.BLEND);
    gl.bindVertexArray(this.empty);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.skyTarget);
    gl.viewport(0, 0, this.skyWidth, this.skyHeight);
    gl.useProgram(sky.program);
    gl.uniform2f(sky.uniforms.size, this.width, this.height);
    gl.uniform1f(sky.uniforms.time, time % 4096);
    gl.uniform1f(sky.uniforms.energy, energy);
    gl.uniform1f(sky.uniforms.hush, hush);
    gl.uniform3fv(sky.uniforms.tintA, tintA);
    gl.uniform3fv(sky.uniforms.tintB, tintB);
    gl.uniform2f(sky.uniforms.focus, focus[0], focus[1]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.useProgram(copy.program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.skyTexture);
    gl.uniform1i(copy.uniforms.image, 0);
    gl.uniform1f(copy.uniforms.time, time % 64);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  flushStrips() {
    if (!this.strips.count) return;
    const { gl, strip } = this;
    gl.useProgram(strip.program);
    gl.uniform2f(strip.uniforms.size, this.width, this.height);
    gl.uniform1f(strip.uniforms.pixel, this.pixel * 0.75);
    this.strips.flush();
  }

  flushPoints() {
    if (!this.points.count) return;
    const { gl, point } = this;
    gl.useProgram(point.program);
    gl.uniform2f(point.uniforms.size, this.width, this.height);
    gl.uniform1f(point.uniforms.pixel, this.pixel * 0.75);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.letters);
    gl.uniform1i(point.uniforms.letters, 0);
    this.points.flush();
  }

  drawRing(ring) {
    if (ring.alpha < 0.004) return;
    const { gl } = this;
    const { program, uniforms: u } = this.ring;
    gl.useProgram(program);
    gl.bindVertexArray(this.ringVao);
    if (this.ringDirty) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.ringBuffer);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.ringData);
      this.ringDirty = false;
    }
    gl.uniform2f(u.size, this.width, this.height);
    gl.uniform2f(u.center, ring.x, ring.y);
    gl.uniform1f(u.extent, ring.radius);
    gl.uniform1f(u.turn, ring.turn);
    gl.uniform1f(u.strands, ring.strands);
    gl.uniform1f(u.full, ring.full);
    gl.uniform1f(u.reveal, ring.reveal);
    gl.uniform1f(u.time, ring.time % 6000);
    gl.uniform1f(u.swell, ring.swell);
    gl.uniform1f(u.pixel, this.pixel * 0.75);
    gl.uniform1f(u.weight, ring.weight);
    gl.uniform1f(u.alpha, ring.alpha);
    gl.uniform3fv(u.tintA, ring.tintA);
    gl.uniform3fv(u.tintB, ring.tintB);
    // Screen blending: overlaps grow brighter without ever clipping to white.
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_COLOR);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, RING_POINTS * 2, ring.strands);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  drawKeys(keys) {
    const { gl } = this;
    const { program, uniforms: u } = this.key;
    gl.useProgram(program);
    gl.bindVertexArray(this.empty);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.letters);
    gl.uniform1i(u.letters, 0);
    gl.uniform2f(u.size, this.width, this.height);
    gl.uniform1f(u.pixel, this.pixel * 0.7);
    for (const k of keys) {
      if (k.alpha < 0.004) continue;
      gl.uniform4f(u.frame, k.x, k.y, k.w / 2, k.h / 2);
      gl.uniform1f(u.spread, 90 * k.scale);
      gl.uniform1f(u.radius, k.radius);
      gl.uniform1f(u.depth, k.depth);
      gl.uniform1f(u.press, k.press);
      gl.uniform1f(u.light, k.light);
      gl.uniform1f(u.alpha, k.alpha);
      gl.uniform1f(u.label, k.label);
      gl.uniform1f(u.seed, k.seed);
      gl.uniform1f(u.scale, k.scale);
      gl.uniform1f(u.focusRing, k.focus);
      gl.uniform3fv(u.tint, k.tint);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
  }
}
