import { HASH, HEAD, NOISE } from './glsl.js';

// Ten materials for the keys, one shader family. Every key is a slab drawn in its own
// coordinates, `q`: across and down from its centre, bent round the circle when the key is a
// pad in pulse. Shape, shadow, lettering and the light that travels out from a touch are
// shared; each material only says what its wall and face are made of.

export const KEY_VERT = `${HEAD}
uniform vec2 size;
uniform vec4 uFrame[4];   // centre x y, half width, half height
uniform vec4 uState[4];   // alpha, letter cell, seed, focus ring
uniform vec4 uTint[4];    // lane colour, scale
uniform vec4 uBend[4];    // down axis x y, curvature, how far below centre the letter sits
flat out int id;
out vec2 at;
void main() {
  id = gl_InstanceID;
  vec4 frame = uFrame[id];
  vec2 reach = frame.zw + 90.0 * uTint[id].w;
  // A turned or bent key can reach any way from its centre.
  if (uBend[id].z > 1e-5 || uBend[id].y < 0.999) reach = vec2(length(frame.zw) + 90.0 * uTint[id].w);
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  at = corner * reach;
  vec2 p = frame.xy + at;
  gl_Position = uState[id].x < 0.004 ? vec4(2, 2, 0, 1) : vec4(p.x / size.x * 2.0 - 1.0, 1.0 - p.y / size.y * 2.0, 0, 1);
}`;

const COMMON = `
flat in int id;
in vec2 at;
out vec4 color;
uniform vec4 uFrame[4], uShape[4], uState[4], uTint[4], uBend[4], uTouch[4];
uniform sampler2D letters, behind;
uniform vec2 size;
uniform float pixel, time, hasBehind, behindGain;
uniform vec3 lamp;

vec2 C, h, q, f, n, g, down, across, touch;
float rr, depth, press, light, scale, e, top, slab, inner, glowing, ink, halo, age, dist, front, wave, quiet, sink, seed;
vec3 tint;

float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float box(vec2 p, vec2 b, float r) {
  vec2 d = abs(p) - b + r;
  return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - r;
}
// Which way the nearest edge faces, in the key's own coordinates.
vec2 edgeNormal(vec2 p, vec2 b, float r) {
  vec2 d = abs(p) - b + r;
  vec2 s = sign(p);
  if (max(d.x, d.y) > 0.0) return s * normalize(max(d, 0.0) + 1e-5);
  return d.x > d.y ? vec2(s.x, 0) : vec2(0, s.y);
}
vec2 onScreen(vec2 v) { return across * v.x + down * v.y; }
// How much a surface facing this way catches the lamp.
float catches(vec2 way) { return max(dot(normalize(vec3(onScreen(way), 0.7)), lamp), 0.0); }
float gauss(float x) { return exp(-x * x); }

// What lies behind the glass at a point of the screen: the environment where there is one,
// otherwise a quiet studio of our own.
vec3 world(vec2 p) {
  if (hasBehind > 0.5) {
    vec3 c = textureLod(behind, vec2(p.x / size.x, 1.0 - p.y / size.y), 0.0).rgb * behindGain;
    return c / (1.0 + max(luma(c) - 0.34, 0.0) * 1.6);
  }
  vec2 u = p / size;
  vec3 c = mix(vec3(0.085, 0.118, 0.180), vec3(0.046, 0.068, 0.108), u.y);
  c += tint * 0.13 * gauss((u.x - 0.5 - 0.3 * sin(time * 0.11)) * 3.0);
  return c + vec3(0.07, 0.08, 0.11) * gauss((u.y - 0.8 + 0.05 * sin(time * 0.07 + u.x * 4.0)) * 14.0);
}
// A room to mirror: bright above, a horizon in the lane's colour, dark floor.
vec3 studio(vec2 r) {
  float sky = smoothstep(0.22, -0.75, r.y);
  float line = gauss((r.y - 0.10 - 0.04 * sin(time * 0.13 + r.x * 2.0)) * 11.0);
  float window = gauss((r.x - lamp.x * 0.8) * 3.0) * smoothstep(0.05, -0.45, r.y);
  float strip = gauss((r.x + 0.55) * 9.0) * smoothstep(0.3, -0.3, r.y);
  vec3 c = mix(vec3(0.035, 0.046, 0.072), vec3(0.11, 0.13, 0.19), smoothstep(0.35, 0.9, r.y));
  c += vec3(0.30, 0.37, 0.50) * sky + vec3(0.58, 0.64, 0.75) * window + vec3(0.30, 0.34, 0.45) * strip;
  return c + mix(tint, vec3(1), 0.18) * line * 0.62;
}
// The angle round the key's edge, and how far that is from where it was touched.
float around(vec2 p) { return atan(p.y / h.y, p.x / h.x); }
float apart(float a, float b) { return abs(mod(a - b + 3.14159265, 6.2831853) - 3.14159265); }
`;

