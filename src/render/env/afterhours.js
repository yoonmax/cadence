import { HEAD, LIBRARY } from '../glsl.js';

// A city after rain has started, seen across a wet avenue through a long lens: three depths of
// towers with haze between them, traffic far out of focus, everything repeated on the ground.

const HORIZON = -0.165;     // view units, y up: where the city stands
const DRIFT = 'float drift = sin(flow * 0.047) * 0.022 + sin(flow * 0.019 + 1.3) * 0.014;';

// Shared by the passes that paint light: two temperatures, both pulled toward the piece.
const PALETTE = `
uniform float energy;
vec3 tungsten() { return mix(vec3(1.0, 0.63, 0.32), tintB, 0.3); }
vec3 daylight() { return mix(vec3(0.46, 0.80, 0.86), tintA, 0.42); }
vec3 hazeTone() { return (vec3(0.046, 0.112, 0.138) + mix(tintA, tintB, 0.5) * 0.062) * (0.88 + 0.42 * energy); }
// Behind the lanes the air glows less, very gradually, so the engine's narrower veil never
// finds haze bright enough to cut a line through. A tall screen has no sides to spare.
float quiet(float x) {
  if (field.z < 1.0) return 1.0;
  float low = mix(1.0, 0.64, smoothstep(0.6, 1.2, size.x / size.y));
  return mix(low, 1.0, smoothstep(0.25, 1.15, abs(x * size.y + size.x * 0.5 - field.x - field.z * 0.5) / field.z));
}
`;

const SKY = `
uniform float horizon;
${PALETTE}
void main() {
  ${DRIFT}
  vec2 p = view(uv);
  float high = p.y - horizon;
  vec3 zenith = vec3(0.016, 0.043, 0.068) + tintA * 0.017;
  vec3 low = (vec3(0.072, 0.176, 0.208) + tintA * 0.085) * (0.9 + 0.4 * energy);
  vec3 c = mix(low, zenith, smoothstep(0.0, 0.62, high));
  // Overcast lit from underneath by the streets.
  vec2 q = vec2(p.x + drift * 0.15, high) * vec2(1.5, 3.6) + vec2(flow * 0.006, 0);
  float cloud = fbm(q + 0.55 * vec2(noise(q * 1.7), noise(q * 1.7 + 9.0)));
  float belly = smoothstep(0.4, 0.74, cloud) * exp(-high * 1.7);
  vec3 sodium = mix(tungsten(), tintB, 0.45);
  c += mix(hazeTone(), sodium * 0.42, 0.55) * belly * (0.5 + 0.8 * energy);
  // Two districts glowing somewhere behind the towers, off the centre line.
  float aspect = size.x / size.y;
  vec2 a = (p - vec2(aspect * 0.23, horizon)) * vec2(2.1, 4.2);
  vec2 b = (p - vec2(-aspect * 0.3, horizon)) * vec2(2.6, 5.5);
  c += sodium * exp(-dot(a, a)) * (0.12 + 0.3 * energy) * (0.6 + 0.8 * cloud);
  c += daylight() * exp(-dot(b, b)) * (0.08 + 0.18 * energy) * (0.6 + 0.8 * cloud);
  // Resolution: the sky thins toward morning.
  c += tintA * 0.035 * smoothstep(2.0, 3.0, act) * exp(-high * 1.4);
  if (high < 0.0) c = mix(c, vec3(0.008, 0.018, 0.025), smoothstep(0.0, -0.02, high));
  color = vec4(c * quiet(p.x), 1);
}`;

const HAZE = `
uniform float horizon, thick, reach, seed;
${PALETTE}
void main() {
  ${DRIFT}
  vec2 p = view(uv);
  float high = p.y - horizon;
  vec2 q = vec2(p.x + drift * 0.4 + flow * 0.004 * (1.0 + seed), high) * vec2(3.2, 11.0) + seed * 17.0;
  float roll = noise(q + noise(q * 0.6) * 1.6) * 0.65 + noise(q * 2.3) * 0.35;
  float a = sat(thick * exp(-max(high, 0.0) / reach) * (0.35 + 1.1 * roll)) * smoothstep(-0.03, 0.005, high);
  vec3 c = hazeTone() * (0.85 + 0.5 * roll) + tungsten() * 0.07 * exp(-max(high, 0.0) / 0.05) * (0.4 + energy);
  // Each district throws its own colour up into the wet air.
  float district = noise(vec2(p.x * 3.4 + seed * 5.0 + 2.0, seed));
  vec3 spill = mix(daylight(), mix(tungsten(), tintB, 0.5), smoothstep(0.3, 0.7, district));
  c += spill * (0.04 + 0.27 * energy) * exp(-max(high, 0.0) / (0.085 + 0.06 * seed)) * (0.35 + 1.1 * noise(vec2(p.x * 6.0 - seed * 3.0, 4.0)));
  color = vec4(c * quiet(p.x) * a, a);
}`;

const TOWER_VERT = `${HEAD}
${LIBRARY}
layout(location = 0) in vec4 form;   // centre x, half width, base, top (view units above the horizon)
layout(location = 1) in vec4 trait;  // seed, style, lit share, warmth
uniform float horizon, shift, px;
out vec2 local;
out float high;
flat out vec4 vForm;
flat out vec4 vTrait;
void main() {
  ${DRIFT}
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  float hw = form.y + px * 2.0;
  float foot = form.z <= 0.0 ? -0.012 : form.z;
  float y = mix(foot, form.w + px * 2.0, corner.y);
  local = vec2((corner.x * 2.0 - 1.0) * hw, y - form.z);
  high = y;
  vForm = form;
  vTrait = trait;
  float x = form.x + local.x + drift * shift;
  gl_Position = vec4(x * 2.0 * size.y / size.x, (horizon + y) * 2.0, 0, 1);
}`;

