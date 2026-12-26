// Above the clouds in the last warm hour. The cumulus is sculpted once, when the scene arrives:
// each bank is a relief of nested billows, lit from a low sun with its own cast shadows, and kept
// as light and shape rather than colour. Every frame then only tints, drifts and stirs it, so the
// song can recolour the whole sky and the clouds still move.

// Banks from far to near, packed one above another in one sheet: red sun, green coverage,
// blue the silver edge, alpha unused. Each repeats across its width.
const BAKE = `
// Noise that repeats after 'turn' cells across.
float wrapped(vec2 p, float turn) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = mod(i.x, turn), b = mod(i.x + 1.0, turn);
  return mix(mix(hash(vec2(a, i.y)), hash(vec2(b, i.y)), u.x), mix(hash(vec2(a, i.y + 1.0)), hash(vec2(b, i.y + 1.0)), u.x), u.y);
}

// Round heads, one to a cell: the height of the tallest dome over p, in cells.
float domes(vec2 p, float turn, float seed) {
  vec2 i = floor(p), f = fract(p);
  float best = 0.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 at = vec2(float(x), float(y));
      vec2 cell = i + at;
      vec2 id = vec2(mod(cell.x, turn), cell.y) + seed;
      vec2 r = hash2(id);
      vec2 d = at + r * 0.8 + 0.1 - f;
      float radius = 0.55 + 0.45 * hash(id + 5.1);
      // Rounded on top and shallow at the foot, so heads meet without a crease.
      float t = max(1.0 - dot(d, d) / (radius * radius), 0.0);
      float h = radius * t * (1.5 - 0.5 * t);
      float k = max(0.34 - abs(best - h), 0.0) / 0.34;
      best = max(best, h) + k * k * 0.085;
    }
  }
  return best;
}

// Everything here is in strip heights; a strip is four of them wide and repeats.
struct Bank { float base, rise, radius, count, seed, grain, tower; };
Bank bank(int i) {
  if (i == 0) return Bank(0.36, 0.06, 0.070, 58.0, 3.0, 19.0, 0.0);
  if (i == 1) return Bank(0.30, 0.16, 0.140, 25.0, 41.0, 12.0, 0.0);
  if (i == 2) return Bank(0.20, 0.10, 0.130, 25.0, 87.0, 10.0, 1.0);
  return Bank(0.22, 0.14, 0.170, 17.0, 133.0, 7.0, 0.0);
}

float join_(float a, float b, float k) {
  float h = max(k - abs(a - b), 0.0) / k;
  return max(a, b) + h * h * k * 0.25;
}

// The broad masses: how far inside the nearest great billow a point lies, and how far that
// billow stands out toward the watcher there.
vec2 masses(Bank b, vec2 p) {
  float in_ = b.base - p.y;
  float bulge = 0.04;
  float span = 4.0 / b.count;
  float at = floor(p.x / span);
  for (int k = -2; k <= 2; k++) {
    float cell = at + float(k);
    float id = mod(cell, b.count) + b.seed;
    vec2 r = hash2(vec2(id, b.seed));
    float swell = hash(vec2(floor(mod(cell, b.count) / 3.0), b.seed + 2.0));
    vec2 c = vec2((cell + r.x) * span, b.base - 0.04 + b.rise * (r.y * 0.6 + swell * swell * 1.7 - 0.45));
    float radius = b.radius * (0.30 + 1.0 * hash(vec2(id, 7.0))) * (0.75 + 0.5 * swell);
    vec2 d = p - c;
    in_ = join_(in_, radius - length(d), 0.035);
    // Each great billow sits a little nearer or farther than its neighbours.
    bulge = join_(bulge, sqrt(max(radius * radius - dot(d, d), 0.0)) * (0.55 + 0.6 * r.y), 0.045);
  }
  if (b.tower > 0.5) {
    // Two cumulus towers, heaped up billow by billow.
    vec3 heap[12] = vec3[12](
      vec3(0.28, 0.29, 0.24), vec3(0.53, 0.36, 0.20), vec3(0.32, 0.54, 0.18), vec3(0.50, 0.65, 0.14),
      vec3(0.36, 0.76, 0.13), vec3(0.08, 0.35, 0.16), vec3(0.74, 0.26, 0.17), vec3(0.45, 0.85, 0.08),
      vec3(2.20, 0.24, 0.15), vec3(2.35, 0.34, 0.11), vec3(2.27, 0.43, 0.07), vec3(2.03, 0.22, 0.10));
    for (int k = 0; k < 12; k++) {
      vec2 d = p - heap[k].xy;
      d.x -= 4.0 * floor(d.x / 4.0 + 0.5);
      in_ = join_(in_, heap[k].z - length(d), 0.04);
      bulge = join_(bulge, sqrt(max(heap[k].z * heap[k].z - dot(d, d), 0.0)) * (0.7 + 0.5 * fract(float(k) * 0.618)), 0.035);
    }
  }
  return vec2(in_, bulge);
}

// Height of the cloud out of the picture, and how far inside its broken edge we are.
vec2 relief(Bank b, vec2 p, int octaves) {
  vec2 great = masses(b, p);
  float inside = great.x;
  if (inside < -0.09) return vec2(0.0, inside);
  float freq = b.grain;
  float billow = 0.0, edge = inside;
  vec2 q = p;
  for (int o = 0; o < 4; o++) {
    if (o >= octaves) break;
    float turn = 4.0 * freq;
    vec2 w = vec2(wrapped(q * freq * 1.3 + b.seed, turn * 1.3 > 1.0 ? floor(turn * 1.3 + 0.5) : 1.0), wrapped(q * freq * 1.3 + b.seed + 19.0, floor(turn * 1.3 + 0.5))) - 0.5;
    float head = domes(q * freq + w * 0.8, turn, b.seed + float(o) * 17.0);
    float cell = 1.0 / freq;
    edge += (head - 0.62) * cell * (o == 0 ? 0.56 : 0.44);
    billow += head * cell * (o == 0 ? 0.36 : o == 1 ? 0.22 : 0.13);
    freq *= 2.0;
  }
  float round_ = sqrt(clamp(edge, 0.0, 0.06) * 0.12);
  return vec2(great.y * 0.85 + round_ * 0.5 + billow * smoothstep(-0.01, 0.05, edge), edge);
}

void main() {
  float slot = floor(uv.y * 4.0);
  vec2 q = vec2(uv.x, fract(uv.y * 4.0));
  vec2 p = q * vec2(4.0, 1.0);
  Bank b = bank(int(slot));
  vec2 here = relief(b, p, OCT);
  // Edges are ragged and thin, as vapour is.
  float fray = (wrapped(p * 64.0, 256.0) - 0.5) * 0.020 + (wrapped(p * 150.0, 600.0) - 0.5) * 0.009;
  float cover = smoothstep(-0.008, 0.022, here.y + fray);
  if (cover <= 0.0) {
    color = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }
  float e = 0.0065;
  float zx = relief(b, p + vec2(e, 0.0), OCT).x;
  float zy = relief(b, p + vec2(0.0, e), OCT).x;
  vec3 n = normalize(vec3((here.x - zx) * 0.8, (here.x - zy) * 0.8, e));
  // The sun stands low to the right, a little toward the watcher.
  vec3 sun = normalize(vec3(0.76, 0.50, 0.42));
  float facing = dot(n, sun);
  // Walk toward the sun to find what shades this point.
  vec2 way = normalize(sun.xy);
  float climb = sun.z / length(sun.xy);
  float shade = 0.0;
  for (int k = 1; k <= 8; k++) {
    float far = 0.009 * float(k) + 0.0022 * float(k * k);
    float there = relief(b, p + way * far, OCT - 2).x;
    float over = there - (here.x + far * climb * 0.55);
    shade += clamp(over / (0.02 + far * 0.5), 0.0, 1.0) * 0.30;
  }
  shade = clamp(shade, 0.0, 1.0);
  // Light wraps softly round the billows, as it does in something that is mostly air.
  float lit = clamp(facing * 0.52 + 0.48, 0.0, 1.0);
  lit = pow(lit, 1.9) * 1.12;
  lit *= 1.0 - shade * 0.60;
  // Deep in the bank, under the crest, the light gives out.
  float deep = clamp((b.base + 0.02 - p.y) * 3.0, 0.0, 1.0);
  lit *= 1.0 - deep * 0.38;
  // Thin vapour on the sunward side lets the light through.
  float edge = (1.0 - smoothstep(0.0, 0.050, here.y)) * clamp(n.y * 0.7 + n.x * 0.9 + 0.5, 0.0, 1.0);
  color = vec4(clamp(lit, 0.0, 1.0), cover, edge, 1.0);
}`;

