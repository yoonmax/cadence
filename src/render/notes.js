import { HASH, HEAD } from './glsl.js';

// Eight ways a note can look. All of them answer the same questions by shape: a tap is a
// compact body, a glide leans and carries a chevron toward the next key, a chord is joined by
// a bar and a hold trails its length (both drawn by the stage). Each sits in a soft dark halo so
// it reads over any environment.

export const TAP = 0;
export const HOLD = 1;
export const GLIDE = 2;

// `l` is the note's own frame: x across the lanes toward the higher key, y the way it travels.
export const NOTE_VERT = `${HEAD}
layout(location = 0) in vec2 corner;
layout(location = 1) in vec3 place;
layout(location = 2) in vec4 tint;
layout(location = 3) in vec4 heading;   // halo strength, letter cell, travel x, travel y
layout(location = 4) in vec2 form;      // tap, hold or glide, and which way a glide leans
uniform vec2 size;
uniform float quad;
out vec2 q;
out vec2 l;
out vec4 vTint;
flat out float vExtra, mark, reach, lean;
flat out int shape;
void main() {
  q = corner * place.z * quad;
  l = vec2(dot(q, vec2(heading.w, -heading.z)), dot(q, heading.zw));
  vec2 p = place.xy + q;
  gl_Position = vec4(p.x / size.x * 2.0 - 1.0, 1.0 - p.y / size.y * 2.0, 0, 1);
  vTint = tint;
  vExtra = heading.x;
  mark = heading.y;
  reach = place.z;
  shape = int(form.x + 0.5);
  lean = form.y;
}`;

const COMMON = `
in vec2 q;
in vec2 l;
in vec4 vTint;
flat in float vExtra, mark, reach, lean;
flat in int shape;
out vec4 color;
uniform float pixel, time;
uniform sampler2D letters;

float e, r, ink;
bool glides;

float within(float d) { return 1.0 - smoothstep(-e, e, d); }
// A thin line centred on a distance.
float thread(float d, float w) { return 1.0 - smoothstep(w - e, w + e, abs(d)); }
float diamond(vec2 p, vec2 half_) {
  vec2 a = abs(p);
  return (a.x / half_.x + a.y / half_.y - 1.0) * min(half_.x, half_.y) * 0.78;
}
// The pale sign in the middle: the key's letter, or a dot where letters are not shown.
float sign_(float body) {
  float dotted = 1.0 - smoothstep(r * 0.34 - e, r * 0.34 + e, length(q));
  return mark < -0.5 ? dotted : smoothstep(0.12, 0.72, ink) * body;
}
`;

