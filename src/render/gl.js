// Starts building a program without waiting for it, so a new look can compile while the
// current one keeps moving. `ready` turns true once it can be used without a stall.
export function startProgram(gl, vertex, fragment) {
  const program = gl.createProgram();
  const parallel = gl.getExtension('KHR_parallel_shader_compile');
  const shaders = [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]].map(([type, source]) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    return shader;
  });
  gl.linkProgram(program);
  let uniforms = null;
  const types = {};
  const finish = () => {
    if (uniforms) return uniforms;
    if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
      const logs = shaders.map((s) => gl.getShaderInfoLog(s)).join('\n');
      throw new Error(`Shader failed: ${gl.getProgramInfoLog(program)}\n${logs}`);
    }
    uniforms = {};
    const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) || 0;
    for (let i = 0; i < count; i += 1) {
      const { name, type } = gl.getActiveUniform(program, i);
      types[name] = type;
      uniforms[name] = gl.getUniformLocation(program, name);
    }
    shaders.forEach((s) => gl.deleteShader(s));
    return uniforms;
  };
  return {
    program,
    types,
    get uniforms() { return finish(); },
    get ready() {
      if (uniforms) return true;
      if (parallel && !gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR)) return false;
      finish();
      return true;
    },
    dispose() {
      if (!uniforms) shaders.forEach((s) => gl.deleteShader(s));
      gl.deleteProgram(program);
    },
  };
}

export function createProgram(gl, vertex, fragment) {
  const { program, uniforms } = startProgram(gl, vertex, fragment);
  return { program, uniforms };
}

// Reused every frame: geometry is written into one typed array and uploaded once.
export class StripBatch {
  constructor(gl, capacity = 24000) {
    this.gl = gl;
    this.stride = 10;
    this.data = new Float32Array(capacity * this.stride);
    this.capacity = capacity;
    this.count = 0;
    this.buffer = gl.createBuffer();
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    const step = this.stride * 4;
    [[0, 2, 0], [1, 4, 8], [2, 4, 24]].forEach(([slot, size, at]) => {
      gl.enableVertexAttribArray(slot);
      gl.vertexAttribPointer(slot, size, gl.FLOAT, false, step, at);
    });
    gl.bindVertexArray(null);
    this.spine = new Float32Array(512 * 7);
    this.colors = new Float32Array(512 * 3);
    this.length = 0;
  }

  begin() {
    this.length = 0;
  }

  // One spine point: position, half-width of the glow, half-width of the core, color, alpha.
  point(x, y, reach, core, color, alpha) {
    if (this.length >= 512) return;
    const o = this.length * 7;
    const s = this.spine;
    s[o] = x;
    s[o + 1] = y;
    s[o + 2] = reach;
    s[o + 3] = core;
    this.colors[this.length * 3] = color[0];
    this.colors[this.length * 3 + 1] = color[1];
    this.colors[this.length * 3 + 2] = color[2];
    s[o + 4] = alpha;
    this.length += 1;
  }

  end(tube = 0) {
    const n = this.length;
    if (n < 2 || this.count + n * 2 + 2 > this.capacity) return;
    const s = this.spine;
    const c = this.colors;
    for (let i = 0; i < n; i += 1) {
      const a = Math.max(i - 1, 0) * 7;
      const b = Math.min(i + 1, n - 1) * 7;
      const o = i * 7;
      let dx = s[b] - s[a];
      let dy = s[b + 1] - s[a + 1];
      const l = Math.sqrt(dx * dx + dy * dy) || 1;
      dx /= l;
      dy /= l;
      const reach = s[o + 2];
      if (i === 0 && this.count) this.vertex(s[o] - dy * reach, s[o + 1] + dx * reach, -1, reach, s[o + 3], tube, c, i, s[o + 4]);
      this.vertex(s[o] - dy * reach, s[o + 1] + dx * reach, -1, reach, s[o + 3], tube, c, i, s[o + 4]);
      this.vertex(s[o] + dy * reach, s[o + 1] - dx * reach, 1, reach, s[o + 3], tube, c, i, s[o + 4]);
      if (i === n - 1) this.vertex(s[o] + dy * reach, s[o + 1] - dx * reach, 1, reach, s[o + 3], tube, c, i, s[o + 4]);
    }
  }

  vertex(x, y, side, reach, core, tube, c, i, alpha) {
    const o = this.count * this.stride;
    const d = this.data;
    d[o] = x;
    d[o + 1] = y;
    d[o + 2] = side;
    d[o + 3] = reach;
    d[o + 4] = core;
    d[o + 5] = tube;
    d[o + 6] = c[i * 3];
    d[o + 7] = c[i * 3 + 1];
    d[o + 8] = c[i * 3 + 2];
    d[o + 9] = alpha;
    this.count += 1;
  }

  flush() {
    const { gl } = this;
    if (!this.count) return;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data, 0, this.count * this.stride);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, this.count);
    this.count = 0;
  }
}

export class PointBatch {
  constructor(gl, capacity = 1400) {
    this.gl = gl;
    this.stride = 10;
    this.capacity = capacity;
    this.data = new Float32Array(capacity * this.stride);
    this.count = 0;
    this.buffer = gl.createBuffer();
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    const step = this.stride * 4;
    [[1, 4, 0], [2, 4, 16], [3, 2, 32]].forEach(([slot, size, at]) => {
      gl.enableVertexAttribArray(slot);
      gl.vertexAttribPointer(slot, size, gl.FLOAT, false, step, at);
      gl.vertexAttribDivisor(slot, 1);
    });
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
  }

  add(kind, x, y, reach, color, alpha, extra = 0, mark = -1) {
    if (this.count >= this.capacity || alpha <= 0.002) return;
    const o = this.count * this.stride;
    const d = this.data;
    d[o] = x;
    d[o + 1] = y;
    d[o + 2] = reach;
    d[o + 3] = kind;
    d[o + 4] = color[0];
    d[o + 5] = color[1];
    d[o + 6] = color[2];
    d[o + 7] = alpha;
    d[o + 8] = extra;
    d[o + 9] = mark;
    this.count += 1;
  }

  flush() {
    const { gl } = this;
    if (!this.count) return;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data, 0, this.count * this.stride);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.count);
    this.count = 0;
  }
}