const SKY = `
uniform sampler2D banks;
uniform float glow, playing;
uniform vec4 lanes;

// Where the sun sits, in view space.
vec2 sunAt() {
  float aspect = size.x / size.y;
  return vec2(aspect * (aspect < 1.0 ? 0.30 : 0.27), -0.055);
}

vec3 air(vec2 p, vec2 sun, vec3 warm, vec3 cool) {
  float up = p.y + 0.17;
  vec3 zenith = cool * cool * vec3(0.085, 0.11, 0.21) + vec3(0.012, 0.020, 0.052);
  vec3 middle = cool * vec3(0.20, 0.23, 0.36);
  vec3 low = mix(warm, cool, 0.25) * vec3(0.50, 0.43, 0.42);
  vec3 c = mix(low, middle, smoothstep(-0.02, 0.27, up));
  c = mix(c, zenith, smoothstep(0.17, 0.66, up));
  vec2 d = p - sun;
  float r = length(d * vec2(0.82, 1.25));
  c += warm * exp(-r * 3.4) * 0.20 * glow;
  c += warm * exp(-abs(up - 0.03) * 13.0) * exp(-abs(d.x) * 1.4) * 0.15;
  return c;
}

void main() {
  vec2 p = view(uv);
  float aspect = size.x / size.y;
  vec2 sun = sunAt();
  vec3 warm = mix(saturation(tintB, 1.25), vec3(1.0, 0.70, 0.50), 0.60);
  vec3 cool = saturation(mix(tintA, tintB, 0.2), 1.3);
  vec3 c = air(p, sun, warm, cool);

  // High cirrus, combed out by the wind.
  vec2 h = vec2(p.x * 1.1 + flow * 0.0035, (p.y + p.x * 0.10) * 7.5);
  float comb = noise(h + vec2(noise(h * 2.3) * 1.6, noise(h * 1.1 + 4.0))) * 0.6 + noise(h * vec2(2.2, 3.1) + 11.0) * 0.4;
  float cirrus = smoothstep(0.52, 0.90, comb) * smoothstep(0.08, 0.24, p.y) * smoothstep(0.52, 0.30, p.y);
  c += mix(warm, cool, smoothstep(0.1, 0.4, p.y)) * cirrus * 0.11 * (1.0 + 0.3 * treble);

  vec2 d = p - sun;
  float r = length(d);
  float disc = smoothstep(0.036, 0.018, r);
  c = mix(c, warm * 0.55 + 0.42, disc);
  // Scattering: a tight halo, a wide one, and faint spokes of light and shadow.
  float a = atan(d.y, d.x);
  float spokes = noise(vec2(a * 7.0 + flow * 0.012, 1.0)) * noise(vec2(a * 17.0 - flow * 0.019, 5.0));
  c += (warm * 0.7 + 0.2) * (exp(-r * 17.0) * 0.36 + exp(-r * 6.0) * 0.11) * glow;
  c += warm * spokes * exp(-r * 2.6) * smoothstep(0.03, 0.25, r) * 0.085 * glow;

  {
    // Foot and height of each bank on screen, and how fast it passes.
    vec4 place[4] = vec4[4](
      vec4(-0.270, 0.24, 0.0016, 0.13),
      vec4(-0.370, 0.34, 0.0030, 0.61),
      vec4(-0.500, 0.68, 0.0017, 0.284),
      vec4(-0.640, 0.52, 0.0082, 0.37));
    for (int i = 0; i < 4; i++) {
      vec4 at = place[i];
      float tall = at.y * (aspect < 1.0 ? 0.82 : 1.0);
      float y = (p.y - at.x + 0.012 * drop * float(i) * 0.3 - 0.006 * bass * float(i) * 0.3) / tall;
      if (y >= 0.999) continue;
      float x = p.x / (tall * 4.0) + at.w + flow * at.z / 2.4;
      // Phones see a narrower slice, so bring the tower into it.
      if (i == 2 && aspect < 1.0) x -= 0.125;
      // Gentle stirring inside the cloud.
      vec2 stir = vec2(noise(vec2(x * 30.0, y * 7.0) + flow * 0.045), noise(vec2(x * 30.0 + 9.0, y * 7.0) - flow * 0.04)) - 0.5;
      vec2 st = vec2(x, y) + stir * vec2(0.0024, 0.010);
      // Keep clear of the strips packed above and below this one.
      st.y = clamp(st.y, 0.006, 0.992);
      float mirrorless = st.y * 0.25 + float(i) * 0.25;
      vec4 s = textureGrad(banks, vec2(st.x, mirrorless), dFdx(vec2(p.x / (tall * 4.0), 0.0)), dFdy(vec2(0.0, p.y / tall * 0.25)));
      if (s.g <= 0.001) continue;
      float depth = float(i) / 3.0;
      vec2 toSun = sun - p;
      float nearSun = exp(-dot(toSun, toSun) * 3.0);
      vec3 shadow = mix(cool * vec3(0.25, 0.28, 0.46), cool * cool * vec3(0.080, 0.094, 0.190), depth);
      vec3 flank = mix(cool * vec3(0.44, 0.40, 0.56), warm * vec3(0.55, 0.40, 0.45), 0.45);
      vec3 crest = warm * vec3(0.92, 0.78, 0.68) + 0.045;
      vec3 body = mix(shadow, flank, smoothstep(0.02, 0.40, s.r));
      body = mix(body, crest, smoothstep(0.34, 0.96, s.r));
      body *= mix(0.92, 1.0, depth) * (1.0 - 0.20 * smoothstep(0.8, 1.0, depth));
      body += (warm * 0.85 + 0.15) * s.b * (0.20 + 0.60 * nearSun) * (0.7 + 0.3 * glow);
      // Far banks fade into the light of the horizon.
      vec3 haze = air(vec2(p.x, -0.15), sun, warm, cool);
      body = mix(body, haze, (1.0 - depth) * 0.52);
      // Mist lies in the troughs between one bank and the next.
      body = mix(body, haze * 0.62, (1.0 - smoothstep(0.02, 0.36, y)) * (1.0 - depth) * 0.6);
      c = mix(c, body, s.g);
    }
  }

  // Where notes are played the air warms for a moment.
  for (int i = 0; i < 8; i++) {
    vec4 n = hits[i];
    if (n.z > 2.0) continue;
    vec2 q = p - seen(n.xy);
    c += warm * n.w * exp(-dot(q, q) * 60.0 / (0.3 + n.z)) * 0.05 * exp(-n.z * 1.8) * smoothstep(0.0, 0.12, n.z);
  }
  c *= 0.96 + 0.06 * intensity + 0.04 * level;
  // A soft shoulder holds the brightest crests below the notes.
  c = c / (1.0 + max(c - 0.45, 0.0) * 0.9);
  // This is a bright sky, so in play it steps back by itself, over a margin much wider than the
  // lanes. Left to the engine's shade alone, the crests would show where it starts.
  if (playing > 0.001) {
    float phone = smoothstep(0.6, 0.95, lanes.z / size.x);
    float off = abs(uv.x * size.x - lanes.x - lanes.z * 0.5) / max(lanes.z, 1.0);
    float column = 1.0 - smoothstep(0.20, 1.45, off);
    // A phone is all lanes and the engine shades it evenly, so it needs little help here.
    float held_ = playing * mix(column, 0.18, phone);
    c *= 1.0 - held_ * 0.38;
    float l = luma(c), knee = 0.13, over = max(l - knee, 0.0);
    float held = min(l, knee) + over / (1.0 + over * 5.0);
    c *= mix(1.0, held / max(l, 1e-4), held_);
    c = max(saturation(c, 1.0 + 0.35 * held_ + 0.4 * playing * phone), 0.0);
  }
  color = vec4(c, 1);
}`;