const TOWER_FRAG = `${HEAD}
${LIBRARY}
in vec2 local;
in float high;
flat in vec4 vForm;
flat in vec4 vTrait;
out vec4 color;
uniform float px, depth, lift, wave, swell;
uniform vec2 pane;
${PALETTE}
// Share of a pixel covered by a repeating bar, so fine grids never shimmer.
float upTo(float x, float duty) { return floor(x) * duty + min(fract(x), duty); }
float bars(float x, float duty, float w) { return (upTo(x + w * 0.5, duty) - upTo(x - w * 0.5, duty)) / w; }

void main() {
  float hw = vForm.y, tall = vForm.w - vForm.z, seed = vTrait.x, style = vTrait.y;
  float side = hw - abs(local.x);
  float alpha = sat(side / px + 0.5) * sat((tall - local.y) / px + 0.5);
  if (alpha <= 0.0) discard;

  // Facade: near black, a little sky in the glass, one edge catching the glow.
  vec3 c = vec3(0.006, 0.016, 0.022) + vec3(0.004, 0.010, 0.013) * (1.0 - depth);
  float sheen = noise(vec2(local.x * 38.0 + seed * 9.0, local.y * 2.5));
  c += daylight() * (0.006 + 0.012 * sheen) * smoothstep(-0.2, 0.55, high);
  float lit = hash1(seed + 3.0) > 0.5 ? 1.0 : -1.0;
  c += hazeTone() * 0.55 * smoothstep(max(px * 3.0, 0.006), 0.0, hw - local.x * lit);
  c += hazeTone() * 0.45 * smoothstep(px * 2.5, 0.0, tall - local.y);

  float ribs = 1.0 - bars(local.x / (pane.x * 2.9) + seed, 0.9, px / (pane.x * 2.9));
  c += daylight() * ribs * 0.016 * (1.0 - depth) * smoothstep(0.0, 0.3, high);

  vec2 cell = pane * (0.82 + 0.42 * vec2(hash1(seed + 1.0), hash1(seed + 2.0)));
  vec2 duty = style < 0.5 ? vec2(0.52, 0.5) : style < 1.5 ? vec2(0.9, 0.34) : style < 2.5 ? vec2(0.34, 0.82) : vec2(0.68, 0.58);
  vec2 q = vec2(local.x + hw, local.y) / cell + vec2(seed * 7.0, 0.35);
  vec2 w = vec2(px) / cell * 1.05;
  float cover = bars(q.x, duty.x, w.x) * bars(q.y, duty.y, w.y);
  float margin = max(cell.x * 0.45, 0.0025);
  cover *= sat((side - margin) / px + 0.5) * sat((tall - local.y - cell.y * 0.7) / px + 0.5) * step(0.0, high);

  vec2 id = floor(q);
  // Offices light by the floor, homes by the window.
  float run = style > 0.5 && style < 1.5 ? floor((id.x + hash1(id.y + seed) * 5.0) / 4.0) : id.x;
  float own = hash(vec2(run, id.y) + seed * 31.0);
  float floorLight = hash(vec2(id.y * 0.73, seed * 11.0));
  float order = own * 0.62 + floorLight * 0.38;
  float front = (1.0 - wave) * 0.8 + 0.12;
  float share = vTrait.z + lift + wave * 0.42 * smoothstep(front + 0.06, front - 0.06, high);
  float on = smoothstep(order - 0.025, order + 0.025, share);
  float fickle = hash(vec2(id.y, run) * 1.7 + seed);
  if (fickle < 0.13) on *= smoothstep(-0.25, 0.25, sin(flow * (0.09 + fickle * 1.3) + own * 40.0));

  float warmth = vTrait.w + (hash(vec2(run, id.y * 3.1) + seed) - 0.5) * 0.55;
  vec3 glass = mix(daylight(), tungsten(), smoothstep(0.38, 0.62, warmth));
  float power = hash(vec2(id.y, run) + seed * 5.0);
  float inside = fract(q.y) / duty.y;
  // Lamps near the ceiling, and here and there a blind half drawn.
  float shade = 0.62 + 0.5 * inside;
  shade *= 1.0 - 0.6 * step(0.72, fickle) * smoothstep(0.55, 0.66, inside) * sat(0.004 / w.x);
  vec3 emit = glass * on * shade * (0.3 + 1.3 * power * power * power) * (0.8 + 0.42 * energy + 0.08 * swell);
  c += emit * cover;
  c += (vec3(0.004, 0.012, 0.016) + daylight() * 0.012) * cover * (1.0 - on);

  // Each depth sinks further into the air, most of all near the ground.
  float air = sat(depth * 0.78 + exp(-max(high, 0.0) / 0.075) * (0.12 + 0.36 * depth));
  float hush_ = quiet(gl_FragCoord.x * px - 0.5 * size.x / size.y);
  c = mix(c, hazeTone() * (1.0 + 0.3 * exp(-max(high, 0.0) / 0.12)) * hush_ + emit * cover * 0.5, air);
  color = vec4(c * alpha, alpha);
}`;