// Each style gives: sd (distance from its edge, negative inside), body (its colour there),
// glass (coverage) and add (light around it).
const STYLES = {
  // The original: tinted glass that hides whatever passes behind it, carrying its letter.
  rings: `
#define LEAD 1.72
void style(out float sd, out vec3 body, out float glass, inout vec3 add) {
  float outline = glides ? (abs(q.x) + abs(q.y)) * 0.76 : length(q);
  sd = outline - r;
  glass = 1.0 - smoothstep(r - e, r + e, outline);
  float rim = 1.0 - smoothstep(1.1 - e, 1.1 + e, abs(outline - r + 1.1));
  float inside = clamp(outline / r, 0.0, 1.0);
  float lit = 0.50 + 0.18 * inside * inside - 0.16 * q.y / r;
  float dotted = 1.0 - smoothstep(r * 0.36 - e, r * 0.36 + e, outline);
  float sign = mark < -0.5 ? dotted : smoothstep(0.12, 0.72, ink) * glass;
  body = vTint.rgb * lit;
  body = mix(body, mix(vTint.rgb, vec3(1), 0.45), rim);
  body = mix(body, vec3(1), sign);
}`,

  // A small round lens. Leaning, it draws out into a drop that points the way.
  orbs: `
#define LEAD 1.85
void style(out float sd, out vec3 body, out float glass, inout vec3 add) {
  float R = r * 1.04;
  sd = length(l) - R;
  if (glides) {
    vec2 p = vec2(l.x * lean, abs(l.y));
    // Two tangents run from the lens to a point ahead of it.
    vec2 side = vec2(0.62, 0.785);
    float taper = p.x > R * 0.62 * p.y / max(side.y * R, 1e-3) && p.x < R * 1.6 ? dot(p, side) - R : sd;
    sd = min(sd, max(taper, -p.x));
  }
  glass = within(sd);
  vec2 n = l / R;
  float z = sqrt(max(1.0 - dot(n, n), 0.0));
  vec3 normal = normalize(vec3(q / R, z + 0.08));
  float lit = max(dot(normal, vec3(-0.46, -0.66, 0.6)), 0.0);
  body = vTint.rgb * (0.26 + 0.34 * lit + 0.16 * z);
  // The light it focuses gathers low inside, opposite the lamp.
  body += mix(vTint.rgb, vec3(1), 0.3) * exp(-dot(n - vec2(0.24, 0.44), n - vec2(0.24, 0.44)) * 7.0) * 0.50;
  body = mix(body, mix(vTint.rgb, vec3(1), 0.55), smoothstep(-r * 0.24, 0.0, sd));
  body += vec3(1.0) * exp(-dot(q / R - vec2(-0.38, -0.46), q / R - vec2(-0.38, -0.46)) * 22.0) * 0.9;
  body = mix(body, vec3(1), sign_(glass));
}`,

  // A bright head drawing its tail behind it, back along the way it came.
  comets: `
#define LEAD 1.75
#define QUAD 1.9
void style(out float sd, out vec3 body, out float glass, inout vec3 add) {
  float R = r * 0.90;
  float back = -l.y;
  float run = clamp(back / (reach * 1.55), 0.0, 1.0);
  // A leaning comet bends its tail away from where it is going.
  float x = l.x + (glides ? lean * run * run * reach * 0.62 : 0.0);
  float width = R * (1.0 - run * 0.86);
  float tail = (1.0 - smoothstep(width * 0.2, width, abs(x))) * step(0.0, back) * pow(1.0 - run, 1.5);
  float spine = exp(-abs(x) / (1.2 + e)) * step(0.0, back) * pow(1.0 - run, 1.2);
  sd = length(l) - R;
  if (glides) sd = min(sd, diamond(l - vec2(lean * R * 0.5, 0.0), vec2(R * 1.3, R * 0.62)));
  glass = within(sd);
  float inside = clamp(1.0 + sd / R, 0.0, 1.0);
  body = mix(vTint.rgb * 0.56, mix(vTint.rgb, vec3(1), 0.62), pow(inside, 3.0));
  body = mix(body, vec3(1), sign_(glass));
  add += (vTint.rgb * tail * 0.78 + mix(vTint.rgb, vec3(1), 0.55) * spine * 0.66) * (1.0 - glass);
}`,

  // A cut stone: four facets round a flat table.
  diamonds: `
#define LEAD 1.95
void style(out float sd, out vec3 body, out float glass, inout vec3 add) {
  vec2 half_ = vec2(r * 1.16, r * 1.38);
  vec2 p = l;
  if (glides) {
    // A kite: a long point ahead, a blunt one behind.
    p.x *= lean;
    half_ = vec2(p.x > 0.0 ? r * 1.55 : r * 0.82, r * 1.02);
  }
  sd = diamond(p, half_);
  glass = within(sd);
  float facet = l.y < 0.0 ? (l.x < 0.0 ? 0.92 : 0.66) : (l.x < 0.0 ? 0.50 : 0.36);
  body = vTint.rgb * facet + vec3(1.0) * max(facet - 0.7, 0.0) * 0.5;
  float table = diamond(p, half_ * 0.62);
  body = mix(body, vTint.rgb * (0.54 - 0.1 * l.y / r), within(table));
  float joins = thread(table, 0.5) + thread(min(abs(l.x), abs(l.y)), 0.45) * step(0.0, table);
  body += vec3(1.0) * clamp(joins, 0.0, 1.0) * 0.30;
  body = mix(body, mix(vTint.rgb, vec3(1), 0.66), thread(sd + 1.1, 0.9));
  body = mix(body, vec3(1), sign_(glass));
}`,

  // A tall shard with three faces, standing along the way it falls.
  crystals: `
#define LEAD 1.9
#define QUAD 1.35
void style(out float sd, out vec3 body, out float glass, inout vec3 add) {
  vec2 p = l;
  if (glides) p.x += p.y * lean * 0.55;
  float W = r * 0.82, H = r * 1.72, shoulder = r * 0.82;
  vec2 a = abs(p);
  vec2 slant = normalize(vec2(H - shoulder, W));
  sd = max(a.x - W, dot(a - vec2(W, shoulder), slant));
  glass = within(sd);
  float ridge = W * 0.46;
  float face = p.x < -ridge ? 0.94 : p.x > ridge ? 0.38 : 0.60;
  float cap = step(shoulder * 0.9, a.y);
  face += cap * (p.y < 0.0 ? 0.16 : -0.12);
  body = vTint.rgb * face + vec3(1.0) * max(face - 0.72, 0.0) * 0.7;
  body += vec3(1.0) * (thread(a.x - ridge, 0.45) * (1.0 - cap) + thread(dot(a - vec2(ridge, shoulder * 0.9), vec2(0.32, 0.95)), 0.45) * cap) * 0.28;
  body = mix(body, mix(vTint.rgb, vec3(1), 0.66), thread(sd + 1.0, 0.85));
  body = mix(body, vec3(1), sign_(glass));
}`,

  // A plain wide pill, laid across its lane. Leaning, one end becomes a point.
  capsules: `
#define LEAD 2.45
#define QUAD 1.3
void style(out float sd, out vec3 body, out float glass, inout vec3 add) {
  float H = r * 0.80, W = r * 1.64;
  vec2 p = vec2(max(abs(l.x) - (W - H), 0.0), l.y);
  sd = length(p) - H;
  if (glides) {
    vec2 a = vec2(l.x * lean, abs(l.y));
    float point = dot(a - vec2(W * 1.14, 0.0), normalize(vec2(H, W * 0.62)));
    float back = length(vec2(max(-a.x - (W - H), 0.0), l.y)) - H;
    sd = a.x > 0.0 ? max(point, a.y - H) : back;
  }
  glass = within(sd);
  body = vTint.rgb * (0.60 - 0.13 * q.y / H);
  body = mix(body, mix(vTint.rgb, vec3(1), 0.58), thread(sd + 1.2, 0.9));
  body = mix(body, vec3(1), sign_(glass));
}`,

  // A live coal: a small bright body in a loose cloud of its own sparks.
  embers: `
#define LEAD 1.9
#define QUAD 1.25
void style(out float sd, out vec3 body, out float glass, inout vec3 add) {
  float R = r * 0.88;
  float a = atan(l.y, l.x);
  float ragged = 0.07 * sin(a * 5.0 + time * 3.1) + 0.05 * sin(a * 9.0 - time * 4.3);
  vec2 p = l;
  if (glides) p.x = p.x * lean > 0.0 ? p.x * 0.66 : p.x;
  sd = length(p) - R * (1.0 + ragged);
  glass = 1.0 - smoothstep(-e - 1.5, e + 1.5, sd);
  float heart = clamp(1.0 - length(p) / R, 0.0, 1.0);
  body = mix(vTint.rgb * 0.62, mix(vTint.rgb, vec3(1), 0.7), heart * heart);
  body = mix(body, vec3(1), sign_(glass));
  add += vTint.rgb * exp(-max(sd, 0.0) / (r * 0.34)) * 0.42 * (1.0 - glass);
  for (int i = 0; i < 7; i++) {
    float k = float(i);
    float turn = k * 2.399 + time * (0.5 + 0.16 * mod(k, 3.0));
    float out_ = r * (1.32 + 0.34 * hash(vec2(k, 3.0)) + 0.10 * sin(time * 2.2 + k));
    vec2 spark = vec2(cos(turn), sin(turn)) * out_;
    if (glides) spark = vec2(-lean * r * (1.15 + 0.3 * k), sin(time * 2.0 + k * 1.7) * r * 0.42);
    float dot_ = exp(-length(l - spark) / (1.0 + 0.8 * hash(vec2(k, 7.0))));
    add += mix(vTint.rgb, vec3(1), 0.4) * dot_ * (glides ? 1.0 - k * 0.11 : 0.9);
  }
}`,

  // A fine lit line around nearly nothing.
  outlines: `
#define LEAD 1.85
void style(out float sd, out vec3 body, out float glass, inout vec3 add) {
  float R = r * 1.04;
  sd = length(l) - R;
  if (glides) sd = diamond(l, vec2(R * 1.3, R * 1.18));
  glass = within(sd);
  float line = thread(sd + 1.3, 1.25);
  float inside = thread(sd + 5.0, 0.45);
  body = vec3(0.045, 0.062, 0.100) + vTint.rgb * 0.13;
  body = mix(body, mix(vTint.rgb, vec3(1), 0.34), line);
  body = mix(body, vTint.rgb, inside * 0.55);
  body = mix(body, mix(vTint.rgb, vec3(1), 0.82), sign_(glass));
  add += vTint.rgb * exp(-abs(sd) / 2.6) * 0.30 * (1.0 - glass);
}`,
};