const TILES = 24;

export default {
  id: 'euphoria',
  scale: [0.5, 0.7, 0.9],
  bloom: 0.26,
  create(kit) {
    const { gl } = kit;
    const bake = kit.pass(BAKE, { OCT: [3, 4, 5][kit.detail] });
    const sky = kit.pass(SKY);
    // A small sculpt first, whole, so that there are clouds from the very first frame (a still
    // picture only gets one); then the fine one, a slice at a time, takes its place.
    const rough = kit.target(2, 2, { float: false, wrap: true });
    const fine = kit.target(2, 2, { float: false, wrap: true });
    const width = [1024, 2048, 2048][kit.detail];
    const height = [1024, 1536, 2048][kit.detail];
    let done = -1;
    let glow = 1;
    let lost = false;
    let playing = -1;
    const more = { banks: rough, glow: 1, playing: 0, lanes: new Float32Array(4) };

    const sculpt = (scene) => {
      const out = gl.getParameter(gl.FRAMEBUFFER_BINDING);
      const view = gl.getParameter(gl.VIEWPORT);
      if (done < 0) {
        rough.resize(width / 4, height / 4);
        rough.bind();
        bake.draw(scene);
      } else {
        fine.resize(width, height);
        fine.bind();
        gl.enable(gl.SCISSOR_TEST);
        const slice = Math.ceil(height / TILES);
        gl.scissor(0, done * slice, width, slice);
        bake.draw(scene);
        gl.disable(gl.SCISSOR_TEST);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, out);
      gl.viewport(view[0], view[1], view[2], view[3]);
      done += 1;
    };

    return {
      draw(scene) {
        if (lost) return;
        if (done < TILES) sculpt(scene);
        if (done >= TILES) more.banks = fine;
        const swell = 1 + 0.35 * scene.drop * (scene.calm ? 0.2 : 1) + 0.2 * scene.build + 0.12 * scene.combo;
        glow += (swell - glow) * (1 - Math.exp(-scene.dt * 1.6));
        more.glow = glow;
        const { field } = scene;
        const at = field.w > 0 ? 1 : 0;
        // Where the lanes last were, while the sky comes forward again after them.
        if (at) more.lanes.set([field.x, field.y, field.w, field.h]);
        playing = playing < 0 ? at : playing + (at - playing) * (1 - Math.exp(-scene.dt * 3));
        more.playing = playing;
        sky.draw(scene, more);
      },
      dispose() {
        lost = true;
      },
    };
  },
};