const SIGN_VERT = `${HEAD}
${LIBRARY}
layout(location = 0) in vec4 form;   // centre x, height above the horizon, half width, half height
layout(location = 1) in vec4 trait;  // hue, how lively the city must be to switch it on, parallax, seed
uniform float horizon;
out vec2 local;
flat out vec2 half_;
out vec3 tone;
${PALETTE}
void main() {
  ${DRIFT}
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  float spread = 0.022 + min(form.z, form.w) * 2.0;
  local = corner * (form.zw + spread);
  half_ = form.zw;
  vec3 rose = mix(vec3(1.0, 0.3, 0.55), tintB, 0.34);
  vec3 sea = mix(vec3(0.16, 0.86, 0.95), tintA, 0.3);
  vec3 hue = trait.x < 0.5 ? rose : trait.x < 1.5 ? sea : tungsten();
  float on = smoothstep(trait.y - 0.16, trait.y + 0.16, energy);
  float breathe = 0.9 + 0.1 * sin(flow * (0.4 + 0.3 * fract(trait.w)) + trait.w * 9.0);
  float x = form.x + drift * trait.z;
  tone = hue * on * breathe * (0.55 + 0.55 * energy) * mix(1.0, quiet(x), 0.8);
  gl_Position = vec4((x + local.x) * 2.0 * size.y / size.x, (horizon + form.y + local.y) * 2.0, 0, 1);
}`;

const SIGN_FRAG = `${HEAD}
in vec2 local;
flat in vec2 half_;
in vec3 tone;
out vec4 color;
uniform float px;
void main() {
  vec2 q = abs(local) - half_;
  float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
  float core = smoothstep(px * 1.2, -px * 1.2, d);
  // Louvres across the panel keep it from reading as a flat sticker.
  float louvre = 0.86 + 0.14 * smoothstep(-0.3, 0.3, sin(local.y * 1100.0));
  float air = exp(-max(d, 0.0) / 0.006) * 0.34 + exp(-max(d, 0.0) / 0.018) * 0.12;
  air *= smoothstep(0.02, 0.008, d - min(half_.x, half_.y));
  color = vec4(tone * (core * louvre * 0.95 + air * (1.0 - core)), 0);
}`;

const DISC_VERT = `${HEAD}
${LIBRARY}
layout(location = 0) in vec4 place;  // x, height above the horizon, radius, speed
layout(location = 1) in vec4 kind;   // type, seed, brightness, parallax
uniform float horizon, span, px, swell;
out vec2 local;
out vec3 tone;
out float soft;
out float glassy;
${PALETTE}
void main() {
  ${DRIFT}
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  float type = kind.x, seed = kind.y;
  float x = place.x + drift * kind.w;
  float power = kind.z;
  if (place.w != 0.0) x = mod(place.x + place.w * flow + drift * kind.w + span * 0.5, span) - span * 0.5;
  float r = place.z * (type > 2.5 ? 1.0 : 1.0 + 0.08 * swell);
  float y = place.y + (place.w != 0.0 ? sin(x * 3.1 + 1.0) * 0.004 : 0.0);
  if (type < 0.5) tone = mix(vec3(1.0, 0.88, 0.72), tintA, 0.3);
  else if (type < 1.5) tone = mix(vec3(1.0, 0.2, 0.17), tintB, 0.24);
  else if (type < 2.5) tone = mix(tungsten(), tintB, 0.1);
  else {
    tone = vec3(1.0, 0.16, 0.14);
    float beat_ = 0.5 + 0.5 * sin(flow * 2.1 + seed * 30.0);
    power *= 0.15 + 0.85 * beat_ * beat_ * beat_;
  }
  tone *= power * (0.85 + 0.25 * hash1(seed * 7.0));
  glassy = step(1.4, kind.w);
  soft = max(px * 1.4 / r, 0.1);
  local = corner * 1.9;
  gl_Position = vec4((x + corner.x * r * 1.9) * 2.0 * size.y / size.x, (horizon + y + corner.y * r * 1.9) * 2.0, 0, 1);
}`;

const DISC_FRAG = `${HEAD}
in vec2 local;
in vec3 tone;
in float soft;
in float glassy;
out vec4 color;
void main() {
  float r = length(local);
  // A lens disc: flat, a touch brighter at its rim, and a faint halo from the wet air.
  float disc = (1.0 - smoothstep(1.0 - soft, 1.0 + soft * 0.5, r)) * (0.72 + 0.4 * smoothstep(0.55, 0.97, r));
  float halo = exp(-r * r * 0.9) * 0.24 * smoothstep(1.9, 1.2, r);
  // The closest ones are all lens: thin in the middle, a fine bright edge.
  float ring = (r - 0.9) / max(soft, 0.09);
  float thin = disc * 0.55 + exp(-ring * ring) * 0.55;
  color = vec4(tone * (mix(disc, thin, glassy) + halo * (1.0 - 0.6 * glassy)), 0);
}`;

