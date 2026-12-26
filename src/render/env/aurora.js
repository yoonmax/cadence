import { HEAD, LIBRARY } from '../glsl.js';

// Curtains of light standing on a winding path, seen in perspective across a frozen lake.
// Each curtain is a real sheet hung in space: where it turns edge-on its own folds pile up and
// brighten, as they do in the sky. The sheets are drawn into a buffer of their own, which the
// finishing pass hangs over the horizon and lays, broken and soft, on the ice.

const curtainVert = `${HEAD}
${LIBRARY}
layout(location = 0) in vec2 grid;     // along the path 0..1, up the sheet 0..1
uniform float horizon, surge, ripple, tall;
out vec2 vHang;
out float vSeed;
out float vAway;

// Where the foot of curtain i stands: x across, z away from the watcher. The first sweeps in
// close on the left and runs off into the distance, the second lies far out over the water, the
// third comes forward on the right.
vec2 footing(int i, float u) {
  float f = float(i);
  float t = flow * (0.020 + 0.004 * f);
  float x, z;
  if (i == 0) {
    x = mix(-4.4, 5.4, u);
    z = 6.6 - 3.8 * exp(-(u - 0.30) * (u - 0.30) * 16.0) - 1.4 * smoothstep(0.66, 0.95, u);
  } else if (i == 1) {
    x = mix(-12.0, 12.0, u);
    z = 10.5 + 1.6 * sin(u * 5.0 + 1.0);
  } else {
    x = mix(-0.6, 6.0, u);
    z = 7.6 - 4.4 * smoothstep(0.25, 1.0, u);
  }
  // Long folds that double the sheet back on itself and travel slowly along it, then creases.
  float a = x * (1.55 - 0.45 * float(i == 1)) + f * 2.1 + t * 3.2;
  float b = x * 3.3 - f * 1.3 - t * 4.6;
  z += cos(a) * (0.95 + 0.3 * float(i == 1)) + sin(b) * 0.14;
  x += sin(a) * 0.98 + cos(b) * 0.11;
  z += sin(u * 46.0 - flow * 0.9 + f) * 0.05 * ripple + sin(u * 21.0 + flow * 0.33) * 0.03;
  return vec2(x * tall, max(z, 1.7));
}

void main() {
  // Each curtain is three thin sheets a hair apart, which gives its folds a soft thickness.
  int i = gl_InstanceID / 3;
  float ply = float(gl_InstanceID % 3 - 1);
  float u = grid.x, h = grid.y;
  vec2 foot = footing(i, u) + vec2(ply * 0.028, ply * 0.085);
  float t = flow * 0.02;
  float drape = noise(vec2(u * 7.0 + float(i) * 13.0 + t, t * 1.7));
  // The hem lifts and falls along the path.
  float low = (i == 1 ? 0.70 : 0.82) + 0.46 * (noise(vec2(u * 6.0 - t * 2.0, float(i) * 9.0)) - 0.5) + ply * 0.012;
  float height = (1.15 + 1.6 * drape) * (1.0 + 0.22 * surge) * (i == 1 ? 1.35 : 1.0);
  float up = low + height * h * h * 0.6 + height * h * 0.4;
  // A crown leans overhead a little, as field lines do.
  vec2 at = vec2(foot.x * (1.0 - 0.05 * h), up);
  float aspect = size.x / size.y;
  float focal = 1.0;
  vec2 screen = vec2(at.x * focal / foot.y, horizon + at.y * focal / foot.y);
  vHang = vec2(u, h);
  vSeed = float(i);
  vAway = foot.y;
  gl_Position = vec4(screen.x * 2.0 / aspect, screen.y * 2.0, 0.0, 1.0);
}`;