const MAIN = `
void main() {
  e = max(pixel, 0.5);
  r = reach * 0.32;
  glides = shape == 2;
  float d = length(q);
  // Sampled before any branch so the mip level stays continuous.
  vec2 g = q / (reach * 0.47);
  ink = texture(letters, vec2((max(mark, 0.0) + clamp(g.x, -0.94, 0.94) * 0.5 + 0.5) / 4.0, clamp(g.y, -0.94, 0.94) * 0.5 + 0.5)).r;
  float fall = max(1.0 - d / reach, 0.0);
  float sd, glass;
  vec3 body;
  vec3 add = vec3(0);
  style(sd, body, glass, add);
  vec3 c = body * glass + add + vTint.rgb * pow(fall, 3.2) * 0.36 * vExtra * (1.0 - glass);
  // A caught note is pure light, so it can fade without leaving a grey shape behind.
  float cover = glass;
  if (mark < -1.5) cover = 0.0;
  else {
    float edge = max(1.0 - length(q) / (reach * float(QUAD)), 0.0);
    cover += (1.0 - cover) * 0.34 * exp(-max(sd, 0.0) / (r * 0.46)) * smoothstep(0.0, 0.3, edge);
  }
  if (glides && lean != 0.0) {
    // A solid head, so it still points clearly when the lane is turned on the diagonal.
    vec2 p = vec2(l.x * lean - r * float(LEAD), abs(l.y));
    float arrow = max(-p.x - 0.22 * r, dot(p - vec2(0.34 * r, 0.0), vec2(0.60, 0.80)));
    float mark_ = within(arrow);
    float shade = 1.0 - smoothstep(0.3, 3.2, arrow);
    if (mark > -1.5) cover += (1.0 - cover) * max(mark_, shade * 0.4);
    c = mix(c, mix(vTint.rgb, vec3(1), 0.6), mark_);
  }
  color = vec4(c * vTint.a, cover * vTint.a);
}`;