// The finished city above, its reflection below, and the window the whole thing is seen through.
const GLASS = `
uniform sampler2D city;
uniform float horizon, swell, gust, stage;
${PALETTE}

vec3 wet(vec2 p, vec2 at, float aspect) {
  float deep = horizon - p.y;
  float far = 1.0 / (deep + 0.055);
  vec2 ground = vec2(p.x * far, far);
  // Wind breaks the reflection into short horizontal strokes, finer toward the horizon.
  float stroke = noise(ground * vec2(5.0, 13.0) + vec2(flow * 0.35, -flow * 0.9)) * 0.66
    + noise(ground * vec2(13.0, 29.0) + vec2(-flow * 0.6, -flow * 1.7)) * 0.34;
  float broad = noise(ground * vec2(1.3, 3.2) + vec2(-flow * 0.12, flow * 0.21));
  // Standing water lies in shallow pools; between them the asphalt is only damp.
  float pool = smoothstep(0.47, 0.56, fbm(ground * vec2(0.85, 1.5) + vec2(3.0, 7.0)));
  float rough = mix(1.0, 0.16, pool);
  vec2 push = vec2((stroke - 0.5) * 0.007 + (broad - 0.5) * 0.005, (stroke - 0.5) * 0.03) * (0.35 + deep * 2.2) * (0.45 + 0.35 * rough + 0.35 * swell);
  float tooth = noise(ground * vec2(34.0, 46.0));
  push.x += (tooth - 0.5) * 0.0035 * rough;

  // Ripples from played notes, lying flat on the street.
  float glint = 0.0;
  vec2 px = vec2(uv.x, 1.0 - uv.y) * size;
  for (int i = 0; i < 8; i++) {
    vec4 h = hits[i];
    if (h.z > 2.2 || calm > 0.5) continue;
    vec2 d = (px - h.xy) * vec2(1.0, 2.9) / size.y;
    float r = length(d) + 1e-4;
    float front = 0.025 + h.z * 0.2;
    float env = h.w * (1.0 - h.z / 2.2) * (1.0 - h.z / 2.2) * smoothstep(0.0, 0.08, h.z);
    float ring = (r - front) / (0.012 + h.z * 0.012);
    float shape = exp(-ring * ring) * env;
    push += d / r * shape * sin(ring * 2.6) * 0.022;
    glint += shape;
  }

  // Falling rain dimples the standing water.
#if DETAIL > 0
  vec2 g = ground * vec2(7.5, 3.6);
  vec2 cell = floor(g);
  vec2 roll = hash2(cell);
  float turn = flow * (0.9 + roll.x * 0.8) + roll.y * 9.0;
  float age = fract(turn);
  vec2 centre = cell + 0.25 + 0.5 * hash2(cell + mod(floor(turn), 61.0) * 7.3);
  vec2 o = (g - centre) * vec2(1.0, 1.25);
  float dist = length(o);
  float thin = max(fwidth(dist) * 1.2, 0.025);
  float drop_ = exp(-pow((dist - age * 0.3) / thin, 2.0)) * (1.0 - age) * (1.0 - age) * smoothstep(0.0, 0.1, age) * smoothstep(0.02, 0.1, deep);
  push += o / (dist + 1e-3) * drop_ * 0.008;
  glint += drop_ * 0.28;
#endif

  vec3 mirrored = vec3(0);
  float total = 0.0;
  float stretch = (0.012 + deep * 0.62) * (0.22 + 0.78 * rough) + 0.003;
  float jitter = hash(gl_FragCoord.xy) - 0.5;
  float lod = 0.2 + rough * 1.6;
  for (int i = 0; i < TAPS; i++) {
    float t = (float(i) + 0.5 + jitter * 0.45) / float(TAPS) * 2.0 - 1.0;
    float k = 1.0 - t * t * 0.8;
    // A tall camera sees the reflection a little longer than the thing itself.
    vec2 m = vec2(p.x + push.x, horizon + deep * 0.86 + push.y + t * stretch);
    m.y = max(m.y, horizon + 0.002);
    vec3 got = textureLod(city, vec2(m.x / aspect + 0.5, m.y + 0.5), lod).rgb;
    // Averaging squares lets lamps and windows survive the smear while dark walls fall away.
    mirrored += got * got * k;
    total += k;
  }
  mirrored = sqrt(mirrored / total);
  float shine = mix(1.55, 1.05, smoothstep(0.0, 0.36, deep)) * mix(0.62, 1.05, pool);
  float grain = mix(1.0, 0.62 + 0.76 * smoothstep(0.2, 0.85, tooth), rough * 0.75) * (0.84 + 0.32 * smoothstep(0.25, 0.75, stroke));
  vec3 asphalt = vec3(0.012, 0.024, 0.031) * (0.7 + 0.6 * tooth * smoothstep(0.0, 0.2, deep));
  vec3 c = asphalt * (1.0 - pool * 0.7) + mirrored * shine * grain * vec3(0.9, 0.99, 1.03);
  // The wet edge of each pool catches a line of sky.
  c += hazeTone() * 0.16 * pool * (1.0 - pool) * 4.0 * smoothstep(0.02, 0.09, deep);
  // Two painted lines of the near carriageway, worn and broken into dashes.
  float lane = exp(-pow((far - 7.4) / (0.1 + far * 0.006), 2.0)) * step(0.45, fract(ground.x * 0.6));
  c += vec3(0.035, 0.05, 0.055) * lane * (0.4 + 0.6 * tooth) * (1.0 - pool * 0.8);
  c += (hazeTone() * 0.9 + tungsten() * 0.04) * glint * 0.5;
  // Air lying over the far end of the street, then the barrier along the avenue.
  c += hazeTone() * 0.55 * exp(-deep / 0.018);
  c = mix(c, vec3(0.005, 0.012, 0.017), smoothstep(0.009, 0.0065, deep) * smoothstep(0.0015, 0.003, deep) * 0.85);
  c += hazeTone() * 0.7 * exp(-pow((deep - 0.0095) / 0.0011, 2.0));
  return c;
}

void main() {
  float aspect = size.x / size.y;
  vec2 p = view(uv);
  vec3 c = p.y >= horizon ? textureLod(city, uv, 0.0).rgb : wet(p, uv, aspect);
  // Soft join so the waterline never stair-steps.
  float line = abs(p.y - horizon) * size.y;
  if (line < 1.5) c = mix(c, hazeTone() * 1.1, (1.0 - line / 1.5) * 0.5);

  // Beads resting on the window pane.
  vec2 g = p * 17.0;
  vec2 cell = floor(g);
  vec2 roll = hash2(cell + 40.0);
  if (roll.x > 0.8) {
    vec2 centre = cell + 0.25 + 0.5 * hash2(cell + 2.0);
    vec2 o = (g - centre) * vec2(1.0, 0.9);
    float r = 0.035 + roll.y * roll.y * 0.075;
    float d = length(o) / r;
    float life = smoothstep(-0.2, 0.5, sin(flow * 0.07 + roll.y * 50.0));
    float body = (1.0 - smoothstep(0.75, 1.05, d)) * life;
    if (body > 0.0) {
      vec2 bent = uv - vec2(o.x / aspect, o.y) / 17.0 * 3.2;
      vec3 lens = textureLod(city, vec2(bent.x, max(bent.y, horizon + 0.5)), 2.0).rgb;
      vec3 bead = lens * 1.25 + daylight() * 0.05 * smoothstep(0.1, -0.8, o.y / r);
      bead *= 1.0 - 0.45 * smoothstep(0.35, 1.0, d) * smoothstep(-0.2, 0.7, o.y / r);
      c = mix(c, bead, body * 0.9);
    }
  }

  // A few drops heavy enough to run, sticking and letting go on the way down.
  for (int i = 0; i < DROPS; i++) {
    float n = float(i);
    float period = 17.0 + 13.0 * hash1(n + 4.0);
    float turn = flow / period + hash1(n + 9.0);
    float cycle = mod(floor(turn), 89.0), t = fract(turn);
    float side = mod(n, 2.0) < 0.5 ? -1.0 : 1.0;
    float x = side * aspect * (0.17 + 0.3 * hash1(n * 3.0 + cycle * 1.7));
    float top = 0.12 + 0.36 * hash1(n + cycle * 2.3);
    float steps = t * 7.0;
    float slid = (floor(steps) + smoothstep(0.35, 1.0, fract(steps))) / 7.0;
    float y = top - slid * slid * 0.62 - slid * 0.1;
    float wander = sin(y * 41.0 + n * 3.0) * 0.004 + sin(y * 17.0 + cycle) * 0.006;
    float life = smoothstep(0.0, 0.07, t) * smoothstep(1.0, 0.86, t);
    float r = 0.0085 + 0.0065 * hash1(n + 2.0);
    vec2 o = p - vec2(x + wander, y);
    // The wet track it leaves, thinning upward.
    float above = o.y / max(top - y, 1e-3);
    if (above > 0.0 && above < 1.0) {
      float ty = p.y;
      float tx = p.x - x - sin(ty * 41.0 + n * 3.0) * 0.004 - sin(ty * 17.0 + cycle) * 0.006;
      float track = exp(-tx * tx / (r * r * 0.16)) * (1.0 - above) * life * smoothstep(0.0, 0.05, above);
      float beads = smoothstep(0.45, 0.9, noise(vec2(ty * 190.0, n * 7.0)));
      vec3 lens = textureLod(city, vec2(uv.x - tx * 5.0 / aspect, max(uv.y + 0.02, horizon + 0.5)), 2.0).rgb;
      c = mix(c, lens * 1.2 + daylight() * 0.02, track * (0.25 + 0.55 * beads));
    }
    vec2 e = o / r * vec2(1.12, 0.92 - 0.14 * smoothstep(0.0, 1.0, o.y / r));
    float d = length(e);
    float body = (1.0 - smoothstep(1.0 - 2.5 / (r * size.y), 1.0, d)) * life;
    if (body > 0.0) {
      vec2 bent = uv - vec2(o.x / aspect, o.y) * 4.5;
      vec3 lens = textureLod(city, vec2(bent.x, max(bent.y, horizon + 0.49)), 1.4).rgb;
      vec3 bead = lens * 1.4 + hazeTone() * 0.35;
      bead *= 1.0 - 0.6 * smoothstep(0.4, 1.0, d) * smoothstep(-0.3, 0.8, e.y);
      bead += daylight() * 0.14 * smoothstep(0.55, 0.9, d) * smoothstep(0.0, -0.9, e.y);
      bead += vec3(0.45) * exp(-dot(e - vec2(-0.3, 0.42), e - vec2(-0.3, 0.42)) * 22.0);
      c = mix(c, bead, body);
    }
  }
  if (field.z > 1.0) {
    float off = abs(uv.x * size.x - field.x - field.z * 0.5) / field.z;
    // A tall screen is all lanes: no sides to protect, so the whole picture gets the lift.
    float wide = smoothstep(0.6, 1.2, aspect);
    float aside = max(smoothstep(0.1, 1.1, off), 1.0 - wide);
    c *= 1.0 + stage * mix(0.12, 0.52 + 0.3 * (1.0 - wide), aside);
  }
  color = vec4(c, 1);
}`;