const curtainFrag = `${HEAD}
${LIBRARY}
in vec2 vHang;
in float vSeed;
in float vAway;
uniform float surge, ripple;
out vec4 color;

// Value noise along the path alone: the vertical rays.
float ray(float x) {
  float i = floor(x), f = fract(x);
  return mix(hash1(mod(i, 289.0)), hash1(mod(i + 1.0, 289.0)), f * f * (3.0 - 2.0 * f));
}

void main() {
  float u = vHang.x, h = vHang.y;
  float width = fwidth(u);
  float t = flow * 0.05;
  // Rays lean a little with height and drift along the sheet at different speeds.
  float x = u + h * 0.004 * sin(u * 17.0 + flow * 0.07 + vSeed);
  float broad = ray(x * 38.0 + t * 1.3 + vSeed * 31.0);
  float mid_ = ray(x * 115.0 - t * 2.6 + vSeed * 57.0);
  float fine = ray(x * 340.0 + t * 5.0 + vSeed * 11.0);
  mid_ = mix(mid_, 0.5, smoothstep(0.25, 0.7, width * 115.0));
  fine = mix(fine, 0.5, smoothstep(0.25, 0.7, width * 340.0));
  float rays = broad * broad * 0.9 + mid_ * mid_ * 0.65 + fine * 0.28;
  float gather = smoothstep(0.18, 0.78, ray(u * 9.0 - t * 0.6 + vSeed * 5.0));
  rays *= 0.25 + 1.15 * gather;

  // A bright ripple running along the sheet with the middle of the sound.
  float wave = pow(0.5 + 0.5 * sin(u * 38.0 - flow * 1.6 + vSeed * 2.0), 6.0) * ripple;

  // Each ray climbs to its own height; the hem stays sharp and bright.
  float reach = 0.30 + 0.70 * ray(x * 62.0 + t + vSeed * 3.0) * (0.45 + 0.55 * broad) + 0.14 * surge;
  float fall = exp(-h / max(reach * 0.62, 0.05));
  float hem = smoothstep(0.0, 0.034 + fwidth(h) * 1.5, h);
  float lip = exp(-(h - 0.048) * (h - 0.048) * 441.0);
  float body = hem * fall * smoothstep(1.0, 0.55, h);

  vec3 green = saturation(mix(tintA, vec3(0.45, 1.0, 0.78), 0.55), 1.45);
  vec3 middle = saturation(tintA, 1.7);
  vec3 crown = saturation(tintB * vec3(1.05, 0.72, 1.0), 1.75);
  vec3 c = mix(green, middle, smoothstep(0.05, 0.28, h));
  c = mix(c, crown, smoothstep(0.20, 0.62, h));

  float ends = smoothstep(0.0, 0.14, u) * smoothstep(1.0, 0.86, u);
  float depth = 1.0 / (1.0 + max(vAway - 3.5, 0.0) * 0.09);
  float light = body * (0.10 + rays) + lip * (0.05 + rays * 0.46) * hem;
  light *= 1.0 + wave * 0.9;
  c = mix(c, mix(accent, green, 0.35), clamp(lip * rays * 0.6, 0.0, 1.0));
  color = vec4(c * light * ends * depth * 0.155, 1.0);
}`;