// Each body fills: side (the wall), face, cover (opacity) and add (light laid over all).
const BODIES = {
  // The original slab of frosted resin lit from within.
  frosted: `
void material(float body, float faceMask, out vec3 side, out vec3 face, out float cover, inout vec3 add) {
  float grain = hash(floor(q * 1.6) + seed) - 0.5;
  float cloud = noise(q / (34.0 * scale) + seed * 7.0) - 0.5;
  vec3 milk = mix(vec3(0.190, 0.236, 0.330), tint * tint, 0.34);

  // Side wall: deeper, saturated, catching light toward its lower lip.
  float fallDown = clamp((q.y - sink - h.y + rr) / (depth + rr), 0.0, 1.0);
  side = milk * mix(0.62, 0.34, fallDown) + tint * glowing * mix(0.30, 0.56, fallDown) * (0.75 - 0.35 * n.x * n.x);
  side += tint * exp(slab / (2.2 * scale)) * (0.10 + 0.30 * light);

  // Top face: diffuse sky from above, scattered light from the core, bright thin edges.
  float sky = 0.80 - 0.26 * n.y;
  face = milk * sky * (1.0 + cloud * 0.10);
  float core = exp(-dot(n * vec2(0.92, 0.86) - vec2(0, 0.16), n * vec2(0.92, 0.86) - vec2(0, 0.16)) * 1.35);
  face += tint * glowing * core * (0.56 + 0.12 * cloud);
  face += vec3(1.0) * light * light * 0.20 * exp(-dot(n, n) * 2.4);
  face += tint * exp(-inner / (10.0 * scale)) * (0.055 + 0.22 * light);
  face -= 0.050 * exp(-pow((inner - 9.0 * scale) / (7.0 * scale), 2.0));
  float sheen = smoothstep(0.95, 0.0, abs(n.y + 0.62 + 0.10 * n.x)) * smoothstep(1.1, 0.2, abs(n.x + 0.12));
  face += vec3(0.80, 0.88, 1.0) * sheen * 0.060;
  vec2 gradient = normalize(vec2(dFdx(top), -dFdy(top)) + 1e-5);
  float facing = 0.5 + 0.5 * dot(gradient, normalize(vec2(-0.35, -1.0)));
  float rim = exp(-pow((inner - 1.3 * scale) / (1.15 * scale), 2.0));
  face += mix(tint, vec3(1), 0.55) * rim * (0.10 + 0.46 * facing * facing + 0.30 * light);
  face += grain * 0.014;
  face += mix(tint, vec3(1), 0.4) * wave * 0.22;

  face += mix(tint, vec3(1), 0.6) * ink * (0.57 + 0.24 * light);
  cover = 0.965;
}`,

  // Clear stone cut into flat facets: each takes the light and the world at its own angle.
  crystal: `
void material(float body, float faceMask, out vec3 side, out vec3 face, out float cover, inout vec3 add) {
  float cut = h.y * 0.46;
  vec2 way = edgeNormal(f, h, min(rr, cut));
  float turn = floor(atan(way.y, way.x) / 0.7853982 + 0.5) * 0.7853982;
  vec2 facet = vec2(cos(turn), sin(turn));
  float slope = 1.0 - smoothstep(cut - e, cut + e, inner);
  vec2 p = C + onScreen(q);
  vec2 bent = onScreen(facet) * slope * 26.0 * scale - onScreen(f) * 0.10;
#if DETAIL > 0
  vec3 seen = vec3(world(p - bent).r, world(p - bent * 1.3).g, world(p - bent * 1.62).b);
#else
  vec3 seen = world(p - bent);
#endif
  float shine = catches(facet);
  face = seen * 1.2 + tint * (0.14 + 0.11 * slope + 0.23 * light) + vec3(0.020, 0.028, 0.048);
  face += slope * (vec3(0.62, 0.72, 0.90) * pow(shine, 3.0) * 0.46 - vec3(0.035) * (1.0 - shine));
  face += slope * (0.5 + 0.5 * cos(vec3(0.0, 2.1, 4.2) + turn * 2.0 + time * 0.2)) * 0.035;
  // Fine bright edges: the outline, the table and the joins between facets.
  float join = 1.0 - smoothstep(0.5, 0.5 + e, abs(abs(f.x) - h.x - abs(f.y) + h.y) * 0.707);
  float edges = 1.0 - smoothstep(0.5, 0.5 + e, abs(inner - cut));
  edges = max(edges, join * slope);
  float rim = 1.0 - smoothstep(0.7, 0.7 + e, abs(inner - 1.0));
  face += mix(tint, vec3(1), 0.6) * (edges * (0.20 + 0.20 * shine) + rim * (0.30 + 0.42 * shine));
  // A touch runs round the cut edges as small fires.
  face += vec3(1.0) * wave * (edges + rim) * 1.5 + mix(tint, vec3(1), 0.5) * wave * slope * 0.22;
  // The table is cut again: four shallow facets meeting off centre, under the lamp.
  float flat_ = 1.0 - slope;
  vec2 from = (f - vec2(lamp.x * 0.12, -0.22) * h) / h;
  float tall = step(abs(from.x), abs(from.y) * 0.62);
  float lean = tall > 0.5 ? (from.y < 0.0 ? 0.085 : -0.012) : (from.x < 0.0 ? 0.045 : 0.012);
  face += flat_ * mix(tint, vec3(0.8, 0.9, 1.0), 0.5) * lean;
  float spoke = abs(abs(from.x) - abs(from.y) * 0.62) * min(h.x, h.y) * 0.8;
  face += flat_ * mix(tint, vec3(1), 0.6) * (1.0 - smoothstep(0.3, 0.3 + e, spoke)) * (0.10 + wave);
  face = mix(face, vec3(0.040, 0.056, 0.092) + tint * (0.08 + 0.20 * light), quiet * 0.72);
  face = mix(face, mix(tint, vec3(1), 0.80), ink);
  side = seen * 0.6 + tint * (0.16 + 0.30 * light);
  side += mix(tint, vec3(1), 0.5) * gauss((q.y - sink - h.y - depth * 0.55) / 1.2) * 0.34;
  cover = 0.95;
}`,

  // A bead of liquid: it bends what is behind it, hardest at its rounded edge.
  liquid: `
#define ROUND 3.0
void material(float body, float faceMask, out vec3 side, out vec3 face, out float cover, inout vec3 add) {
  float lens = 1.0 - clamp(inner / (h.y * 0.85), 0.0, 1.0);
  vec2 way = edgeNormal(f, h, rr);
  vec2 ripple = normalize(f - touch + 1e-3) * sin((dist - front) * 0.14 / scale) * exp(-age * 4.0) * step(dist, front + 20.0 * scale);
  vec2 bend = -onScreen(way) * lens * lens * 62.0 * scale + onScreen(ripple) * 12.0 * scale;
  vec2 p = C + onScreen(q) * 0.86 + bend;
#if DETAIL > 1
  float s = 5.0 * scale;
  vec3 seen = (world(p + vec2(s, s * 0.4)) + world(p - vec2(s, s * 0.4)) + world(p + vec2(-s * 0.4, s)) + world(p + vec2(s * 0.4, -s))) * 0.25;
#else
  vec3 seen = world(p);
#endif
  float pool = smoothstep(-h.y, h.y, f.y);
  face = seen * 1.45 + tint * (0.11 + 0.26 * pool * pool + 0.30 * light) + vec3(0.016, 0.022, 0.040);
  face *= 1.0 - 0.30 * gauss((inner - 7.0 * scale) / (6.0 * scale));
  float shine = catches(way);
  face += mix(tint, vec3(1), 0.7) * gauss((inner - 1.6 * scale) / (1.3 * scale)) * (0.16 + 0.72 * shine * shine);
  // Light gathered by the drop falls on its lower inner edge.
  face += mix(tint, vec3(1), 0.25) * gauss((inner - 6.0 * scale) / (5.0 * scale)) * smoothstep(0.1, 1.0, n.y) * 0.34;
  vec2 spot = (n - vec2(-0.55 + lamp.x * 0.2, -0.52)) * vec2(3.0, 5.5);
  face += vec3(0.85, 0.92, 1.0) * exp(-dot(spot, spot)) * 0.62;
  face += vec3(0.8, 0.9, 1.0) * gauss(length((n - vec2(0.66, 0.46)) * vec2(8.0, 6.0))) * 0.35;
  face += tint * ripple.y * 0.10;
  face = mix(face, vec3(0.045, 0.062, 0.100) + tint * (0.10 + 0.20 * light), quiet * 0.62);
  face = mix(face, mix(tint, vec3(1), 0.84), ink);
  side = seen * 0.7 + tint * (0.22 + 0.34 * light);
  cover = 0.97;
}`,

  // Glazed white over a warm clay body, with the lane's colour inlaid. Struck, it rings.
  porcelain: `
void material(float body, float faceMask, out vec3 side, out vec3 face, out float cover, inout vec3 add) {
  face = vec3(0.770, 0.752, 0.726) * (0.93 - 0.085 * n.y - 0.03 * n.x * n.x);
  face = mix(face, tint, 0.07);
  face += (noise(q / (46.0 * scale) + seed * 9.0) - 0.5) * 0.022;
  vec2 way = edgeNormal(f, h, rr);
  float curve = 1.0 - clamp(inner / (9.0 * scale), 0.0, 1.0);
  float shine = catches(way);
  face *= 1.0 - curve * curve * (0.36 - 0.30 * shine);
  face += vec3(1.0, 0.98, 0.95) * pow(shine, 9.0) * gauss((inner - 3.0 * scale) / (1.8 * scale)) * 0.55;
  vec2 gloss = (n - vec2(lamp.x * 0.5 - 0.2, -0.55)) * vec2(2.4, 5.0);
  face += vec3(0.10, 0.105, 0.11) * exp(-dot(gloss, gloss));
  float inlay = 1.0 - smoothstep(1.3 * scale - e, 1.3 * scale + e, abs(inner - 8.0 * scale));
  face = mix(face, tint * 0.86, inlay * 0.92);
  // Warm rings spread from the strike and die like the note of a bowl.
  float reach = age * 300.0 * scale;
  float rings = sin((dist - reach) * 0.21 / scale) * exp(-age * 2.8) * smoothstep(reach + 8.0, reach - 30.0, dist) * step(age, 1.6);
  face = mix(face, vec3(1.0, 0.66, 0.36), max(rings, 0.0) * 0.55);
  face -= max(-rings, 0.0) * 0.10;
  face = mix(face, vec3(1.0, 0.82, 0.62), light * 0.34 * exp(-dist / (70.0 * scale)));
  face = mix(face, tint * 0.17 + vec3(0.018, 0.026, 0.050), ink * 0.97);
  float lower = clamp((q.y - sink - h.y + rr) / (depth + rr), 0.0, 1.0);
  side = mix(vec3(0.62, 0.55, 0.50), vec3(0.34, 0.24, 0.20), lower);
  side = mix(side, tint * 0.55, 0.22) + vec3(1.0, 0.7, 0.45) * light * 0.18;
  side += vec3(0.20) * gauss((q.y - sink - h.y - 1.5 * scale) / 1.2);
  cover = 0.985;
}`,

  // Quiet and powdery. No highlight anywhere; a touch only deepens the colour.
  matte: `
#define SHADOW 0.8
#define SPILL 0.5
void material(float body, float faceMask, out vec3 side, out vec3 face, out float cover, inout vec3 add) {
  vec3 base = mix(vec3(0.150, 0.170, 0.232), tint * 0.78, 0.30);
  face = base * (1.0 - 0.10 * n.y);
  face *= 1.0 - 0.10 * (1.0 - smoothstep(0.0, 16.0 * scale, inner)) * step(0.0, n.y);
  face += 0.035 * (1.0 - smoothstep(0.0, 9.0 * scale, inner)) * max(-n.y, 0.0);
  face += (hash(floor(q * 2.0) + seed) - 0.5) * 0.020;
  float wash = smoothstep(front + 34.0 * scale, front - 34.0 * scale, dist) * exp(-age * 2.4);
  face = mix(face, tint * 0.60, clamp(wash * 0.60 + light * 0.34, 0.0, 0.8));
  face = mix(face, vec3(0.97, 0.98, 1.0), ink * 0.94);
  side = base * 0.56 + tint * light * 0.20;
  cover = 0.975;
}`,

  // One thin line, a little darkness inside it so nothing runs through, and a second line
  // below for the depth it travels.
  outline: `
#define SHADOW 0.25
#define SPILL 0.6
void material(float body, float faceMask, out vec3 side, out vec3 face, out float cover, inout vec3 add) {
  float wide = (0.75 + 0.9 * press + 0.5 * min(light, 1.0)) * max(scale, 0.7);
  float line = 1.0 - smoothstep(wide - e * 0.6, wide + e * 0.6, abs(inner - wide - 0.3));
  float fill = smoothstep(front + 18.0 * scale, front - 18.0 * scale, dist) * exp(-age * 2.6);
  face = vec3(0.046, 0.064, 0.104) + tint * (fill * 0.26 + light * 0.20);
  face = mix(face, mix(tint, vec3(1), 0.18), line);
  face = mix(face, mix(tint, vec3(1), 0.62), ink);
  side = vec3(0.038, 0.054, 0.088) + tint * light * 0.14;
  side = mix(side, tint * 0.55, 1.0 - smoothstep(0.55, 0.55 + e, abs(slab + 0.9)));
  cover = mix(0.66, 1.0, max(line, ink) * faceMask);
}`,

  // Black volcanic glass. Its colour shows only where the edge glints.
  obsidian: `
#define SPILL 0.45
void material(float body, float faceMask, out vec3 side, out vec3 face, out float cover, inout vec3 add) {
  face = vec3(0.020, 0.024, 0.036) + vec3(0.016, 0.019, 0.028) * (0.5 - 0.5 * n.y);
  // The shell-like breaks of a struck stone, barely there.
  float shell = length(f - vec2(-h.x * 1.25, h.y * 1.9)) / (7.0 * scale) + noise(q / (30.0 * scale) + seed) * 1.6;
  face += vec3(0.60, 0.70, 0.92) * pow(0.5 + 0.5 * sin(shell), 8.0) * 0.022;
  float slant = dot(n, vec2(0.42, 0.90)) + 0.56 - lamp.x * 0.22;
  face += vec3(0.62, 0.72, 0.95) * (gauss(slant * 11.0) * 0.17 + gauss((slant - 0.24) * 30.0) * 0.10);
  vec2 way = edgeNormal(f, h, rr);
  float shine = catches(way);
  float rim = gauss((inner - 1.2 * scale) / (1.0 * scale));
  face += mix(tint, vec3(1), 0.14) * rim * (0.30 + 0.46 * pow(shine, 3.0));
  face += tint * exp(-inner / (6.0 * scale)) * (0.05 + 0.30 * light);
  // The glint runs both ways round the edge from the touch.
  float from = around(touch + vec2(0, 1e-3));
  float here = around(f + vec2(0, 1e-3));
  float run = age * 8.5;
  float glint = gauss((apart(here, from) - run) * 2.6) * exp(-age * 2.4) * step(age, 1.2);
  face += mix(tint, vec3(1), 0.55) * glint * (rim * 1.7 + exp(-inner / (7.0 * scale)) * 0.55);
  face = mix(face, mix(tint, vec3(1), 0.52), ink);
  side = vec3(0.012, 0.015, 0.024) + tint * (0.03 + 0.20 * light);
  side += mix(tint, vec3(1), 0.4) * gauss((q.y - sink - h.y - depth * 0.6) / 1.1) * (0.16 + glint);
  cover = 0.99;
}`,

  // A mirror, domed, with the room and the environment in it. A touch ripples the surface.
  chrome: `
#define ROUND 1.35
void material(float body, float faceMask, out vec3 side, out vec3 face, out float cover, inout vec3 add) {
  float curve = 1.0 - clamp(inner / (16.0 * scale), 0.0, 1.0);
  vec2 way = edgeNormal(f, h, rr);
  vec2 r = vec2(n.x * 0.34, n.y * 0.52 - 0.12) + way * curve * curve * 0.85;
  float ring = sin((dist - front * 0.7) * 0.17 / scale) * exp(-age * 3.4) * smoothstep(front * 0.7 + 24.0 * scale, front * 0.7 - 16.0 * scale, dist);
  r += normalize(f - touch + 1e-3) * ring * 0.22;
  face = studio(r);
  face += world(C + onScreen(q) * 0.5 + onScreen(r) * 120.0 * scale) * 0.75;
  face *= mix(vec3(1), tint * 1.3 + 0.08, 0.46 + 0.26 * curve);
  face += tint * light * 0.12;
  face /= 1.0 + max(luma(face) - 0.46, 0.0) * 1.4;
  face += vec3(0.95, 0.97, 1.0) * gauss((inner - 2.0 * scale) / (1.1 * scale)) * pow(catches(way), 2.0) * 0.62;
  face = mix(face, vec3(0.050, 0.066, 0.104) + tint * (0.09 + 0.14 * light), quiet * 0.88);
  face = mix(face, vec3(0.97, 0.98, 1.0), ink);
  side = studio(vec2(n.x * 0.4, 0.55 - (q.y - h.y) / (depth + 1.0) * 0.6)) * (tint * 0.9 + 0.2);
  cover = 0.99;
}`,

  // Thin film over dark glass: the colour depends on where you, the lamp and the light stand.
  holographic: `
void material(float body, float faceMask, out vec3 side, out vec3 face, out float cover, inout vec3 add) {
  vec2 way = edgeNormal(f, h, rr);
  float order = dot(f, vec2(0.0052, 0.0135)) / scale + dot(n, n) * 0.30 + lamp.x * 0.85 + time * 0.018 + seed * 0.13;
  order += wave * 0.75 + light * 0.2;
  vec3 film = 0.5 + 0.5 * cos(6.2831853 * (order * vec3(1.0, 1.22, 1.48) + vec3(0.0, 0.33, 0.62)));
  float band = gauss(sin(order * 5.2 + n.x * 1.4) * 1.5);
  vec3 foil = mix(film * (0.35 + 0.75 * tint), tint, 0.58);
  face = vec3(0.040, 0.046, 0.080) + tint * 0.10 + foil * (0.14 + 0.34 * band + 0.22 * light);
#if DETAIL > 0
  face += film * step(0.93, hash(floor(q / 2.4) + seed)) * (0.10 + 0.5 * wave) * band;
#endif
  float rim = gauss((inner - 1.3 * scale) / (1.1 * scale));
  face += mix(mix(film, tint, 0.62), vec3(1), 0.30) * rim * (0.30 + 0.46 * catches(way));
  face += tint * gauss((inner - 6.0 * scale) / (2.4 * scale)) * 0.40;
  face = mix(face, vec3(0.048, 0.056, 0.096) + tint * (0.10 + 0.16 * light), quiet * 0.84);
  face = mix(face, mix(tint, vec3(1), 0.86), ink);
  side = vec3(0.03, 0.035, 0.06) + tint * 0.22 + foil * (0.10 + 0.2 * light);
  cover = 0.975;
}`,

  // A bent glass tube, lit, on a dark backing. A touch sends a surge along it both ways.
  neon: `
#define REACH 30.0
#define SHADOW 0.5
#define SPILL 1.6
void material(float body, float faceMask, out vec3 side, out vec3 face, out float cover, inout vec3 add) {
  float bend = 8.0 * scale;
  float tube = abs(inner - bend);
  // The two ends of the tube turn away into the backing at the bottom.
  float gap = step(0.0, f.y) * (1.0 - smoothstep(9.0 * scale, 13.0 * scale, abs(f.x)));
  float ends = exp(-length(vec2(abs(f.x) - 13.0 * scale, f.y - h.y + bend)) / (2.0 * scale));
  float run = age * 8.0;
  float surge = gauss((apart(around(f + vec2(0, 1e-3)), around(touch + vec2(0, 1e-3))) - run) * 1.8) * exp(-age * 2.0) * step(age, 1.4);
  float power = 0.56 + 0.62 * min(light, 1.0) + surge * 0.9 + 0.012 * sin(time * 17.0 + seed * 9.0);
  float core = 1.0 - smoothstep(1.25 * scale - e, 1.25 * scale + e, tube);
  float glass = 1.0 - smoothstep(3.0 * scale - e, 3.0 * scale + e, tube);
  face = vec3(0.030, 0.040, 0.066) + tint * (0.020 + 0.12 * light);
  face += tint * exp(-tube / (8.0 * scale)) * power * 0.52 * (1.0 - gap);
  face += tint * glass * power * 0.42 * (1.0 - gap);
  face = mix(face, mix(tint, vec3(1), 0.36 + 0.4 * min(light + surge, 1.0)) * min(power + 0.2, 1.0), core * (1.0 - gap));
  face += tint * ends * 0.7 + vec3(0.03) * glass * gap;
  face += tint * halo * 0.55 * (0.7 + light);
  face = mix(face, mix(tint, vec3(1), 0.55), ink);
  side = vec3(0.018, 0.024, 0.040) + tint * (0.05 + 0.22 * light);
  cover = 0.95;
  add += tint * exp(-max(slab, 0.0) / (11.0 * scale)) * (1.0 - body) * power * 0.15;
}`,
};

