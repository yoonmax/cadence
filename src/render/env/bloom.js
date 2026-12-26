import { HEAD, LIBRARY } from '../glsl.js';

// A garden at the turn of the day: soft distance, blossom limbs leaning in from the edges,
// grass at the corners, and petals that turn over as they fall through the wind.

// The low sun and the colours it gives everything, by the piece's season.
// `apart` is 1 while a piece is being played: the sun steps further out of the way.
const LIGHT = `
uniform float apart;
vec2 sunAt() { return vec2(min(size.x / size.y, 1.8) * (0.3 + 0.07 * apart), 0.12 - 0.03 * smoothstep(2.0, 3.0, act)); }
float ripe() { return smoothstep(0.2, 2.0, act); }
float late() { return smoothstep(2.1, 3.0, act); }
vec3 sunTone() {
  vec3 dawn = mix(vec3(0.82, 0.86, 1.0), tintA, 0.5);
  vec3 gold = mix(vec3(1.0, 0.82, 0.7), tintB, 0.3);
  vec3 dusk = mix(vec3(0.96, 0.62, 0.78), tintB, 0.3);
  return mix(mix(dawn, gold, ripe()), dusk, late());
}
vec3 petalTone() {
  vec3 pale = mix(vec3(0.97, 0.92, 0.96), tintA, 0.4);
  vec3 full = mix(vec3(1.0, 0.7, 0.78), tintB, 0.45);
  vec3 amber = mix(vec3(1.0, 0.8, 0.74), tintB, 0.3);
  return mix(mix(pale, full, ripe()), amber, late() * 0.7);
}
vec3 airTone() { return vec3(0.066, 0.103, 0.19) + (tintB - luma(tintB)) * 0.035; }
// Dim warm light turns brown unless it leans to rose.
vec3 roseTone() { return mix(sunTone(), vec3(0.88, 0.56, 0.84), 0.55); }
// Breeze on anything rooted: the same place always moves the same way.
vec2 breeze(vec2 p, float give, float gust) {
  float a = sin(flow * 0.83 + p.x * 3.1 + p.y * 1.7) * 0.62 + sin(flow * 1.91 + p.x * 7.0 - p.y * 4.3) * 0.38;
  float b = sin(flow * 1.13 + p.y * 5.0 + p.x * 2.0);
  return vec2(a * 0.7 + gust * 0.8, b * 0.32 + gust * 0.12) * (0.0042 + 0.0105 * gust) * give;
}
`;

const SKY = `
uniform float glow_;
${LIGHT}
// A soft crown of trees: one rounded outline, broken by smaller leaf masses.
float canopy(float x, float seed) {
  float a = noise(vec2(x * 2.3 + seed, seed)) * 0.62;
  float b = noise(vec2(x * 7.0 + seed * 3.0, 1.0)) * 0.26;
  float c = noise(vec2(x * 23.0 + seed, 2.0)) * 0.12;
  return a + b + c;
}
void main() {
  vec2 p = view(uv);
  float aspect = size.x / size.y;
  vec2 s = sunAt();
  vec3 tone = sunTone();
  vec3 zenith = vec3(0.012, 0.038, 0.092) + tintB * 0.012;
  vec3 middle = mix(airTone() * 1.08, roseTone() * 0.22, 0.2);
  vec3 horizon = roseTone() * 0.3 + vec3(0.016, 0.018, 0.04);
  float y = p.y + 0.5;
  vec3 c = mix(horizon, middle, smoothstep(0.18, 0.55, y));
  c = mix(c, zenith, smoothstep(0.45, 1.0, y));

  // High thin cloud catching the last light.
  vec2 q = vec2(p.x * 1.4 - flow * 0.004, p.y * 5.5);
  float veils = fbm(q + vec2(fbm(q * 0.7 + 3.0) * 1.4, 0.0));
  c += tone * smoothstep(0.46, 0.85, veils) * 0.085 * smoothstep(-0.05, 0.25, p.y) * (1.0 - smoothstep(0.3, 0.55, p.y));

  vec2 d = p - s;
  float near = length(d * vec2(0.8, 1.0));
  c += tone * (exp(-near * near * 11.0) * 0.3 + exp(-near * near * 210.0) * 0.26) * (0.78 + 0.34 * glow_);
  // Light reaching down through the haze.
  float turn = atan(d.y, d.x);
  float shafts = smoothstep(0.1, 0.7, noise(vec2(turn * 3.0 + flow * 0.025, 3.0)) * noise(vec2(turn * 7.0 - flow * 0.018, 8.0)));
  c += tone * shafts * exp(-near * 2.8) * smoothstep(0.05, 0.35, near) * 0.055 * (0.8 + 0.4 * glow_);

  // The garden beyond, three depths of it, each darker and sharper than the last.
  float lean = smoothstep(0.1, 1.0, abs(p.x) / (aspect * 0.5));
  for (int i = 0; i < 3; i++) {
    float f = float(i);
    float top = -0.17 - f * 0.085 + lean * (0.17 - f * 0.012) + (canopy(p.x * (1.0 + f * 0.25), f * 7.3 + 2.0) - 0.5) * (0.22 - f * 0.03);
    float soft = 0.034 - f * 0.012;
    float leaves = noise(p * (38.0 + f * 20.0) + f * 11.0) - 0.5 + 0.8 * (noise(p * (105.0 + f * 45.0)) - 0.5) * f * 0.5;
    float body = smoothstep(soft, -soft, p.y - top + leaves * (0.028 - f * 0.004));
    vec3 shade = mix(airTone() * 0.95, vec3(0.016, 0.031, 0.043) + tintA * 0.01, f * 0.45 + 0.08);
    float edge = exp(-max(top - p.y, 0.0) * 26.0);
    shade += roseTone() * edge * exp(-abs(p.x - s.x) * 2.6) * (0.11 - f * 0.028);
    shade += (tintA * 0.02 + roseTone() * 0.016) * smoothstep(0.5, 0.9, noise(p * 17.0 + f * 5.0)) * edge;
    shade += tintA * 0.012 * smoothstep(0.62, 0.95, noise(p * 55.0 + f)) * edge;
    c = mix(c, shade, body);
    // Ground mist lies between one depth and the next.
    float mist = exp(-pow((p.y - (-0.3 - f * 0.075)) * 17.0, 2.0)) * (0.55 + 0.6 * noise(vec2(p.x * 3.0 + flow * 0.02 * (f + 1.0), p.y * 8.0)));
    c += mix(airTone(), roseTone() * 0.24, 0.4) * mist * (0.3 - f * 0.06);
  }
  float floor_ = smoothstep(-0.34, -0.5, p.y) * (0.6 + 0.8 * noise(vec2(p.x * 4.5 - flow * 0.015, p.y * 6.0)));
  c += mix(airTone(), tintA * 0.14, 0.35) * floor_ * 0.4;
  // While playing, the sky rolls its own highlights off very gradually toward the lanes, so the
  // engine's narrower veil never finds anything bright enough to cut a line through.
  if (field.z > 1.0) {
    float px = uv.x * size.x;
    float under = 1.0 - smoothstep(0.3, 1.2, abs(px - field.x - field.z * 0.5) / field.z);
    float l = luma(c);
    float over = max(l - 0.078, 0.0);
    c *= mix(1.0, (min(l, 0.078) + over / (1.0 + over / 0.062)) / max(l, 1e-4), under * apart);
  }
  color = vec4(c, 1);
}`;