// Sky, far hills, the curtains, a corona for the drop and the lake that mirrors them.
const SCAPE = `
uniform sampler2D curtains;
uniform float horizon, crownLight;

float ridge(float x, float seed) {
  return noise(vec2(x * 3.1 + seed, seed)) * 0.62 + noise(vec2(x * 8.3, seed + 4.0)) * 0.27 + noise(vec2(x * 23.0, seed + 9.0)) * 0.11;
}

// Rays seen from beneath: they stream away from a point high overhead.
vec3 corona(vec2 p) {
  float aspect = size.x / size.y;
  vec2 d = p - vec2(-0.04 * aspect, 0.36);
  d.y *= 1.3;
  float t = flow * 0.06;
  // The rays bend and shear as they fall, so they read as curtains seen from below.
  d += (vec2(noise(d * 3.3 + vec2(t, 0.0)), noise(d * 3.3 + vec2(7.0, -t))) - 0.5) * 0.19;
  float r = length(d) + 1e-4;
  // Noise is read round a circle, so the crown has no seam at any bearing.
  vec2 way = d / r;
  float n = noise(way * 5.5 + vec2(r * 2.2 - t * 1.4, t)) * 0.55 + noise(way * 15.0 + vec2(3.0 - t * 2.0, r * 5.0 - t * 3.0)) * 0.3 + noise(way * 34.0 + vec2(r * 7.0 - t * 4.0, 11.0)) * 0.15;
  float spokes = pow(smoothstep(0.30, 0.84, n), 1.5);
  float clumps = smoothstep(0.18, 0.82, noise(way * 2.1 + vec2(9.0 + t, r * 3.0 - t * 2.0)));
  float shape = smoothstep(0.02, 0.17, r) * exp(-r * r * 6.5);
  vec3 inner = saturation(mix(tintA, vec3(0.45, 1.0, 0.8), 0.4), 1.5), outer = saturation(tintB, 1.8);
  float heart_ = exp(-r * r * 45.0);
  return (mix(inner, outer, smoothstep(0.14, 0.5, r)) * (spokes * (0.15 + 0.95 * clumps) + 0.07) * shape * 0.62 + inner * heart_ * 0.06);
}

vec3 sky(vec2 p, float up) {
  float aspect = size.x / size.y;
  vec3 zenith = vec3(0.012, 0.020, 0.042);
  vec3 low = vec3(0.040, 0.066, 0.100) + tintA * 0.035;
  vec3 c = mix(low, zenith, smoothstep(0.0, 0.62, up));
  // The faint spread of light the curtains leave in the air.
  float near = exp(-(up - 0.24) * (up - 0.24) * 11.6);
  c += mix(tintA, tintB, smoothstep(-0.5, 0.5, p.x / aspect)) * near * (0.020 + 0.028 * intensity);
  return c;
}

vec3 hung(vec2 at) {
  vec2 d = vec2(1.6 / float(textureSize(curtains, 0).x), 0.0);
  return texture(curtains, at).rgb * 0.5 + (texture(curtains, at - d).rgb + texture(curtains, at + d).rgb) * 0.25;
}

void main() {
  vec2 p = view(uv);
  float aspect = size.x / size.y;
  float up = p.y - horizon;
  float line = 1.6 / size.y;
  vec3 c;
  // Two faint ranges, the nearer a little darker.
  float farHill = 0.006 + 0.055 * pow(ridge(p.x, 3.0), 2.0) + 0.022 * smoothstep(0.1, 0.6, abs(p.x / aspect));
  float nearHill = 0.075 * pow(ridge(p.x * 0.7 + 1.7, 11.0), 2.0) * smoothstep(0.08, 0.42, abs(p.x / aspect - 0.06));
  if (up >= 0.0) {
    c = sky(p, up);
    vec3 light = hung(uv);
    c += light * (1.0 + 0.10 * level);
    if (crownLight > 0.002) c += corona(p) * crownLight;
    c = mix(c, vec3(0.022, 0.036, 0.060) + tintA * 0.022, smoothstep(farHill + line, farHill - line, up));
    c = mix(c, vec3(0.010, 0.017, 0.031), smoothstep(nearHill + line, nearHill - line, up));
  } else {
    float depth = -up;
    // Nearer ice stretches and breaks the reflection more.
    float spread = 0.0016 + depth * 0.016;
    float swell = noise(vec2(p.x * 5.0 + flow * 0.015, 1.0 / (depth + 0.045) * 1.7 - flow * 0.05)) - 0.5;
    float chop = noise(vec2(p.x * 21.0, 1.0 / (depth + 0.03) * 2.6 + flow * 0.09)) - 0.5;
    vec2 m = vec2(p.x + (swell * 1.4 + chop * 0.6) * spread, horizon + depth + chop * spread * 0.8);
    vec2 at = vec2(m.x / aspect + 0.5, m.y + 0.5);
    float smear = 0.003 + depth * 0.075;
    vec3 light = hung(at) * 0.22;
    light += (hung(at + vec2(0, smear)) + hung(at - vec2(0, smear * 0.6))) * 0.19;
    light += (hung(at + vec2(0, smear * 2.3)) + hung(at - vec2(0, smear * 1.5))) * 0.13;
    light += (hung(at + vec2(0, smear * 4.0)) + hung(at + vec2(0, smear * 6.0))) * 0.07;
    vec3 mirrored = sky(m, depth) * 0.8 + light * 1.05;
    if (crownLight > 0.002) mirrored += corona(vec2(m.x, m.y)) * crownLight * 0.4;
    float hills = max(farHill, nearHill);
    mirrored = mix(mirrored, vec3(0.010, 0.017, 0.031), smoothstep(hills + line * 4.0, hills - line * 4.0, depth));
    float shade = mix(0.95, 0.52, smoothstep(0.0, 0.34, depth));
    c = mirrored * shade;
    // Plates and drifts of snow on the ice, laid flat in perspective.
    vec2 floorAt = vec2(p.x / (depth + 0.035), 1.0 / (depth + 0.035));
    float drift = noise(floorAt * vec2(1.7, 0.85)) * 0.65 + noise(floorAt * vec2(4.6, 2.3) + 7.0) * 0.35;
    float snow = smoothstep(0.56, 0.84, drift) * smoothstep(0.0, 0.07, depth);
    c += (tintA * 0.045 + 0.014) * snow * (0.45 + 1.8 * luma(light));
    // Fine frost catching the light where the ice is bare.
    float frost = noise(floorAt * vec2(9.0, 3.5) + 3.0) * noise(floorAt * vec2(3.0, 1.2) + 11.0);
    c += light * smoothstep(0.34, 0.7, frost) * 0.16 * smoothstep(0.02, 0.1, depth) * (1.0 - snow);
  }
  // A thread of light along the far shore.
  c += (tintA * 0.11 + 0.03) * exp(-abs(up) * 260.0) * (0.55 + 0.45 * noise(vec2(p.x * 3.0, 2.0)));
  // Hits touch the ice with a widening ring of light.
  for (int i = 0; i < 8; i++) {
    vec4 h = hits[i];
    if (h.z > 2.2) continue;
    vec2 d = p - seen(h.xy);
    if (up > 0.0) break;
    float r = length(d * vec2(1.0, 3.6));
    c += (tintA + accent) * 0.035 * h.w * exp(-(r - 0.04 - h.z * 0.28) * (r - 0.04 - h.z * 0.28) * 1156.0) * exp(-h.z * 1.6) * smoothstep(0.0, 0.15, h.z);
  }
  // Where the lanes take the whole width, as on a phone, the engine shades everything.
  c *= 1.0 + 0.6 * smoothstep(0.6, 0.95, field.z / size.x);
  color = vec4(c / (1.0 + c * 0.35), 1);
}`;

