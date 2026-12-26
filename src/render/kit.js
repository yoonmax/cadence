import { startProgram } from './gl.js';
import { FULL_VERT, HEAD, LIBRARY } from './glsl.js';

const FLOATS = ['time', 'dt', 'flow', 'level', 'bass', 'mid', 'treble', 'beat', 'onset', 'intensity', 'build', 'drop', 'act', 'progress', 'combo', 'hold', 'density', 'presence', 'ratio'];
const TINTS = ['tintA', 'tintB', 'accent'];

// What an environment builds itself from. Everything made through a kit is freed with it.
export class Kit {
  constructor(gl, empty, detail) {
    this.gl = gl;
    this.empty = empty;
    this.detail = detail;
    this.float = Boolean(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
    this.programs = [];
    this.kept = [];
  }

  // A fragment shader over the whole target. `defines` become #define lines; DETAIL is always there.
  pass(body, defines = {}) {
    const lines = Object.entries({ DETAIL: this.detail, ...defines }).map(([k, v]) => `#define ${k} ${v}\n`).join('');
    const program = this.program(FULL_VERT, `${HEAD}${lines}${LIBRARY}\nin vec2 uv;\nout vec4 color;\n${body}`);
    const { gl, empty } = this;
    return {
      program,
      // `more` sets uniforms of its own: numbers, arrays, or { texture }.
      draw(scene, more) {
        program.use(scene, more);
        gl.bindVertexArray(empty);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      },
    };
  }

  // Any vertex and fragment pair. Compiles in the background; `ready` says when it can be used.
  program(vertex, fragment) {
    const { gl } = this;
    const made = startProgram(gl, vertex, fragment);
    const entry = {
      get uniforms() { return made.uniforms; },
      use(scene, more) {
        gl.useProgram(made.program);
        const u = made.uniforms;
        const { types } = made;
        for (const name of FLOATS) if (u[name]) gl.uniform1f(u[name], scene[name]);
        if (u.calm) gl.uniform1f(u.calm, scene.calm ? 1 : 0);
        for (const name of TINTS) if (u[name]) gl.uniform3fv(u[name], scene[name]);
        if (u.size) gl.uniform2f(u.size, scene.width, scene.height);
        if (u.field) gl.uniform4f(u.field, scene.field.x, scene.field.y, scene.field.w, scene.field.h);
        if (u['hits[0]']) gl.uniform4fv(u['hits[0]'], scene.hits);
        let slot = 0;
        for (const name in more) {
          const value = more[name];
          const key = u[name] ? name : `${name}[0]`;
          const at = u[key];
          if (!at) continue;
          if (typeof value === 'number') gl.uniform1f(at, value);
          else if (value.texture) {
            gl.activeTexture(gl.TEXTURE0 + slot);
            gl.bindTexture(gl.TEXTURE_2D, value.texture);
            gl.uniform1i(at, slot);
            slot += 1;
          } else if (types[key] === gl.FLOAT) gl.uniform1fv(at, value);
          else if (types[key] === gl.FLOAT_VEC2) gl.uniform2fv(at, value);
          else if (types[key] === gl.FLOAT_VEC3) gl.uniform3fv(at, value);
          else if (types[key] === gl.FLOAT_VEC4) gl.uniform4fv(at, value);
          else if (types[key] === gl.FLOAT_MAT3) gl.uniformMatrix3fv(at, false, value);
          else if (types[key] === gl.FLOAT_MAT4) gl.uniformMatrix4fv(at, false, value);
        }
        gl.activeTexture(gl.TEXTURE0);
      },
      made,
    };
    this.programs.push(entry);
    return entry;
  }

  get ready() {
    return this.programs.every((p) => p.made.ready);
  }

  // An offscreen picture that later passes can read.
  target(width, height, { float = true, mips = false, wrap = false } = {}) {
    const { gl } = this;
    const made = { texture: gl.createTexture(), buffer: gl.createFramebuffer(), width: 0, height: 0 };
    made.resize = (w, h) => {
      w = Math.max(2, Math.round(w));
      h = Math.max(2, Math.round(h));
      if (w === made.width && h === made.height) return;
      made.width = w;
      made.height = h;
      gl.bindTexture(gl.TEXTURE_2D, made.texture);
      if (float && this.float) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
      else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB10_A2, w, h, 0, gl.RGBA, gl.UNSIGNED_INT_2_10_10_10_REV, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      const edge = wrap ? gl.REPEAT : gl.CLAMP_TO_EDGE;
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, edge);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, edge);
      gl.bindFramebuffer(gl.FRAMEBUFFER, made.buffer);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, made.texture, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    };
    made.bind = () => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, made.buffer);
      gl.viewport(0, 0, made.width, made.height);
    };
    made.resize(width, height);
    this.kept.push(() => {
      gl.deleteTexture(made.texture);
      gl.deleteFramebuffer(made.buffer);
    });
    return made;
  }

  // Vertex data. `slots` lists [location, size, offset in floats]; pass `instanced` for one entry per copy.
  mesh(data, stride, slots, { instanced = false, dynamic = false } = {}) {
    const { gl } = this;
    const vao = gl.createVertexArray();
    const buffer = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, dynamic ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW);
    for (const [slot, count, at] of slots) {
      gl.enableVertexAttribArray(slot);
      gl.vertexAttribPointer(slot, count, gl.FLOAT, false, stride * 4, at * 4);
      if (instanced) gl.vertexAttribDivisor(slot, 1);
    }
    gl.bindVertexArray(null);
    this.kept.push(() => {
      gl.deleteVertexArray(vao);
      gl.deleteBuffer(buffer);
    });
    return {
      vao, buffer, count: data.length / stride,
      update(from = data, floats = from.length) {
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, from, 0, floats);
      },
    };
  }

  dispose() {
    for (const p of this.programs) p.made.dispose();
    for (const free of this.kept) free();
    this.programs.length = 0;
    this.kept.length = 0;
  }
}