const LIGHTS_VERT = `${HEAD}
${LIBRARY}
layout(location = 0) in vec4 place;   // x, y, radius, seed
layout(location = 1) in vec4 look;    // strength, hue, depth, _
uniform float gust, glow_, px;
out vec2 local;
out vec3 tone;
out float soft;
${LIGHT}
void main() {
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  float seed = place.w;
  vec2 p = place.xy + breeze(place.xy, 1.6 + look.z * 2.0, gust);
  p.y += sin(flow * 0.11 + seed * 20.0) * 0.008;
  // Leaves crossing the light make each one breathe on its own time.
  float shimmer = 0.62 + 0.38 * sin(flow * (0.16 + 0.34 * fract(seed * 7.7)) + seed * 40.0);
  vec3 warm = sunTone();
  vec3 cool = mix(vec3(0.36, 0.78, 0.76), tintA, 0.42);
  vec3 hue = look.y < 0.5 ? mix(warm, petalTone(), look.y * 2.0) : mix(petalTone(), cool, look.y * 2.0 - 1.0);
  tone = hue * look.x * shimmer * (0.62 + 0.58 * glow_);
  soft = clamp(0.1 + look.z * 0.12 + px * 1.5 / place.z, 0.05, 0.6);
  local = corner * 1.3;
  gl_Position = vec4((p + corner * place.z * 1.3) * vec2(2.0 * size.y / size.x, 2.0), 0, 1);
}`;

const LIGHTS_FRAG = `${HEAD}
in vec2 local;
in vec3 tone;
in float soft;
out vec4 color;
void main() {
  float r = length(local);
  float disc = smoothstep(1.0 + soft * 0.4, 1.0 - soft, r);
  disc *= 0.7 + 0.45 * smoothstep(0.35, 1.0, r);
  color = vec4(tone * disc, 0);
}`;

// Wood: tapered strokes drawn into a mask, so joints and crossings merge without seams.
const WOOD_VERT = `${HEAD}
${LIBRARY}
layout(location = 0) in vec4 ends;    // a, b
layout(location = 1) in vec4 girth;   // radius a, radius b, give a, give b
uniform float gust, blur;
out vec2 at;
flat out vec4 vEnds;
flat out vec2 vRadius;
${LIGHT}
void main() {
  vec2 a = ends.xy + breeze(ends.xy, girth.z, gust);
  vec2 b = ends.zw + breeze(ends.zw, girth.w, gust);
  vec2 along = b - a;
  along /= max(length(along), 1e-4);
  vec2 across = vec2(-along.y, along.x);
  float reach = max(girth.x, girth.y) + blur * 2.0;
  float end = float(gl_VertexID >> 1), side = float(gl_VertexID & 1) * 2.0 - 1.0;
  vec2 p = mix(a - along * reach, b + along * reach, end) + across * side * reach;
  at = p;
  vEnds = vec4(a, b);
  vRadius = girth.xy;
  gl_Position = vec4(p * vec2(2.0 * size.y / size.x, 2.0), 0, 1);
}`;

const WOOD_FRAG = `${HEAD}
in vec2 at;
flat in vec4 vEnds;
flat in vec2 vRadius;
out vec4 color;
uniform float blur;
void main() {
  vec2 a = vEnds.xy, ab = vEnds.zw - vEnds.xy;
  float h = clamp(dot(at - a, ab) / max(dot(ab, ab), 1e-7), 0.0, 1.0);
  float d = length(at - a - ab * h) - mix(vRadius.x, vRadius.y, h);
  color = vec4(smoothstep(blur, -blur, d), 0, 0, 0);
}`;