const starVert = `${HEAD}
${LIBRARY}
layout(location = 0) in vec4 star;
uniform float horizon;
out vec2 q;
out vec3 vColor;
void main() {
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  float aspect = size.x / size.y;
  float above = pow(star.y, 0.85);
  vec2 p = vec2((star.x - 0.5) * aspect, horizon + 0.05 + above * (0.45 - horizon));
  float grand = pow(star.w, 9.0);
  float radius = 0.45 + 0.35 * star.z + 1.0 * grand;
  float twinkle = 1.0 + 0.28 * sin(flow * (0.8 + 2.4 * star.z) + star.w * 60.0) * (1.0 - calm) * (0.5 + treble);
  float bright = (0.07 + 0.22 * star.z * star.z + 0.6 * grand) * twinkle * smoothstep(0.04, 0.22, p.y - horizon);
  vec2 px = vec2(p.x * size.y + size.x * 0.5, size.y * 0.5 - p.y * size.y);
  vColor = mix(vec3(0.86, 0.92, 1.0), mix(accent, vec3(1.0, 0.9, 0.8), step(0.7, star.z)), 0.5) * bright * (1.0 - 0.75 * veil(px));
  q = corner * 3.0;
  vec2 at = p + q * radius / size.y;
  gl_Position = vec4(at.x * 2.0 / aspect, at.y * 2.0, 0, 1);
}`;

