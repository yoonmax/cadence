import { PointBatch, StripBatch, createProgram, startProgram } from './gl.js';
import { KEY_VERT, keyFrag } from './materials.js';
import { NOTE_VERT, NoteBatch, noteFrag, noteQuad } from './notes.js';
import { POINT_FRAG, POINT_VERT, RING_FRAG, RING_VERT, STRIP_FRAG, STRIP_VERT } from './shaders.js';

export const RING_POINTS = 721;

// Draws whatever the stage describes. Holds GPU resources and nothing about the game.
export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance', desynchronized: false });
    if (!gl) throw new Error('webgl2');
    this.gl = gl;
    this.letterText = ['D', 'F', 'J', 'K'];
    // What the keys are told each frame, one vec4 per key.
    this.frames = new Float32Array(16);
    this.shapes = new Float32Array(16);
    this.states = new Float32Array(16);
    this.tints = new Float32Array(16);
    this.bends = new Float32Array(16);
    this.touches = new Float32Array(16);
    this.build();
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.lost = true;
    });
    canvas.addEventListener('webglcontextrestored', () => {
      this.build();
      this.resize(this.width, this.height, this.ratio);
      this.lost = false;
      this.onRestored?.();
    });
  }

  build() {
    const { gl } = this;
    this.strip = createProgram(gl, STRIP_VERT, STRIP_FRAG);
    this.point = createProgram(gl, POINT_VERT, POINT_FRAG);
    // The original keys and notes are always ready; anything else is built beside them.
    this.parallel = gl.getExtension('KHR_parallel_shader_compile');
    this.built = new Map();
    this.keySlot = this.slot('keys', 'frosted', 2);
    this.noteSlot = this.slot('notes', 'rings', 0);
    this.ring = createProgram(gl, RING_VERT, RING_FRAG);
    this.strips = new StripBatch(gl);
    this.points = new PointBatch(gl);
    this.notes = new NoteBatch(gl);
    this.empty = gl.createVertexArray();
    // Shapes built from gl_VertexID need no data, but desktop drivers are quicker with slot 0 filled.
    gl.bindVertexArray(this.empty);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(4), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 1, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    this.letters = gl.createTexture();
    this.drawLetters(this.letterText);
    this.buildRing();
    gl.enable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
  }

  program(kind, id, detail) {
    const name = `${kind}:${id}:${detail}`;
    let made = this.built.get(name);
    if (!made) {
      made = kind === 'keys' ? startProgram(this.gl, KEY_VERT, keyFrag(id, detail)) : startProgram(this.gl, NOTE_VERT, noteFrag(id));
      made.quad = kind === 'notes' ? noteQuad(id) : 1;
      made.label = name;
      this.built.set(name, made);
    }
    return made;
  }

  slot(kind, id, detail) {
    const now = this.program(kind, id, detail);
    now.uniforms;    // waits for the link, once, before anything is on screen
    return { kind, id, detail, now, next: null, age: 0 };
  }

  // Asks for a look. What is on screen stays until the new one can be drawn without a stall.
  choose(slot, id, detail) {
    if (slot.id !== id || slot.detail !== detail) {
      slot.id = id;
      slot.detail = detail;
      slot.next = this.program(slot.kind, id, detail);
      slot.age = 0;
    }
    if (!slot.next) return;
    slot.age += 1;
    // Without the parallel compiler, asking at once would block until the driver is done.
    if (!this.parallel && slot.age < 8) return;
    try {
      if (!slot.next.ready) return;
      slot.now = slot.next;
    } catch (error) {
      console.info(`${slot.next.label} cannot be drawn here`, error.message);
    }
    slot.next = null;
  }

  dress(keys, notes, detail) {
    if (this.lost) return;
    this.choose(this.keySlot, keys, detail);
    this.choose(this.noteSlot, notes, 0);
  }

  get dressing() {
    return Boolean(this.keySlot.next || this.noteSlot.next);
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

  flushNotes(time) {
    const { gl, notes } = this;
    if (!notes.count) return;
    const made = this.noteSlot.now;
    const u = made.uniforms;
    gl.useProgram(made.program);
    gl.uniform2f(u.size, this.width, this.height);
    gl.uniform1f(u.pixel, this.pixel * 0.75);
    gl.uniform1f(u.quad, made.quad);
    if (u.time) gl.uniform1f(u.time, time % 600);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.letters);
    gl.uniform1i(u.letters, 0);
    notes.flush();
  }

  // `keys` are the four keys as the stage describes them; `world` is what they may mirror:
  // { texture, gain, time, lamp }.
  drawKeys(keys, world) {
    let shown = false;
    for (let i = 0; i < 4; i += 1) {
      const k = keys[i];
      const o = i * 4;
      if (k.alpha >= 0.004) shown = true;
      this.frames[o] = k.x;
      this.frames[o + 1] = k.y;
      this.frames[o + 2] = k.w / 2;
      this.frames[o + 3] = k.h / 2;
      this.shapes[o] = k.radius;
      this.shapes[o + 1] = k.depth;
      this.shapes[o + 2] = k.press;
      this.shapes[o + 3] = k.light;
      this.states[o] = k.alpha;
      this.states[o + 1] = k.label;
      this.states[o + 2] = k.seed;
      this.states[o + 3] = k.focus;
      this.tints[o] = k.tint[0];
      this.tints[o + 1] = k.tint[1];
      this.tints[o + 2] = k.tint[2];
      this.tints[o + 3] = k.scale;
      this.bends[o] = k.downX;
      this.bends[o + 1] = k.downY;
      this.bends[o + 2] = k.curve;
      this.bends[o + 3] = k.sign;
      this.touches[o] = k.touchX;
      this.touches[o + 1] = k.touchY;
      this.touches[o + 2] = k.age;
    }
    if (!shown) return;
    const { gl } = this;
    const made = this.keySlot.now;
    const u = made.uniforms;
    gl.useProgram(made.program);
    gl.bindVertexArray(this.empty);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, world.texture);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.letters);
    gl.uniform1i(u.letters, 0);
    if (u.behind) gl.uniform1i(u.behind, 1);
    if (u.hasBehind) gl.uniform1f(u.hasBehind, world.texture ? 1 : 0);
    if (u.behindGain) gl.uniform1f(u.behindGain, world.gain);
    if (u.time) gl.uniform1f(u.time, world.time % 600);
    if (u.lamp) gl.uniform3fv(u.lamp, world.lamp);
    gl.uniform2f(u.size, this.width, this.height);
    gl.uniform1f(u.pixel, this.pixel * 0.7);
    gl.uniform4fv(u['uFrame[0]'], this.frames);
    gl.uniform4fv(u['uShape[0]'], this.shapes);
    gl.uniform4fv(u['uState[0]'], this.states);
    gl.uniform4fv(u['uTint[0]'], this.tints);
    gl.uniform4fv(u['uBend[0]'], this.bends);
    gl.uniform4fv(u['uTouch[0]'], this.touches);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 4);
    // The environment draws into this texture next frame; it must not stay bound for reading.
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.activeTexture(gl.TEXTURE0);
  }
}