const FLORA_VERT = `${HEAD}
${LIBRARY}
layout(location = 0) in vec4 place;   // x, y, size, turn
layout(location = 1) in vec4 kind;    // give, seed, type, open
uniform float gust, blur;
out vec2 local;
flat out vec3 vKind;
flat out float vBlur;
${LIGHT}
void main() {
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  float r = place.z;
  vec2 p = place.xy + breeze(place.xy, kind.x, gust);
  float turn = place.w + sin(flow * (0.9 + fract(kind.y * 3.0)) + kind.y * 30.0) * (0.08 + 0.2 * gust);
  float reach = 1.0 + blur * 2.0 / r;
  local = corner * reach;
  vKind = vec3(kind.z, kind.y, kind.w);
  vBlur = blur / r;
  vec2 o = spin(turn) * (local * r);
  gl_Position = vec4((p + o) * vec2(2.0 * size.y / size.x, 2.0), 0, 1);
}`;

const FLORA_FRAG = `${HEAD}
in vec2 local;
flat in vec3 vKind;
flat in float vBlur;
out vec4 color;
void main() {
  float r = length(local);
  float soft = max(vBlur, 0.04);
  if (vKind.x < 0.5) {
    // Five petals, each notched at the tip, seen a little from the side.
    vec2 q = local * vec2(1.0, 1.0 / mix(0.62, 1.0, vKind.z));
    float a = atan(q.y, q.x) + vKind.y * 6.0;
    float lobe = abs(cos(a * 2.5));
    float edge = 0.56 + 0.44 * pow(lobe, 0.45) - 0.1 * smoothstep(0.93, 1.0, lobe);
    float m = smoothstep(soft, -soft, length(q) - edge);
    float heart = smoothstep(0.1, 0.85, length(q) / edge) * (0.62 + 0.38 * smoothstep(0.05, 0.5, lobe));
    // A ring of stamens catches the light inside the cup.
    float stamen = exp(-pow((length(q) - 0.25) * 11.0, 2.0)) * smoothstep(0.35, 0.95, cos(a * 8.0));
    heart = max(heart, stamen);
    color = vec4(0, m, 0, m * (0.2 + 0.8 * heart) * (0.34 + 0.66 * fract(vKind.y * 13.7)));
  } else if (vKind.x < 1.5) {
    // A leaf: two arcs meeting in points.
    vec2 q = vec2(local.x, abs(local.y));
    float d = length(q - vec2(0.0, -0.95)) - 1.38;
    color = vec4(0, 0, smoothstep(soft, -soft, d), 0);
  } else {
    float m = smoothstep(soft, -soft, length(local * vec2(1.0, 1.35)) - 0.8);
    color = vec4(0, m, 0, m * 0.35);
  }
}`;

// Colour for a mask: dark against the light, rimmed where it faces it, petals glowing through.
const LIMBS = `
uniform sampler2D image;
uniform float far, glow_;
${LIGHT}
void main() {
  vec2 p = view(uv);
  float aspect = size.x / size.y;
  vec4 m = texture(image, uv);
  if (max(m.r, max(m.g, m.b)) < 0.004) discard;
  vec2 to = sunAt() - p;
  float away = length(to);
  vec2 step_ = to / max(away, 1e-3) * (0.0035 + far * 0.005) * vec2(1.0 / aspect, 1.0);
  vec4 n = texture(image, uv + step_);
  float facing = exp(-away * 1.5);
  vec3 tone = sunTone();

  vec3 bark = vec3(0.018, 0.02, 0.036);
  bark += tone * max(m.r - n.r, 0.0) * (0.1 + 0.55 * facing);
  bark += tintA * 0.02 * noise(p * vec2(160.0, 420.0));

  vec3 leaf = vec3(0.018, 0.043, 0.047) + tintA * 0.016 + tone * (0.11 * facing + 0.22 * max(m.b - n.b, 0.0));

  float shade = sat(m.a / max(m.g, 1e-3));
  float patch_ = noise(p * 26.0 + 3.0);
  vec3 flower = petalTone() * mix(vec3(0.42, 0.24, 0.4), vec3(1.02), shade);
  flower = mix(flower, flower * vec3(0.82, 0.8, 0.98), smoothstep(0.62, 0.3, patch_));
  flower *= 0.2 + 0.56 * facing + 0.22 * smoothstep(-0.1, 0.45, p.y) + 0.3 * patch_ + 0.13 * glow_;
  flower += tone * max(m.g - n.g, 0.0) * (0.2 + 0.5 * facing);

  float wood = m.r, green = m.b, bloom_ = m.g;
  vec3 c = bark * wood;
  float a = wood;
  c = c * (1.0 - green) + leaf * green;
  a = a * (1.0 - green) + green;
  c = c * (1.0 - bloom_) + flower * bloom_;
  a = a * (1.0 - bloom_) + bloom_;
  // Distance takes the contrast away.
  c = mix(c, (airTone() + tone * 0.1 * facing) * a, far * 0.58);
  color = vec4(c, a * (1.0 - far * 0.16));
}`;

const GRASS_VERT = `${HEAD}
${LIBRARY}
layout(location = 0) in vec4 root;    // x, height, lean, width
layout(location = 1) in vec4 trait;   // seed, depth, head, _
uniform float gust, px;
out float across;
out float up;
flat out vec4 vTrait;
flat out float vHalf;
${LIGHT}
void main() {
  float t = float(gl_VertexID >> 1) / 10.0;
  float side = float(gl_VertexID & 1) * 2.0 - 1.0;
  float h = root.y;
  vec2 base = vec2(root.x, -0.53);
  float bend = root.z + sin(flow * (0.7 + 0.5 * trait.x) + root.x * 5.0 + trait.x * 9.0) * 0.022 + sin(flow * 1.9 + trait.x * 31.0) * 0.006 + gust * 0.075;
  vec2 p = base + vec2(bend * t * t * (0.6 + h * 1.6), h * (t - 0.12 * bend * bend * t * t * 6.0));
  vec2 slope = vec2(bend * 2.0 * t * (0.6 + h * 1.6), h);
  vec2 n = normalize(vec2(-slope.y, slope.x));
  float blur = trait.y > 0.5 ? 0.004 : 0.0009;
  float half_ = root.w * pow(1.0 - t * 0.96, 0.8);
  // The tip of some stems carries a seed head.
  if (trait.z > 0.5) half_ = root.w * 0.3 + root.w * 1.5 * exp(-pow((t - 0.93) * 17.0, 2.0));
  float reach = half_ + blur + px;
  p += n * side * reach;
  across = side * reach;
  up = t;
  vTrait = vec4(trait.xyz, blur + px);
  vHalf = half_;
  gl_Position = vec4(p * vec2(2.0 * size.y / size.x, 2.0), 0, 1);
}`;