export const NOTE_STYLES = Object.keys(STYLES);

export function noteFrag(style) {
  const body = STYLES[style] ?? STYLES.rings;
  return `${HEAD}${HASH}${COMMON}${body}\n#ifndef QUAD\n#define QUAD 1.0\n#endif\n${MAIN}`;
}

// How much wider than its nominal size a style needs its square to be.
export const noteQuad = (style) => Number(/#define QUAD ([\d.]+)/.exec(STYLES[style] ?? '')?.[1] ?? 1);

// Notes waiting to be drawn, written into one typed array and uploaded once.
export class NoteBatch {
  constructor(gl, capacity = 420) {
    this.gl = gl;
    this.stride = 13;
    this.capacity = capacity;
    this.data = new Float32Array(capacity * this.stride);
    this.count = 0;
    this.buffer = gl.createBuffer();
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    const step = this.stride * 4;
    [[1, 3, 0], [2, 4, 12], [3, 4, 28], [4, 2, 44]].forEach(([slot, size, at]) => {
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

  // `mark` is the letter cell, -1 for a plain dot, -2 for a caught note (light only).
  add(x, y, size, color, alpha, halo = 0, mark = -1, form = TAP, lean = 0, travelX = 0, travelY = 1) {
    if (this.count >= this.capacity || alpha <= 0.002) return;
    const o = this.count * this.stride;
    const d = this.data;
    d[o] = x;
    d[o + 1] = y;
    d[o + 2] = size;
    d[o + 3] = color[0];
    d[o + 4] = color[1];
    d[o + 5] = color[2];
    d[o + 6] = alpha;
    d[o + 7] = halo;
    d[o + 8] = mark;
    d[o + 9] = travelX;
    d[o + 10] = travelY;
    d[o + 11] = form;
    d[o + 12] = lean;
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
