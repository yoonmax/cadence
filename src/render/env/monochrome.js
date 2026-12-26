// A printed sheet that keeps drawing itself. One globe of great circles, a terrain of contour lines
// that rings the globe and loosens into landscape further off, and one ruled block where two sets of
// circles beat against each other. Every line is drawn at screen resolution with a fixed width.
const CIRCLES = 7;

const PAPER = `
void main() {
  vec2 p = view(uv);
  float slant = sat(0.55 + p.y * 0.55 - p.x * 0.16);
  vec3 sheet = mix(vec3(0.05, 0.052, 0.057), vec3(0.096, 0.097, 0.101), slant);
  color = vec4(sheet * (1.0 + 0.04 * level + 0.08 * drop), 1);
}`;

const INK = `
uniform vec3 globe;               // centre x, y, radius
uniform vec4 block;               // left, bottom, right, top
uniform vec4 rings[${CIRCLES}];   // unit normal of each great circle, and how much it shows
uniform float margin;
uniform vec3 pole;                // axis of the engraved parallels

const vec3 CHALK = vec3(0.86, 0.855, 0.835);
float px;                          // one device pixel in view units

float stroke(float d, float w) {
  return 1.0 - smoothstep(w * 0.5 - 0.5, w * 0.5 + 0.5, d / px);
}

float inside(vec2 p, vec4 r) {
  vec2 d = max(r.xy - p, p - r.zw);
  return max(d.x, d.y);            // negative inside
}

// Distance to an ellipse with half-axes ab, by walking the closest point round its evolute.
float ellipse(vec2 p, vec2 ab) {
  p = abs(p);
  vec2 t = vec2(0.7071);
  for (int i = 0; i < TURNS; i++) {
    vec2 at = ab * t;
    vec2 e = vec2((ab.x * ab.x - ab.y * ab.y) * t.x * t.x * t.x / ab.x, (ab.y * ab.y - ab.x * ab.x) * t.y * t.y * t.y / ab.y);
    vec2 r = at - e, q = p - e;
    t = clamp((q * length(r) / max(length(q), 1e-6) + e) / ab, 0.0, 1.0);
    t /= max(length(t), 1e-6);
  }
  return length(p - ab * t);
}

float terrain(vec2 p) {
  float drift = flow * 0.011;
  vec2 warp = vec2(noise(p * 1.7 + vec2(drift, 4.2)), noise(p * 1.7 + vec2(8.3, -drift)));
  float h = noise(p * 2.0 + warp * 1.4 + vec2(-drift * 0.7, drift));
#if DETAIL > 0
  h += 0.34 * noise(p * 4.1 + warp * 1.1 + drift);
#else
  h += 0.17;
#endif
  return h;
}

void main() {
  px = 1.0 / (size.y * ratio);
  vec2 p = view(uv);
  float aspect = size.x / size.y;
  vec2 rel = p - globe.xy;
  float R = globe.z;
  float r = length(rel);
  vec2 half_ = vec2(aspect * 0.5, 0.5) - margin;

  float ink = 0.0;                 // chalk laid on the sheet
  float under = 0.0;               // darkening of the sheet
  float lift = 0.0;                // paler stock

  // Where each part of the composition is allowed to be.
  float framed = inside(p, vec4(-half_, half_));
  float blockD = inside(p, block);
  float outer = R * 1.115;

  // Contours. Near the globe they are its echoes; further out they follow their own ground.
  // Worked out for every pixel so the screen derivative stays valid right up to each mask edge.
  float away = max(r - outer, 0.0);
  float near = exp(-away * away * 26.0);
  float h = mix(terrain(p) * 0.78, away * 1.55, near);
  for (int i = 0; i < 8; i++) {
    vec4 hit = hits[i];
    if (hit.z > 2.0) continue;
    float front = length(p - seen(hit.xy)) - 0.03 - hit.z * 0.22;
    // One broad swell, so the lines bow as it passes and never crinkle.
    h += 0.026 * hit.w * exp(-front * front * 260.0) * exp(-hit.z * 1.8) * smoothstep(0.0, 0.12, hit.z);
  }
  float levels = 17.0 + 3.0 * build;
  float f = h * levels - flow * 0.09;
  float grade = max(fwidth(f), 1e-5);
  float line = abs(fract(f - 0.5) - 0.5) / grade;
  // Every fifth line is heavier, as on a survey sheet. Masked by multiplying, not branching.
  float keep = step(framed, 0.0) * step(outer, r) * step(0.014, blockD);
  float index = step(abs(mod(floor(f + 0.5), 5.0)), 0.5);
  float width = mix(1.1, 2.3 + 0.7 * bass, index) * ratio * 0.62;
  float draw = (1.0 - smoothstep(width * 0.5 - 0.5, width * 0.5 + 0.5, line)) * (1.0 - smoothstep(0.16, 0.36, grade));
  ink = keep * draw * mix(0.26, 0.6 + 0.16 * combo, index) * (0.86 + 0.2 * level + 0.2 * drop);

  // The ruled block: two families of circles, their centres slowly walking, so fringes sweep across.
  if (blockD < 0.0) {
    lift = 0.5;
    vec2 mid = (block.xy + block.zw) * 0.5;
    float walk = 0.035 + 0.022 * sin(flow * 0.071) + 0.02 * drop;
    vec2 a = mid + vec2(-walk, (block.w - block.y) * 0.1 * sin(flow * 0.053));
    vec2 b = mid + vec2(walk, -(block.w - block.y) * 0.1 * sin(flow * 0.053));
    float pitch = max(0.0085, px * ratio * 4.5);
    float fa = abs(fract(length(p - a) / pitch - flow * 0.11) - 0.5) * pitch;
    float fb = abs(fract(length(p - b) / pitch + flow * 0.07) - 0.5) * pitch;
    float w = 1.15 * ratio * 0.62;
    float two = max(stroke(fa, w), stroke(fb, w));
    ink = two * (0.34 + 0.1 * intensity);
  }
  // Its rules.
  if (framed < 0.0) ink = max(ink, stroke(abs(blockD), 1.1 * ratio * 0.62) * 0.55);

  // The globe, engraved: parallels whose weight follows the light, so it stands off the sheet.
  vec3 n = vec3(rel / R, sqrt(max(1.0 - r * r / (R * R), 0.0)));
  float lat = asin(clamp(dot(n, pole), -0.999, 0.999)) * RULES / 3.14159265;
  float fine = max(fwidth(lat), 1e-5);
  float lit = smoothstep(-0.15, 1.05, dot(n, vec3(-0.6, 0.56, 0.57)));
  float weight = 0.04 + lit * lit * (0.5 + 0.1 * level + 0.16 * drop);
  float cut = 1.0 - smoothstep(weight * 0.5 - fine * 0.5, weight * 0.5 + fine * 0.5, abs(fract(lat) - 0.5));
  // Where the parallels crowd at the limb they merge into an even tone instead of beating.
  cut = mix(cut, weight, smoothstep(0.22, 0.45, fine));
  if (r < R + px * 4.0) {
    under = stroke(r - R, 0.0) + step(r, R);
    under = min(under, 1.0);
    ink *= 1.0 - under;
    lift *= 1.0 - under;
    ink = cut * 0.36 * (1.0 - smoothstep(R - px * 3.0, R, r));
    for (int i = 0; i < ${CIRCLES}; i++) {
      vec4 c = rings[i];
      // Lying almost flat to the sheet, a circle would only double the outline.
      c.w *= 1.0 - smoothstep(0.9, 0.975, abs(c.z));
      if (c.w < 0.004) continue;
      float tiltLen = max(length(c.xy), 1e-5);
      vec2 axis = c.xy / tiltLen;
      vec2 local = vec2(dot(rel, vec2(-axis.y, axis.x)), dot(rel, axis));
      vec2 ab = vec2(R, max(R * abs(c.z), px * 0.6));
      float d = ellipse(local, ab);
      if (d > px * 9.0 * ratio) continue;
      // Which half of the circle this is: the near one is drawn firmly, the far one faintly.
      float front = smoothstep(-0.02, 0.02, -dot(c.xy, rel) * sign(c.z + 1e-6) / R);
      // Seen edge on, the two halves would print as a doubled line, so the far one drops away.
      float open_ = smoothstep(0.03, 0.22, abs(c.z));
      float w = (i == 0 ? 2.0 : 1.3) * ratio * 0.62 * mix(0.75, 1.0, front);
      // Each near arc is knocked out of the engraving beneath it, as a printer would trap it.
      ink *= 1.0 - (1.0 - smoothstep(w * 0.5 + 2.0 * ratio, w * 0.5 + 4.0 * ratio, d / px)) * front * c.w * 0.92;
      ink = max(ink, stroke(d, w) * mix(0.2 * open_, 0.92, front) * c.w);
    }
  }
  // The limb, a second line while notes are held, and a graduated ring that fills as the piece goes.
  ink = max(ink, stroke(abs(r - R), 1.7 * ratio * 0.62) * 0.9);
  ink = max(ink, stroke(abs(r - R * 1.022), 1.0 * ratio * 0.62) * hold * 0.6);
  if (r > R * 1.035 && r < R * 1.1) {
    float turn = fract(atan(rel.x, rel.y) / TAU);
    float ticks = 120.0;
    float t = turn * ticks + 0.5;
    float along = abs(fract(t) - 0.5) / ticks * TAU * r;
    float major = step(mod(floor(t), 10.0), 0.5);
    float reach = R * (major > 0.5 ? 1.085 : 1.064);
    float tick = stroke(along, (1.0 + 0.5 * major) * ratio * 0.62) * (1.0 - smoothstep(reach - px, reach + px, r)) * smoothstep(R * 1.04 - px, R * 1.04 + px, r);
    float done = smoothstep(-0.004, 0.004, progress - turn);
    ink = max(ink, tick * (0.28 + 0.55 * done + 0.12 * treble));
  }

  // The sheet's own rule.
  ink = max(ink, stroke(abs(framed), 1.1 * ratio * 0.62) * 0.42);

  float hide = 1.0 - 0.7 * veil(vec2(uv.x, 1.0 - uv.y) * size);
  ink *= hide;
  // Composite stock, then chalk, as premultiplied layers.
  vec4 stock = vec4(vec3(0.028, 0.029, 0.033) * under, under * 0.94);
  float pale = lift * 0.11 * hide;
  stock = stock * (1.0 - pale) + vec4(CHALK * pale, pale);
  vec4 top = vec4(CHALK * ink, ink);
  color = (top + stock * (1.0 - ink)) * presence;
}`;