const GRASS_FRAG = `${HEAD}
${LIBRARY}
in float across;
in float up;
flat in vec4 vTrait;
flat in float vHalf;
out vec4 color;
${LIGHT}
void main() {
  float a = smoothstep(vHalf + vTrait.w, max(vHalf - vTrait.w, -vTrait.w), abs(across));
  if (a <= 0.003) discard;
  vec3 c = vec3(0.01, 0.028, 0.038) + tintA * 0.012;
  vec3 tip = mix(sunTone(), tintA, 0.35);
  c += tip * pow(up, 1.7) * (vTrait.y > 0.5 ? 0.08 : 0.3 + 0.2 * vTrait.z) * (0.35 + 1.0 * vTrait.x);
  c += tip * smoothstep(0.2, 0.9, across / max(vHalf, 1e-4)) * 0.12 * up;
  color = vec4(c * a, a);
}`;

const PETAL_VERT = `${HEAD}
${LIBRARY}
layout(location = 0) in vec2 grid;
layout(location = 1) in vec4 start;   // x share, y share, distance, size
layout(location = 2) in vec4 trait;   // phase, spin, rank, hue
uniform float travel, fall, gust, share, px;
out vec2 leaf;
out vec3 normal_;
out vec3 spot;
flat out vec3 vTrait;
${LIGHT}
mat3 about(vec3 a, float t) {
  float s = sin(t), c = cos(t), k = 1.0 - c;
  return mat3(k * a.x * a.x + c, k * a.x * a.y + a.z * s, k * a.x * a.z - a.y * s,
              k * a.x * a.y - a.z * s, k * a.y * a.y + c, k * a.y * a.z + a.x * s,
              k * a.x * a.z + a.y * s, k * a.y * a.z - a.x * s, k * a.z * a.z + c);
}
void main() {
  float aspect = size.x / size.y;
  float z = start.z;
  float phase = trait.x;
  float shown = smoothstep(trait.z - 0.02, trait.z + 0.02, share);
  if (shown <= 0.0) { gl_Position = vec4(2, 2, 2, 1); return; }
  float big = start.w / z;
  // Far from the plane of focus, a petal spreads into a soft shape.
  float blur = abs(z - 1.35) / z * (z < 1.35 ? 0.0135 : 0.011);
  float margin = big * 1.5 + blur + 0.1;
  vec2 room = vec2(aspect + margin * 2.0, 1.0 + margin * 2.0);
  vec2 go = vec2(travel * (0.8 + 0.4 * fract(phase * 3.7)), -fall * (0.7 + 0.6 * fract(phase * 5.3))) / (0.45 + z * 0.55);
  vec2 p = mod(start.xy * room + go, room) - room * 0.5;
  float w = flow * (0.55 + 0.5 * fract(phase * 7.1)) + phase * 6.283;
  p += vec2(sin(w) * 0.035 + sin(w * 2.3 + 1.0) * 0.012, cos(w * 1.31) * 0.022) / (0.6 + z * 0.4);
  p.y += sin(p.x * 5.0 - travel * 7.0 + phase) * gust * 0.03;

  // A played note stirs the air above its key.
  float lifted = 0.0;
  for (int i = 0; i < 8; i++) {
    vec4 h = hits[i];
    if (h.z > 3.0 || calm > 0.5) continue;
    vec2 d = p - seen(h.xy) - vec2(0.0, 0.08);
    float near = exp(-dot(d, d) * 22.0);
    float e = h.z * 3.6 * exp(1.0 - h.z * 3.6);
    lifted += h.w * near * e;
    p += vec2(d.x * 0.22, 0.075) * h.w * near * e;
  }

  float soft = (blur + px) / big;
  float reach = 1.0 + soft * 2.4;
  vec2 g = grid * reach;                      // x across -1..1, y along -1..1
  // Cupped across, curled along.
  float cup = 0.42 + 0.3 * fract(phase * 11.0);
  float curl = 0.3 * sin(phase * 17.0);
  vec3 local = vec3(g.x * 0.74, g.y, cup * g.x * g.x * 0.62 + curl * g.y * g.y - 0.2);
  vec3 tu = vec3(0.74, 0.0, cup * 1.24 * g.x);
  vec3 tv = vec3(0.0, 1.0, 2.0 * curl * g.y);
  vec3 axis = normalize(vec3(sin(phase * 13.0), cos(phase * 19.0), sin(phase * 23.0) * 0.7));
  float roll = flow * (0.35 + 0.95 * fract(trait.y)) * (trait.y > 0.5 ? 1.0 : -1.0) + travel * 4.0 + lifted * 1.6 + phase * 31.0;
  mat3 m = about(axis, roll) * about(vec3(0, 0, 1), phase * 6.283 + sin(w * 0.7) * 0.7);
  vec3 v = m * local * big;
  vec2 q = p + v.xy / (1.0 + v.z * 0.9);

  leaf = g;
  normal_ = m * normalize(cross(tu, tv));
  spot = vec3(q, z);
  vTrait = vec3(soft, trait.w, shown / (1.0 + soft * 0.55));
  gl_Position = vec4(q * vec2(2.0 / aspect, 2.0), 0, 1);
}`;