const MAIN = `
#ifndef ROUND
#define ROUND 1.0
#endif
#ifndef SHADOW
#define SHADOW 1.0
#endif
#ifndef SPILL
#define SPILL 1.0
#endif
#ifndef REACH
#define REACH 0.0
#endif
void main() {
  vec4 frame = uFrame[id], shape = uShape[id], state = uState[id], bent = uBend[id], hand = uTouch[id];
  C = frame.xy;
  h = frame.zw;
  depth = shape.y;
  press = shape.z;
  light = shape.w;
  seed = state.z;
  tint = uTint[id].rgb;
  scale = uTint[id].w;
  down = bent.xy;
  across = vec2(down.y, -down.x);
  if (bent.z > 1e-5) {
    // A pad is a key bent round the centre: q runs along its arc and out from it.
    float R = 1.0 / bent.z;
    vec2 m = at + down * R;
    q = vec2(atan(dot(m, across), dot(m, down)) * R, length(m) - R);
  } else q = vec2(dot(at, across), dot(at, down));

  e = max(pixel, 0.6);
  sink = press * depth * 0.72;
  f = q - vec2(0, sink);
  rr = min(shape.x * ROUND, min(h.x, h.y));
  top = box(f, h, rr);
  slab = box(q - vec2(0, (sink + depth) * 0.5), h + vec2(0, (depth - sink) * 0.5), rr);
  inner = -top;
  n = f / h;
  glowing = 0.10 + light;

  touch = hand.xy;
  age = hand.z;
  dist = length(f - touch);
  front = age * 560.0 * scale;
  wave = gauss((dist - front) / (24.0 * scale)) * exp(-age * 4.5) * step(age, 1.0);

  // Ground: a contact shadow, and light passing through the slab onto the surface below.
  float under = box(q - vec2(0, depth + 5.0 * scale), h * vec2(0.97, 0.94), rr);
  float shadow = min(0.62 * SHADOW, 0.8) * exp(-max(under, 0.0) / (13.0 * scale)) * smoothstep(-6.0, 10.0, q.y + h.y);
  float spill = exp(-max(slab, 0.0) / (26.0 * scale));
  vec3 rgb = tint * spill * SPILL * (0.018 + 0.30 * light) * (0.6 + 0.4 * smoothstep(-h.y, h.y, q.y));
  float a = shadow;

  // The letter stays upright wherever its key is. Sampled before any branch so the mip level
  // stays continuous across its edge.
  g = (at - down * (sink + h.y * bent.w)) / (h.y * (0.62 - 0.38 * bent.w));
  float cell = step(max(abs(g.x), abs(g.y)), 0.94) * step(-0.5, state.y);
  vec2 uv = vec2((state.y + g.x * 0.5 + 0.5) / 4.0, g.y * 0.5 + 0.5);
  ink = texture(letters, uv).r * cell;
  halo = texture(letters, uv, 3.2).r * cell;
  quiet = exp(-dot(g, g) * 1.15) * step(-0.5, state.y);

  float body = 1.0 - smoothstep(-e, e, slab);
  float faceMask = 1.0 - smoothstep(-e, e, top);
  vec3 add = vec3(0);
  if (body > 0.0 || slab < REACH * scale) {
    vec3 side, face;
    float cover;
    material(body, faceMask, side, face, cover, add);
    vec3 solid = mix(side, face, faceMask);
    cover *= body;
    rgb = mix(rgb, solid, cover);
    a = mix(a, 1.0, cover);
  }
  float ring = abs(slab - 6.0 * scale);
  rgb += add + vec3(0.85, 0.92, 1.0) * state.w * (1.0 - smoothstep(0.7, 0.7 + e, ring)) * 0.8;
  color = vec4(rgb * state.x, a * state.x);
}`;

export const MATERIALS = Object.keys(BODIES);

export const keyFrag = (material, detail) => `${HEAD}#define DETAIL ${detail}\n${HASH}${NOISE}${COMMON}${BODIES[material] ?? BODIES.frosted}${MAIN}`;