const starFrag = `${HEAD}
in vec2 q;
in vec3 vColor;
uniform float presence;
out vec4 color;
void main() {
  float r2 = dot(q, q);
  color = vec4(vColor * exp(-r2 * 1.3) * smoothstep(9.0, 4.0, r2) * presence, 0);
}`;

const STARS = 420;

function lattice(columns, rows) {
  const data = new Float32Array(columns * rows * 12);
  let o = 0;
  const put = (i, j) => {
    data[o++] = i / columns;
    data[o++] = j / rows;
  };
  for (let j = 0; j < rows; j += 1) {
    for (let i = 0; i < columns; i += 1) {
      put(i, j); put(i + 1, j); put(i, j + 1);
      put(i, j + 1); put(i + 1, j); put(i + 1, j + 1);
    }
  }
  return data;
}

export default {
  id: 'aurora',
  scale: [0.45, 0.65, 0.85],
  bloom: 0.38,
  create(kit) {
    const { gl } = kit;
    const scape = kit.pass(SCAPE);
    const curtain = kit.program(curtainVert, curtainFrag);
    const stars = kit.program(starVert, starFrag);
    const [columns, rows] = [[360, 6], [540, 8], [760, 10]][kit.detail];
    const count = kit.detail > 1 ? 3 : 2;
    const sheet = kit.mesh(lattice(columns, rows), 2, [[0, 2, 0]]);
    const data = new Float32Array(STARS * 4);
    let seed = 137;
    const random = () => {
      seed = (seed * 48271) % 2147483647;
      return seed / 2147483647;
    };
    for (let i = 0; i < data.length; i += 1) data[i] = random();
    const field = kit.mesh(data, 4, [[0, 4, 0]], { instanced: true });
    const light = kit.target(2, 2);
    let width = 2;
    let height = 2;
    let surge = 0;
    let ripple = 0;
    let crown = 0;
    const more = { curtains: light, horizon: -0.2, surge: 0, ripple: 0, tall: 1, crownLight: 0 };

    return {
      resize(w, h) {
        width = w;
        height = h;
        light.resize(w, h);
      },
      draw(scene) {
        const { dt } = scene;
        surge += (scene.bass * 0.6 + scene.drop * 0.4 + scene.build * 0.45 - surge) * (1 - Math.exp(-dt * 2.5));
        ripple += (Math.min(1, scene.mid * 1.2) - ripple) * (1 - Math.exp(-dt * 2));
        // The corona opens over a second or so and closes slowly, never as a flash.
        const wanted = scene.drop * (scene.calm ? 0.35 : 1);
        crown += (wanted - crown) * (1 - Math.exp(-dt * (wanted > crown ? 1.6 : 0.7)));
        const aspect = scene.width / scene.height;
        more.surge = surge;
        more.ripple = ripple;
        more.crownLight = crown;
        more.horizon = aspect < 1 ? -0.17 : -0.2;
        more.tall = Math.min(1, Math.max(0.48, aspect / 1.6));
        const out = gl.getParameter(gl.FRAMEBUFFER_BINDING);
        light.bind();
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE);
        curtain.use(scene, more);
        gl.bindVertexArray(sheet.vao);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, sheet.count, count * 3);
        gl.bindVertexArray(null);
        gl.disable(gl.BLEND);
        gl.bindFramebuffer(gl.FRAMEBUFFER, out);
        gl.viewport(0, 0, width, height);
        scape.draw(scene, more);
      },
      sharp(scene) {
        stars.use(scene, more);
        gl.bindVertexArray(field.vao);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, Math.round(STARS * Math.min(1, 0.5 * scene.density + 0.2)));
        gl.bindVertexArray(null);
      },
      dispose() {},
    };
  },
};