const PETAL_FRAG = `${HEAD}
${LIBRARY}
in vec2 leaf;
in vec3 normal_;
in vec3 spot;
flat in vec3 vTrait;
out vec4 color;
uniform float glow_;
${LIGHT}
void main() {
  // Narrow at the stalk, broad toward a notched tip.
  float y = leaf.y * 0.5 + 0.5;
  float wide = pow(max(sin(3.14159 * pow(clamp(y * 0.93 + 0.035, 0.0, 1.0), 1.25)), 0.0), 0.72);
  float d = (abs(leaf.x) - wide) * 0.72;
  float notch = y - (0.985 - 0.17 * exp(-leaf.x * leaf.x * 24.0));
  d = max(d, max(notch, -y + 0.015) * 1.4);
  float soft = vTrait.x;
  float a = smoothstep(soft, -soft, d) * vTrait.z;
  if (a <= 0.003) discard;

  vec3 n = normalize(normal_);
  if (n.z < 0.0) n = -n;
  vec3 toSun = vec3(sunAt() - spot.xy, 0.35);
  float away = length(toSun.xy);
  toSun = normalize(toSun);
  float facing = exp(-away * 1.7);
  float lambert = max(dot(n, toSun), 0.0);
  float through = 1.0 - abs(n.z);
  vec3 base = petalTone();
  base = mix(base, mix(tintA, vec3(1.0), 0.45), vTrait.y * 0.45);
  vec3 heart = base * vec3(0.92, 0.55, 0.68);
  vec3 body = mix(heart, base, smoothstep(0.0, 0.62, y));
  // Cool sky from above, the low sun from the side, and light passing through the thin edge.
  vec3 c = body * (vec3(0.2, 0.22, 0.34) + sunTone() * (0.42 * lambert + 0.08));
  c += body * sunTone() * facing * (0.32 + 0.45 * through + 0.25 * smoothstep(0.55, 1.0, abs(leaf.x) / max(wide, 0.05)));
  float vein = exp(-leaf.x * leaf.x * 260.0) * smoothstep(0.8, 0.1, y) * step(soft, 0.2);
  c *= 1.0 - 0.16 * vein;
  vec3 r = reflect(-toSun, n);
  c += vec3(0.16) * pow(max(r.z, 0.0), 14.0) * (1.0 - min(soft, 1.0));
  c *= 0.92 + 0.12 * glow_;
  // Depth: the farthest sink into the air.
  c = mix(c, airTone() * 1.5 + sunTone() * 0.12 * facing, smoothstep(1.5, 3.4, spot.z) * 0.6);
  color = vec4(c * a, a * 0.96);
}`;

const MOTE_VERT = `${HEAD}
${LIBRARY}
layout(location = 0) in vec4 seed;
uniform float travel;
out vec3 tone;
${LIGHT}
void main() {
  float aspect = size.x / size.y;
  vec2 room = vec2(aspect + 0.1, 1.1);
  vec2 p = mod(seed.xy * room + vec2(travel * 0.45 * (0.4 + seed.z), flow * 0.006 * (seed.w - 0.35)), room) - room * 0.5;
  p += vec2(sin(flow * 0.31 + seed.z * 40.0), cos(flow * 0.23 + seed.w * 40.0)) * 0.018;
  float wink = 0.5 + 0.5 * sin(flow * (0.5 + seed.w) + seed.z * 60.0);
  float facing = exp(-length(p - sunAt()) * 2.2);
  tone = mix(sunTone(), tintA, seed.w * 0.5) * (0.12 + 0.7 * facing) * wink * wink * presence;
  vec2 px = vec2(p.x * size.y + size.x * 0.5, size.y * (0.5 - p.y));
  tone *= 1.0 - 0.8 * veil(px);
  gl_PointSize = (1.2 + 1.8 * seed.z) * ratio;
  gl_Position = vec4(p.x * 2.0 / aspect, p.y * 2.0, 0, 1);
}`;

const MOTE_FRAG = `${HEAD}
in vec3 tone;
out vec4 color;
void main() {
  float a = smoothstep(0.5, 0.1, length(gl_PointCoord - 0.5));
  color = vec4(tone * a, a * 0.2);
}`;