// Each circle: tilt away from facing us, starting direction, and how fast it precesses.
const ORBITS = [
  [1.32, 0.35, 0.05],
  [0.62, 1.9, -0.083],
  [1.05, 3.6, 0.061],
  [0.34, 5.1, 0.11],
  [1.45, 2.7, -0.047],
  [0.84, 0.9, -0.098],
  [1.18, 4.4, 0.076],
];

export default {
  id: 'monochrome',
  scale: [0.35, 0.5, 0.5],
  bloom: 0,
  create(kit) {
    const paper = kit.pass(PAPER);
    const ink = kit.pass(INK, { TURNS: kit.detail === 2 ? 3 : 2, RULES: ['24.0', '34.0', '44.0'][kit.detail] });
    const globe = new Float32Array(3);
    const block = new Float32Array(4);
    const rings = new Float32Array(CIRCLES * 4);
    const pole = new Float32Array(3);
    const more = { globe, block, rings, pole, margin: 0.04 };
    let stance = -1;
    let last = null;
    let extra = 0;
    let spun = 0;

    return {
      draw(scene) {
        const goal = scene.field.w > 0 ? 1 : 0;
        stance = stance < 0 ? goal : stance + (goal - stance) * (1 - Math.exp(-scene.dt * 2.2));
        // The orbits ride the music's clock, and run ahead of it through a build or a drop.
        const moved = last === null ? 0 : Math.min(Math.max(scene.flow - last, 0), 0.25);
        last = scene.flow;
        extra += moved * (2.2 * scene.drop + 0.8 * scene.build);
        spun = scene.flow + extra;
        paper.draw(scene);
      },
      sharp(scene) {
        const aspect = scene.width / scene.height;
        const half = aspect / 2;
        const wide = Math.min(1, Math.max(0, (aspect - 0.65) / 0.6));
        const margin = 0.022 + 0.022 * wide;
        const mix = (a, b, t) => a + (b - a) * t;
        more.margin = margin;

        globe[0] = mix(mix(0, Math.min(0.24, half - 0.42), wide), mix(0, half - 0.27, wide), stance);
        globe[1] = mix(mix(0.14, 0.015, wide), mix(0.29, 0.17, wide), stance);
        globe[2] = mix(mix(half * 0.66, 0.29, wide), mix(half * 0.46, 0.19, wide), stance);

        // A ruled block in the lower left corner; in play it narrows to the margin beside the lanes.
        block[0] = -half + margin;
        block[1] = -0.5 + margin;
        block[2] = mix(mix(half * 0.28, -0.3, wide), mix(-half * 0.35, -0.46, wide), stance);
        block[3] = mix(mix(-0.22, -0.16, wide), mix(-0.3, -0.1, wide), stance);

        const swing = spun * 0.023;
        const lean = 0.42 + 0.12 * Math.sin(spun * 0.037);
        pole[0] = Math.sin(lean) * Math.cos(swing);
        pole[1] = Math.cos(lean);
        pole[2] = Math.sin(lean) * Math.sin(swing);

        // The globe gathers circles as the piece develops, then draws them into line at the close.
        const settle = Math.min(1, Math.max(0, scene.act - 2));
        const many = 2 + Math.min(scene.act, 2) * 2.5;
        for (let i = 0; i < CIRCLES; i += 1) {
          const [tilt, start, rate] = ORBITS[i];
          const lean = mix(tilt + 0.16 * Math.sin(spun * 0.071 + i * 1.7), 0.25 + i * 0.19, settle);
          const around = mix(start + spun * rate, 0.6 + spun * 0.03, settle);
          rings[i * 4] = Math.sin(lean) * Math.cos(around);
          rings[i * 4 + 1] = Math.sin(lean) * Math.sin(around);
          rings[i * 4 + 2] = Math.cos(lean);
          rings[i * 4 + 3] = Math.min(1, Math.max(0, many - i + 0.5));
        }
        ink.draw(scene, more);
      },
    };
  },
};