const RAIN_VERT = `${HEAD}
${LIBRARY}
layout(location = 0) in vec4 seed;
uniform float near, gust, slant;
out vec2 local;
out vec3 tone;
void main() {
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  float aspect = size.x / size.y;
  float speed = mix(1.15, 2.3, near) * (0.82 + 0.36 * seed.x);
  float turn = flow * speed + seed.y;
  float cycle = floor(turn);
  float fall = fract(turn);
  float len = mix(0.022, 0.085, near) * (0.6 + 0.8 * seed.z);
  float y = 0.62 - fall * 1.28;
  float x = (hash(vec2(mod(cycle, 97.0), seed.w * 91.0)) - 0.5) * (aspect + 0.4) + slant * (0.62 - y);
  vec2 along = normalize(vec2(-slant, 1.0));
  vec2 across = vec2(along.y, -along.x);
  float wide = mix(0.6, 1.25, near) / size.y;
  vec2 p = vec2(x, y) + along * corner.y * len + across * (corner.x * 2.0 - 1.0) * wide;
  local = vec2(corner.x * 2.0 - 1.0, corner.y);
  // Streaks only show where they catch light: stronger low down, near the street.
  float caught = 0.55 + 0.45 * smoothstep(0.35, -0.2, y);
  float shown = smoothstep(seed.w - 0.12, seed.w + 0.12, gust);
  tone = mix(vec3(0.62, 0.82, 0.9), mix(tintA, tintB, seed.x), 0.55) * mix(0.27, 0.22, near) * caught * shown;
  gl_Position = vec4(p.x * 2.0 / aspect, p.y * 2.0, 0, 1);
}`;