function random(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The planting is drawn by hand: each limb is a curve from an edge of the frame, given as
// [distance in from that edge, height] on a 1.6 wide picture, and grows its own twigs.
const LIMBS_NEAR = [
  { side: -1, at: [[-0.06, 0.24], [0.14, 0.36], [0.36, 0.27], [0.62, 0.39]], thick: 0.019, twigs: 17 },
  { side: -1, at: [[0.19, 0.33], [0.23, 0.24], [0.3, 0.19], [0.43, 0.17]], thick: 0.0065, twigs: 6, give: 0.6 },
  { side: -1, at: [[-0.05, 0.47], [0.05, 0.45], [0.12, 0.5], [0.24, 0.52]], thick: 0.008, twigs: 5 },
  { side: 1, at: [[-0.06, -0.06], [0.1, 0.0], [0.11, 0.15], [0.3, 0.2]], thick: 0.0105, twigs: 10 },
  { side: 1, at: [[0.08, 0.07], [0.17, 0.05], [0.2, 0.08], [0.27, 0.06]], thick: 0.0042, twigs: 3, give: 0.5 },
];
const LIMBS_FAR = [
  { side: 1, at: [[-0.08, 0.4], [0.12, 0.42], [0.25, 0.31], [0.47, 0.37]], thick: 0.016, twigs: 14 },
  { side: -1, at: [[-0.06, 0.02], [0.07, 0.1], [0.1, 0.09], [0.21, 0.17]], thick: 0.01, twigs: 8 },
  { side: 1, at: [[-0.05, -0.2], [0.07, -0.12], [0.16, -0.14], [0.2, -0.05]], thick: 0.007, twigs: 6 },
];

function grow(limbs, aspect, seed) {
  const rnd = random(seed);
  const between = (a, b) => a + (b - a) * rnd();
  const reach = Math.min(Math.max(aspect / 1.6, 0.46), 1.2);
  const bulk = Math.min(Math.max(Math.sqrt(reach), 0.72), 1.05);
  const wood = [];
  const flora = [];
  const flower = (x, y, give, s = 1) => {
    const open = rnd();
    flora.push(x, y, (open < 0.14 ? 0.0058 : between(0.0078, 0.0188)) * bulk * s, between(0, 6.28), give, rnd(), open < 0.12 ? 2 : 0, between(0.2, 1));
  };
  const leaf = (x, y, turn, give) => flora.push(x + Math.cos(turn) * 0.012, y + Math.sin(turn) * 0.012, between(0.011, 0.019) * bulk, turn, give, rnd(), 1, 1);

  // A stroke from a to b that bows by `bow`, returned as points so others can grow from it.
  const stroke = (from, to, bow, r0, r1, give0, give1, steps) => {
    const points = [];
    const dx = to[0] - from[0];
    const dy = to[1] - from[1];
    for (let i = 0; i <= steps; i += 1) {
      const t = i / steps;
      const arc = Math.sin(t * Math.PI) * bow + (i && i < steps ? between(-0.045, 0.045) : 0);
      points.push({ x: from[0] + dx * t - dy * arc, y: from[1] + dy * t + dx * arc, r: r0 + (r1 - r0) * t, give: give0 + (give1 - give0) * t });
    }
    for (let i = 0; i < steps; i += 1) {
      const a = points[i];
      const b = points[i + 1];
      wood.push(a.x, a.y, b.x, b.y, a.r, b.r, a.give, b.give);
    }
    return points;
  };

  for (const limb of limbs) {
    const [p0, p1, p2, p3] = limb.at.map(([u, v]) => [limb.side * (aspect / 2 - u * reach), v]);
    const thick = limb.thick * bulk;
    const spine = [];
    const steps = 18;
    const start = limb.give ?? 0;
    for (let i = 0; i <= steps; i += 1) {
      const t = i / steps;
      const s = 1 - t;
      const kink = i && i < steps ? 0.006 : 0;
      spine.push({
        x: s * s * s * p0[0] + 3 * s * s * t * p1[0] + 3 * s * t * t * p2[0] + t * t * t * p3[0] + between(-kink, kink),
        y: s * s * s * p0[1] + 3 * s * s * t * p1[1] + 3 * s * t * t * p2[1] + t * t * t * p3[1] + between(-kink, kink),
        r: thick * (1 - 0.86 * t ** 0.8),
        give: start + t * (1 - start * 0.4),
      });
    }
    for (let i = 0; i < steps; i += 1) {
      const a = spine[i];
      const b = spine[i + 1];
      wood.push(a.x, a.y, b.x, b.y, a.r, b.r, a.give, b.give);
    }
    for (let i = 0; i < limb.twigs; i += 1) {
      const t = i === limb.twigs - 1 ? 1 : (i + between(0.2, 0.9)) / limb.twigs;
      const k = Math.min(Math.floor(t * steps), steps - 1);
      const a = spine[k];
      const b = spine[k + 1];
      const heading = Math.atan2(b.y - a.y, b.x - a.x);
      const turn = heading + (i % 2 ? 1 : -0.75) * between(0.45, 1.25) * (t === 1 ? 0.2 : 1);
      const long = between(0.035, 0.11) * bulk * (1 - t * 0.35) * (thick > 0.009 ? 1 : 0.7);
      const tip = [a.x + Math.cos(turn) * long, a.y + Math.sin(turn) * long + long * 0.22];
      const give = a.give + 0.35;
      const twig = stroke([a.x, a.y], tip, between(-0.2, 0.2), Math.max(a.r * 0.5, 0.0017), 0.0007, a.give, give, 5);
      if (rnd() < 0.55) {
        const m = twig[2];
        const side = turn + (rnd() < 0.5 ? 1 : -1) * between(0.6, 1.1);
        const end = [m.x + Math.cos(side) * long * 0.5, m.y + Math.sin(side) * long * 0.5];
        stroke([m.x, m.y], end, between(-0.15, 0.15), 0.0012, 0.0006, m.give, m.give + 0.25, 3);
        for (let j = 0; j < 3; j += 1) flower(end[0] + between(-0.012, 0.012), end[1] + between(-0.012, 0.012), m.give + 0.25);
      }
      // Blossom gathers at the ends and in small knots along the way.
      const crowd = Math.floor(between(2, 7));
      for (let j = 0; j < crowd; j += 1) flower(tip[0] + between(-0.022, 0.022) * bulk, tip[1] + between(-0.018, 0.018) * bulk, give);
      for (const point of [twig[1], twig[3]]) {
        if (rnd() < 0.5) flower(point.x + between(-0.007, 0.007), point.y + between(-0.007, 0.007), point.give, 0.82);
        if (rnd() < 0.34) leaf(point.x, point.y, turn + between(-1.6, 1.6), point.give);
      }
      if (rnd() < 0.5) leaf(tip[0], tip[1], turn + between(-0.9, 0.9), give);
    }
  }
  return { wood: new Float32Array(wood), flora: new Float32Array(flora) };
}

// Points of light through leaves, gathered into crowns around the edge of the picture.
function scatter(aspect, seed, crowns, scale, strength) {
  const rnd = random(seed);
  const bell = () => (rnd() + rnd() + rnd() - 1.5) / 1.5;
  const list = [];
  for (const [u, v, wx, wy, count, hue] of crowns) {
    for (let i = 0; i < count; i += 1) {
      const k = rnd();
      list.push(u * aspect / 2 + bell() * wx * Math.min(aspect, 1.6), v + bell() * wy, (0.006 + 0.03 * k * k) * scale, rnd(), strength * (0.35 + 0.8 * rnd()) * (1 - k * 0.45), Math.min(Math.max(hue + bell() * 0.35, 0), 1), k, 0);
    }
  }
  return new Float32Array(list);
}
const CROWNS_FAR = [[0.62, 0.2, 0.2, 0.18, 44, 0.2], [-0.82, 0.02, 0.14, 0.22, 46, 0.9], [0.92, -0.14, 0.1, 0.18, 28, 0.8], [-0.5, -0.19, 0.26, 0.07, 26, 0.75], [0.36, -0.22, 0.28, 0.06, 26, 0.1], [-0.95, 0.36, 0.14, 0.14, 22, 0.85], [0.1, -0.27, 0.2, 0.04, 12, 0.4]];
const CROWNS_MID = [[0.8, 0.34, 0.14, 0.14, 13, 0.2], [-0.92, -0.14, 0.09, 0.2, 10, 0.7], [0.98, 0.1, 0.06, 0.22, 8, 0.5], [-0.6, 0.44, 0.24, 0.07, 8, 0.35]];

function blades(aspect, count) {
  const rnd = random(31);
  const half = aspect / 2;
  const tall = Math.min(1, 0.55 + aspect * 0.35);
  const list = [];
  for (let i = 0; i < count; i += 1) {
    const soft = i < count * 0.22 ? 1 : 0;
    const side = rnd() < 0.56 ? -1 : 1;
    // Dense in the corners, thinning to almost nothing under the lanes.
    const inward = rnd() < 0.86 ? rnd() ** 2.1 * 0.52 : rnd();
    const x = side * (half + 0.03 - inward * (half + 0.03));
    const edge = Math.abs(x) / half;
    const head = !soft && rnd() < 0.09 ? 1 : 0;
    const height = (0.07 + 0.34 * edge ** 3 * (0.35 + 0.65 * rnd()) + 0.07 * rnd() + head * 0.06) * tall;
    const lean = (rnd() - 0.5) * 0.11 - side * edge * 0.035;
    list.push(x, height, lean, head ? 0.0015 : (soft ? 0.007 : 0.0017) + 0.0062 * rnd() ** 3, rnd(), soft, head, 0);
  }
  return new Float32Array(list);
}

const PETALS = 340;

// Two batches so grass can stand between the far petals and the near ones.
function petals() {
  const rnd = random(9);
  const all = [];
  for (let i = 0; i < PETALS; i += 1) {
    const roll = rnd();
    // A few close and large, most in the middle distance, many small and far.
    const z = roll < 0.04 ? 0.55 + rnd() * 0.3 : roll < 0.55 ? 1.0 + rnd() * 0.7 : 1.7 + rnd() * 1.8;
    all.push([rnd(), rnd(), z, 0.019 + 0.009 * rnd(), rnd(), rnd(), rnd(), rnd()]);
  }
  all.sort((a, b) => b[2] - a[2]);
  return [new Float32Array(all.filter((p) => p[2] >= 1.2).flat()), new Float32Array(all.filter((p) => p[2] < 1.2).flat())];
}

export default {
  id: 'bloom',
  scale: [0.55, 0.9, 1],
  bloom: 0.32,
  create(kit) {
    const { gl } = kit;
    const detail = kit.detail;
    const sky = kit.pass(SKY);
    const limbs = kit.pass(LIMBS);
    const lights = kit.program(LIGHTS_VERT, LIGHTS_FRAG);
    const wood = kit.program(WOOD_VERT, WOOD_FRAG);
    const flora = kit.program(FLORA_VERT, FLORA_FRAG);
    const grass = kit.program(GRASS_VERT, GRASS_FRAG);
    const petal = kit.program(PETAL_VERT, PETAL_FRAG);
    const mote = kit.program(MOTE_VERT, MOTE_FRAG);
    // Float targets: the alpha channel carries the shading inside each flower.
    const farShade = kit.target(2, 2);
    const nearShade = kit.target(2, 2);

    const cells = 6;
    const grid = [];
    for (let y = 0; y < cells; y += 1) {
      for (let x = 0; x < cells; x += 1) {
        for (const [i, j] of [[0, 0], [1, 0], [0, 1], [0, 1], [1, 0], [1, 1]]) grid.push(((x + i) / cells) * 2 - 1, ((y + j) / cells) * 2 - 1);
      }
    }
    const shape = kit.mesh(new Float32Array(grid), 2, [[0, 2, 0]]);
    const batches = petals().map((data) => {
      const mesh = kit.mesh(data, 8, [[1, 4, 0], [2, 4, 4]], { instanced: true });
      gl.bindVertexArray(mesh.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, shape.buffer);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
      gl.bindVertexArray(null);
      return mesh;
    });
    const seeds = new Float32Array([50, 80, 130][detail] * 4).map(random(14));
    const motes = kit.mesh(seeds, 4, [[0, 4, 0]], { instanced: false });

    const quads = (data) => kit.mesh(data, 8, [[0, 4, 0], [1, 4, 4]], { instanced: true, dynamic: true });
    let planted = null;
    let built = 0;
    let travel = null;
    let fall = 0;
    let last = 0;
    const smooth = { gust: 0, glow: 0, share: 0.6, apart: null };
    const sent = { apart: 0, gust: 0, glow_: 0, share: 0, travel: 0, fall: 0, blur: 0, far: 0, px: 0, image: null };

    // Buffers are sized once with room to spare, so a resize only rewrites them.
    function plant(aspect) {
      const sets = {
        far: grow(LIMBS_FAR, aspect, 4),
        near: grow(LIMBS_NEAR, aspect, 11),
        farLights: scatter(aspect, 2, CROWNS_FAR, 1.05, 0.27),
        midLights: scatter(aspect, 8, CROWNS_MID, 1.6, 0.17),
        grass: blades(aspect, [90, 170, 260][detail]),
      };
      if (!planted) {
        planted = {};
        const room = (n) => new Float32Array(Math.ceil(n * 1.6 / 8) * 8);
        for (const key of ['far', 'near']) planted[key] = { wood: quads(room(sets[key].wood.length)), flora: quads(room(sets[key].flora.length)) };
        for (const key of ['farLights', 'midLights', 'grass']) planted[key] = quads(room(sets[key].length));
      }
      const fill = (mesh, data) => {
        mesh.used = Math.min(data.length / 8, mesh.count);
        mesh.update(data, mesh.used * 8);
      };
      for (const key of ['far', 'near']) {
        fill(planted[key].wood, sets[key].wood);
        fill(planted[key].flora, sets[key].flora);
      }
      for (const key of ['farLights', 'midLights', 'grass']) fill(planted[key], sets[key]);
    }

    function instances(program, scene, mesh, count = 4, mode = gl.TRIANGLE_STRIP) {
      program.use(scene, sent);
      gl.bindVertexArray(mesh.vao);
      gl.drawArraysInstanced(mode, 0, count, mesh.used ?? mesh.count);
    }

    // Draws one depth of the planting into its mask; MAX keeps overlaps from building up.
    function mask(scene, target, set, blur) {
      target.bind();
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.blendEquation(gl.MAX);
      gl.blendFunc(gl.ONE, gl.ONE);
      sent.blur = Math.max(blur, 0.8 / target.height);
      instances(wood, scene, set.wood);
      instances(flora, scene, set.flora);
      gl.blendEquation(gl.FUNC_ADD);
      gl.disable(gl.BLEND);
    }

    return {
      resize(w, h) {
        nearShade.resize(w, h);
        farShade.resize(w * 0.6, h * 0.6);
        const aspect = w / h;
        if (Math.abs(aspect - built) > 0.005) {
          built = aspect;
          plant(aspect);
        }
      },

      draw(scene) {
        const out = gl.getParameter(gl.FRAMEBUFFER_BINDING);
        const dt = scene.dt || 0;
        const slow = 1 - Math.exp(-dt * 1.6);
        // Wind arrives in phrases, leans harder with the bass and breaks loose on a drop.
        const phrase = Math.max(0, Math.sin(scene.flow * 0.37) * Math.sin(scene.flow * 0.13 + 1.1));
        const wind = scene.calm ? 0.08 : phrase * 0.55 + scene.bass * 0.4 + scene.drop * 0.75 - scene.build * 0.25;
        smooth.gust += (Math.max(wind, 0) - smooth.gust) * slow;
        smooth.glow += (scene.intensity * 0.5 + scene.level * 0.35 + scene.drop * 0.55 + scene.build * 0.3 - smooth.glow) * slow;
        smooth.share += (Math.min(scene.density, 1.5) * (0.46 + 0.3 * scene.combo + 0.24 * scene.intensity) - smooth.share) * slow;
        const playing = scene.field.w > 0 ? 1 : 0;
        smooth.apart = smooth.apart === null ? playing : smooth.apart + (playing - smooth.apart) * slow;
        sent.apart = smooth.apart;
        if (travel === null) {
          travel = scene.flow * 0.05;
          fall = scene.flow * 0.05;
          last = scene.flow;
        }
        const moved = Math.min(Math.max(scene.flow - last, 0), 0.25);
        last = scene.flow;
        travel += moved * (0.028 + 0.13 * smooth.gust);
        fall += moved * (0.052 - 0.018 * smooth.gust);
        sent.gust = smooth.gust;
        sent.glow_ = smooth.glow;
        sent.share = smooth.share;
        sent.travel = travel;
        sent.fall = fall;
        sent.px = 1 / nearShade.height;

        mask(scene, farShade, planted.far, 0.0065);
        mask(scene, nearShade, planted.near, 0.0009);

        gl.bindFramebuffer(gl.FRAMEBUFFER, out);
        gl.viewport(0, 0, nearShade.width, nearShade.height);
        sky.draw(scene, sent);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE);
        instances(lights, scene, planted.farLights);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        sent.far = 1;
        sent.image = farShade;
        limbs.draw(scene, sent);
        gl.blendFunc(gl.ONE, gl.ONE);
        instances(lights, scene, planted.midLights);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        petal.use(scene, sent);
        gl.bindVertexArray(batches[0].vao);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, shape.count, batches[0].count);
        sent.far = 0;
        sent.image = nearShade;
        limbs.draw(scene, sent);
        instances(grass, scene, planted.grass, 22);
        petal.use(scene, sent);
        gl.bindVertexArray(batches[1].vao);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, shape.count, batches[1].count);
        gl.disable(gl.BLEND);
      },

      sharp(scene) {
        mote.use(scene, sent);
        gl.bindVertexArray(motes.vao);
        gl.drawArrays(gl.POINTS, 0, motes.count);
      },
    };
  },
};