const RAIN_FRAG = `${HEAD}
${LIBRARY}
in vec2 local;
in vec3 tone;
out vec4 color;
uniform vec2 screen;
void main() {
  vec2 px = vec2(gl_FragCoord.x, screen.y - gl_FragCoord.y) / ratio;
  float across = 1.0 - local.x * local.x;
  float along = smoothstep(0.0, 0.12, local.y) * pow(1.0 - local.y, 1.4);
  float a = across * along * presence * (1.0 - 0.65 * veil(px));
  color = vec4(tone * a, a * 0.12);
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

// The skyline is composed, not scattered: low and open in the middle where the lanes run,
// rising toward both sides, with one slender landmark off centre.
function compose(aspect) {
  const rnd = random(20);
  const between = (a, b) => a + (b - a) * rnd();
  const half = aspect / 2 + 0.06;
  const tall = Math.min(1, 0.55 + aspect * 0.35);
  const layers = [[], [], []];
  const beacons = [];
  const signs = [[], []];
  const sign = (near, x, y, hw, hh, hue, needs, parallax) => signs[near].push(x, y, hw, hh, hue, needs, parallax, signs[near].length * 0.37);
  const add = (layer, x, hw, base, top, lit, warmth, style) => layers[layer].push(x, hw, base, top, rnd() * 100, style, lit, warmth);

  for (let x = -half; x < half;) {
    const w = between(0.02, 0.06);
    const side = Math.min(Math.abs(x) / half, 1);
    const top = (between(0.08, 0.2) + 0.16 * rnd() * rnd() + side * 0.05) * tall;
    add(0, x + w / 2, w / 2, 0, top, between(0.14, 0.46), rnd(), Math.floor(rnd() * 4));
    if (rnd() < 0.3) add(0, x + w / 2, w * 0.3, top, top + between(0.01, 0.028), 0.2, rnd(), 0);
    x += w * between(0.72, 1.05);
  }

  for (let x = -half + 0.02; x < half;) {
    const side = Math.min(Math.abs(x) / half, 1);
    const w = between(0.045, 0.1);
    const top = (0.05 + 0.3 * side ** 1.6 + between(-0.025, 0.075)) * tall;
    const warmth = rnd() < 0.6 ? between(0.6, 0.95) : between(0.05, 0.4);
    const style = Math.floor(rnd() * 4);
    const lit = between(0.12, 0.42);
    add(1, x + w / 2, w / 2, 0, top, lit, warmth, style);
    if (rnd() < 0.45) {
      const up = top + between(0.02, 0.06);
      add(1, x + w / 2 + between(-0.12, 0.12) * w, w * between(0.24, 0.36), top, up, lit * 0.8, warmth, style);
      if (up > 0.24 && rnd() < 0.6) {
        add(1, x + w / 2, 0.0011, up, up + 0.04, 0, 0, 0);
        beacons.push(x + w / 2, up + 0.041, 0.0032, 0, 3, rnd(), 0.75, 0.55);
      }
    }
    x += w * between(1.05, 1.9);
  }

  // A few lit fins and rooflines on the mid towers, clear of the lanes. Some are always on;
  // the rest wake as the music does.
  const wide = Math.min(1, 0.5 + aspect * 0.35);
  const spots = [[-0.6, 0, 0.0], [0.62, 1, 0.04], [-0.34, 1, 0.5], [0.4, 0, 0.6], [-0.76, 2, 0.3], [0.78, 2, 0.7], [-0.47, 0, 0.8], [0.53, 1, 0.9]];
  spots.forEach(([at, hue, needs], i) => {
    // Hang each on whichever tower stands closest to its place.
    let best = 0;
    const list = layers[1];
    for (let k = 0; k < list.length; k += 8) {
      if (list[k + 2] === 0 && list[k + 1] > 0.015 && Math.abs(list[k] - at * half) < Math.abs(list[best] - at * half)) best = k;
    }
    const [x, hw, , top] = list.slice(best, best + 4);
    if (i % 3 === 0) sign(0, x + hw * 0.66, top * 0.6, 0.0032 * wide, top * 0.3, hue, needs, 0.52);
    else if (i % 3 === 1) sign(0, x, top - 0.008, hw * 0.82, 0.0032, hue, needs, 0.52);
    else sign(0, x - hw * 0.1, top * 0.55, hw * 0.62, 0.014 * wide, hue, needs, 0.52);
  });

  // The landmark, a third of the way in from the right.
  const lx = aspect * 0.215;
  const lh = 0.47 * tall;
  add(1, lx, 0.03, 0, lh * 0.72, 0.42, 0.18, 2);
  add(1, lx, 0.022, lh * 0.72, lh * 0.9, 0.36, 0.18, 2);
  add(1, lx, 0.012, lh * 0.9, lh, 0.7, 0.82, 1);
  add(1, lx, 0.0013, lh, lh + 0.075, 0, 0, 0);
  beacons.push(lx, lh + 0.077, 0.004, 0, 3, 0.2, 0.9, 0.55);

  // Near towers frame the picture and leave the middle clear.
  const near = [
    [-0.985, 0.085, 0.5], [-0.8, 0.062, 0.71], [-0.62, 0.05, 0.27],
    [0.66, 0.048, 0.22], [0.84, 0.072, 0.56], [1.03, 0.09, 0.92],
  ];
  for (const [at, hw, h] of near) {
    const x = at * aspect * 0.5;
    const width = hw * Math.min(1, 0.45 + aspect * 0.4);
    const top = h * tall;
    const warmth = rnd() < 0.55 ? between(0.65, 0.95) : between(0.1, 0.35);
    const style = [0, 3, 1][Math.floor(rnd() * 3)];
    add(2, x, width, 0, top, between(0.09, 0.2), warmth, style);
    add(2, x - width * 0.3, width * 0.45, top, top + between(0.015, 0.04), 0.06, warmth, style);
  }
  sign(1, -0.62 * aspect * 0.5 + 0.03 * wide, 0.15 * tall, 0.0035 * wide, 0.085 * tall, 1, 0.3, 1.15);
  sign(1, 0.66 * aspect * 0.5 - 0.028 * wide, 0.12 * tall, 0.0035 * wide, 0.07 * tall, 0, 0.5, 1.15);
  for (let x = -aspect / 2; x <= aspect / 2; x += 0.155) add(2, x + 0.04, 0.0008, 0, 0.044, 0, 0, 0);

  return { layers: layers.map((l) => new Float32Array(l)), beacons, signs: signs.map((l) => new Float32Array(l)) };
}

function lights(aspect, beacons, count) {
  const rnd = random(77);
  const list = [...beacons];
  const span = aspect + 0.3;
  // Two carriageways. Cars travel in loose platoons, not evenly spaced.
  for (let i = 0; i < count; i += 1) {
    const home = i % 2 === 0;
    const lead = Math.floor(rnd() * 7) / 7;
    const x = ((lead + rnd() * 0.09 + (home ? 0 : 0.07)) % 1 - 0.5) * span;
    const y = (home ? 0.0075 : 0.022) + (rnd() - 0.5) * 0.004;
    const r = 0.0045 + 0.0062 * rnd() * rnd() + (home ? 0.0014 : 0);
    const speed = (home ? 0.042 : -0.031) * (0.9 + 0.2 * rnd());
    list.push(x, y, r, speed, home ? 0 : 1, rnd(), (home ? 0.62 : 0.72) * (0.45 + 0.9 * rnd()), 0.65);
  }
  // Street lamps, evenly set, and a few big soft ones close to the lens at the edges.
  for (let x = -aspect / 2; x <= aspect / 2; x += 0.155) {
    list.push(x + 0.04, 0.047, 0.0052, 0, 2, rnd(), 0.95, 1.15);
  }
  return new Float32Array(list);
}

// Lamps close to the lens: big, soft, and in front of everything.
function close(aspect) {
  const list = [];
  // A tall screen has room for two, well apart; a wide one for a few on each side.
  const set = aspect < 0.8
    ? [[-0.82, 0.022, 0.021, 0.26, 2], [0.7, 0.012, 0.012, 0.36, 1]]
    : [[-0.93, 0.02, 0.03, 0.26, 2], [-0.73, 0.012, 0.014, 0.38, 2], [-0.985, 0.085, 0.017, 0.2, 0], [0.91, 0.03, 0.025, 0.3, 2], [0.73, 0.01, 0.013, 0.36, 1]];
  for (const [at, y, r, power, type] of set) {
    list.push(at * aspect / 2, y, r, 0, type, at * 3.7, power * 1.15, 1.5);
  }
  return new Float32Array(list);
}

export default {
  id: 'afterhours',
  scale: [0.6, 0.75, 1],
  bloom: 0.62,
  create(kit) {
    const { gl } = kit;
    const detail = kit.detail;
    const sky = kit.pass(SKY);
    const haze = kit.pass(HAZE);
    const glass = kit.pass(GLASS, { TAPS: [5, 8, 12][detail], DROPS: [3, 5, 8][detail] });
    const tower = kit.program(TOWER_VERT, TOWER_FRAG);
    const disc = kit.program(DISC_VERT, DISC_FRAG);
    const rain = kit.program(RAIN_VERT, RAIN_FRAG);
    const sign = kit.program(SIGN_VERT, SIGN_FRAG);
    const city = kit.target(2, 2, { mips: true });

    const drops = [[120, 26], [300, 55], [520, 90]][detail];
    const streaks = (count, seed) => {
      const rnd = random(seed);
      const data = new Float32Array(count * 4);
      for (let i = 0; i < data.length; i += 1) data[i] = rnd();
      return kit.mesh(data, 4, [[0, 4, 0]], { instanced: true });
    };
    const farRain = streaks(drops[0], 5);
    const nearRain = streaks(drops[1], 6);

    let towers = null;
    let discs = null;
    let lens = null;
    let boards = null;
    let shape = 0;
    let span = 1;
    const smoothed = { drop: 0, build: 0, swell: 0, lift: 0, energy: 0.3, stage: null };
    const sent = { horizon: HORIZON, energy: 0, stage: 0, px: 0, lift: 0, wave: 0, swell: 0, shift: 0, depth: 0, pane: [0, 0], thick: 0, reach: 0, seed: 0, span: 1, gust: 0, slant: 0, near: 0, screen: [1, 1], city };
    const PANES = [[0.0054, 0.0068], [0.0096, 0.0122], [0.019, 0.025]];

    function rebuild(aspect) {
      const made = compose(aspect);
      const traffic = lights(aspect, made.beacons, Math.round(Math.min(aspect, 2) * [18, 26, 34][detail]));
      span = aspect + 0.3;
      if (!towers) {
        // Room for the widest window, so a resize only rewrites the buffers.
        const room = compose(3.2);
        const most = lights(3.2, room.beacons, 80).length;
        towers = room.layers.map((l) => kit.mesh(new Float32Array(Math.ceil(l.length * 1.3)), 8, [[0, 4, 0], [1, 4, 4]], { instanced: true, dynamic: true }));
        discs = kit.mesh(new Float32Array(most + 256), 8, [[0, 4, 0], [1, 4, 4]], { instanced: true, dynamic: true });
        lens = kit.mesh(close(1.6), 8, [[0, 4, 0], [1, 4, 4]], { instanced: true, dynamic: true });
      }
      const nearest = close(aspect);
      lens.used = nearest.length / 8;
      lens.update(nearest);
      boards ??= made.signs.map((data) => kit.mesh(data, 8, [[0, 4, 0], [1, 4, 4]], { instanced: true, dynamic: true }));
      boards.forEach((mesh, i) => mesh.update(made.signs[i]));
      towers.forEach((mesh, i) => {
        const data = made.layers[i];
        mesh.used = Math.min(data.length / 8, mesh.count);
        mesh.update(data, mesh.used * 8);
      });
      discs.used = Math.min(traffic.length / 8, discs.count);
      discs.update(traffic, discs.used * 8);
    }

    function instances(mesh, count) {
      gl.bindVertexArray(mesh.vao);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
    }

    return {
      resize(w, h) {
        city.resize(w, h);
        const aspect = w / h;
        if (Math.abs(aspect - shape) > 0.005) {
          shape = aspect;
          rebuild(aspect);
        }
      },

      draw(scene) {
        const out = gl.getParameter(gl.FRAMEBUFFER_BINDING);
        const ease = 1 - Math.exp(-(scene.dt || 0) * 5);
        // Whole-picture changes take about a second, so nothing ever flashes.
        const slow = 1 - Math.exp(-(scene.dt || 0) * 1.6);
        smoothed.drop += (scene.drop - smoothed.drop) * slow;
        const goal = scene.intensity * 0.66 + scene.level * 0.2 + scene.combo * 0.18 + scene.drop * 0.35 - scene.build * 0.12;
        smoothed.energy += (Math.min(Math.max(goal, 0), 1.15) - smoothed.energy) * slow;
        sent.energy = smoothed.energy;
        const playing = scene.field.w > 0 ? 1 : 0;
        smoothed.stage = smoothed.stage === null ? playing : smoothed.stage + (playing - smoothed.stage) * slow;
        sent.stage = smoothed.stage;
        smoothed.build += (scene.build - smoothed.build) * ease;
        smoothed.swell += ((scene.calm ? 0 : scene.bass) - smoothed.swell) * ease;
        const hush = 1 - Math.min(Math.max(scene.act, 0), 1);
        const dawn = Math.max(scene.act - 2.2, 0);
        smoothed.lift += ((smoothed.energy - 0.38) * 0.32 + 0.095 - smoothed.build * 0.06 - hush * 0.04 - dawn * 0.14 - smoothed.lift) * ease;
        sent.lift = smoothed.lift;
        sent.wave = scene.calm ? 0 : smoothed.drop;
        sent.swell = smoothed.swell;
        sent.px = 1 / city.height;
        sent.span = span;

        city.bind();
        gl.disable(gl.BLEND);
        sky.draw(scene, sent);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        for (let layer = 0; layer < 3; layer += 1) {
          sent.depth = [0.94, 0.3, 0][layer];
          sent.shift = [0.22, 0.52, 1.15][layer];
          sent.pane[0] = PANES[layer][0];
          sent.pane[1] = PANES[layer][1];
          tower.use(scene, sent);
          instances(towers[layer], towers[layer].used);
          if (layer < 2) {
            sent.thick = layer ? 0.34 : 0.56;
            sent.reach = layer ? 0.05 : 0.11;
            sent.seed = layer;
            haze.draw(scene, sent);
          }
          if (layer > 0) {
            gl.blendFunc(gl.ONE, gl.ONE);
            sign.use(scene, sent);
            instances(boards[layer - 1], boards[layer - 1].count);
            if (layer === 1) {
              disc.use(scene, sent);
              instances(discs, discs.used);
            }
            gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
          }
        }
        gl.blendFunc(gl.ONE, gl.ONE);
        disc.use(scene, sent);
        instances(lens, lens.used);
        gl.disable(gl.BLEND);
        gl.bindTexture(gl.TEXTURE_2D, city.texture);
        gl.generateMipmap(gl.TEXTURE_2D);

        gl.bindFramebuffer(gl.FRAMEBUFFER, out);
        gl.viewport(0, 0, city.width, city.height);
        glass.draw(scene, sent);
      },

      sharp(scene) {
        sent.screen[0] = gl.drawingBufferWidth;
        sent.screen[1] = gl.drawingBufferHeight;
        // Rain thickens as a build winds up and in the busiest passages.
        sent.gust = 0.48 + 0.55 * smoothed.build + 0.3 * smoothed.energy + 0.1 * scene.treble;
        sent.slant = 0.13 + 0.03 * Math.sin(scene.flow * 0.11);
        sent.near = 0;
        rain.use(scene, sent);
        instances(farRain, farRain.count);
        sent.near = 1;
        rain.use(scene, sent);
        instances(nearRain, nearRain.count);
      },
    };
  },
};
