import { HEAD, LIBRARY } from '../glsl.js';

// Gas lit from inside by two young stars, one far brighter than the other, with lanes of dust
// standing in front of the light. Density is domain-warped noise; its slope toward each star
// stands in for shadow, which is what gives the clouds their relief. Everything falls slowly
// around the brighter star.
const GAS = `
uniform float surge, pull;
uniform vec2 heart, lesser;

float sq(float x) { return x * x; }

// The gas turns about the heart, tighter near it, so it reads as falling in.
vec2 wound(vec2 p) {
  vec2 q = p - heart;
  float r = length(q);
  return spin(pull / (r + 0.42) + flow * 0.0042) * q * (1.0 - 0.05 * surge * exp(-r * 2.0));
}
float soft(vec2 p) {
  float sum = 0.0, amp = 0.5;
  for (int i = 0; i < WARP; i++) { sum += amp * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 17.3; amp *= 0.5; }
  return sum / (1.0 - amp * 2.0);
}
// Creased noise: filaments rather than puffs.
float wisp(vec2 p) {
  float sum = 0.0, amp = 0.5, carry = 1.0;
  for (int i = 0; i < OCTAVES; i++) {
    float n = 1.0 - abs(noise(p) * 2.0 - 1.0);
    n *= n;
    sum += amp * n * carry;
    carry = clamp(n * 1.7, 0.0, 1.0);
    p = mat2(1.7, 1.1, -1.1, 1.7) * p + 9.7;
    amp *= 0.52;
  }
  return sum;
}
float reach(vec2 p, vec2 at, vec2 stretch, float turn) {
  vec2 q = spin(turn) * (p - at) * stretch;
  return exp(-dot(q, q));
}

void main() {
  vec2 p = view(uv);
  float aspect = size.x / size.y;
  float wide = clamp(aspect / 1.6, 0.5, 1.2);
  // A played note presses a slow wave through the gas.
  float struck = 0.0;
  for (int i = 0; i < 8; i++) {
    vec4 h = hits[i];
    if (h.z > 3.0) continue;
    vec2 d = p - seen(h.xy);
    float r = length(d) + 1e-4;
    float ring = exp(-sq((r - h.z * 0.32) * 9.0)) * h.w * exp(-h.z * 1.3) * smoothstep(0.0, 0.3, h.z);
    p -= d / r * ring * 0.010;
    struck += ring;
  }

  vec2 g = wound(p);
  float t = flow * 0.0065;
  vec2 warp = vec2(soft(g * 2.1 + vec2(t, 3.1)), soft(g * 2.1 + vec2(5.2, -t))) - 0.5;
  vec2 torn = vec2(soft((g + warp * 0.55) * 4.6 + vec2(1.7 - t, 9.2)), soft((g + warp * 0.55) * 4.6 + vec2(8.3, 2.8 + t))) - 0.5;
  vec2 q = g + warp * 0.27 + torn * 0.10;

  // Where the clouds are, drawn in screen space so that the composition holds while they turn.
  vec2 bent = p + warp * 0.26 + torn * 0.10;
  float great = reach(bent, heart + vec2(0.02, -0.02), vec2(1.45 / wide, 2.3), -0.55);
  float small = reach(bent, lesser, vec2(2.4 / wide, 2.8), 0.5);
  float bridge = reach(bent, mix(heart, lesser, 0.42) + vec2(0.10 * wide, 0.34), vec2(1.3 / wide, 4.6), -0.14);
  float tail = reach(bent, heart + vec2(-0.14 * wide, -0.40), vec2(2.6 / wide, 3.6), 0.9);
  float cover = clamp(great * 1.15 + small * 1.0 + bridge * 0.6 + tail * 0.45, 0.0, 1.0);

  vec2 toHeart = normalize(heart - p + 1e-4), toLesser = normalize(lesser - p + 1e-4);
  float main_ = dot(heart - p, heart - p), side = dot(lesser - p, lesser - p);
  // The nearer star casts the relief; the hand over between the two is gradual.
  float share = smoothstep(-0.25, 0.25, main_ * 0.75 - side);
  vec2 lamp = spin(flow * 0.0042 + pull) * normalize(mix(toHeart, toLesser, share) + 1e-4);

  float body = soft(q * 3.1);
  float fine = wisp(q * 4.3 + torn * 0.9);
  float density = smoothstep(0.34, 0.90, body * 0.70 + fine * 0.42) * cover;
  // Finer structure inside the clouds: clots and hollows.
  float grain = soft(q * 12.0 + warp * 4.0);
  density *= 0.55 + 0.90 * smoothstep(0.2, 0.8, grain);
  // The heart sits inside its own nursery of bright gas.
  float nursery = exp(-dot(p - heart + warp * 0.10, p - heart + torn * 0.08) * 30.0 / (wide * wide));
  density = max(density, nursery * smoothstep(0.18, 0.75, fine * 0.7 + grain * 0.45));
  float ahead = soft((q + lamp * 0.04) * 3.1);
  float facing = clamp((body - ahead) * 5.0 + 0.52, 0.06, 1.4);

  // Dust: long torn lanes across the bright cloud, and knots near the lesser star.
  vec2 lane = spin(0.62) * (p - heart - vec2(0.10, -0.085) * wide) + warp * 0.34 + torn * 0.15;
  float across = exp(-sq(lane.y * 8.5)) * exp(-sq(lane.x * 1.6));
  float knots = max(reach(bent, lesser + vec2(-0.07 * wide, -0.06), vec2(9.0, 3.6), -0.35), reach(bent, lesser + vec2(-0.17 * wide, -0.14), vec2(7.0, 4.2), 0.25));
  float soot = soft(q * 6.3 + 4.0) * 0.6 + wisp(q * 7.3 + 2.0) * 0.55;
  float dust = smoothstep(0.52, 0.80, soot * (0.35 + 0.65 * clamp(across + knots, 0.0, 1.0)) + across * 0.36 + knots * 0.38) * clamp(cover * 1.9, 0.0, 1.0);
  float sootAhead = soft((q + lamp * 0.018) * 6.3 + 4.0) * 0.6 + wisp((q + lamp * 0.018) * 7.3 + 2.0) * 0.55;
  float rim = clamp((soot - sootAhead) * 6.0 + 0.12, 0.0, 1.0) * smoothstep(0.02, 0.35, dust) * (1.0 - smoothstep(0.45, 0.95, dust));

  float shineMain = (1.0 + 0.14 * bass + 0.30 * surge) / (1.0 + main_ * 6.5 / (wide * wide));
  float shineSide = (0.95 + 0.12 * mid + 0.24 * surge) / (1.0 + side * 13.0 / (wide * wide));

  // Two gases drawn from the song's tints, pushed apart so the cloud has more than one colour.
  vec3 first = saturation(tintA * vec3(0.72, 0.92, 1.08), 1.7), second = saturation(tintB * vec3(1.12, 0.76, 0.98), 1.8);
  vec3 abyss = first * second * vec3(0.020, 0.026, 0.055) + vec3(0.008, 0.012, 0.026);
  vec3 c = abyss;
  // A far, faint sheet behind everything gives the dark its depth.
  float far = soft(wound(p) * 1.5 + warp * 0.9 + 21.0);
  c += mix(first, second, smoothstep(0.35, 0.65, far)) * vec3(0.55, 0.60, 0.9) * pow(smoothstep(0.30, 0.85, far), 2.0) * 0.085;

  vec3 hot = mix(accent, vec3(1.0, 0.88, 0.82), 0.6);
  vec3 rose = mix(second * second, second, 0.4);
  // Patches where one gas or the other wins.
  float blend = smoothstep(0.38, 0.64, soft(g * 1.9 + warp * 1.4 + 37.0));
  vec3 lightMain = mix(mix(rose, first, smoothstep(0.12, 0.45, shineMain)), hot, smoothstep(0.45, 0.95, shineMain));
  vec3 lightSide = mix(rose * 1.1, mix(second, hot, 0.3), smoothstep(0.2, 0.8, shineSide));
  vec3 glow = lightMain * shineMain * 1.25 + lightSide * shineSide * 1.1 + rose * 0.11;
  glow = mix(glow, luma(glow) * mix(first, second, blend) * 1.6, 0.55 * (1.0 - nursery));
  c += glow * density * facing * (0.92 + 0.16 * intensity);
  // Thin veils at the edges of the cloud take a deeper colour than its body.
  float vapour = smoothstep(0.30, 0.72, body) * clamp(cover * 1.5, 0.0, 1.0) * (1.0 - density);
  c += mix(second * second * first, second, 0.45) * vapour * (0.07 + 0.24 * shineMain + 0.20 * shineSide);
  // Bright threads where the gas is being drawn out.
  c += mix(lightMain, hot, 0.3) * pow(fine, 4.0) * cover * (shineMain + shineSide) * (0.55 + 0.30 * treble);
  c += (lightMain * shineMain + lightSide * shineSide) * struck * cover * 0.22;

  // Lit folds of gas right around the heart, so the star reads as buried and not as a lamp.
  vec3 cradle = mix(second, hot, 0.35);
  c += cradle * nursery * (0.05 + 0.75 * pow(fine, 2.2) + 0.22 * smoothstep(0.45, 0.8, grain)) * facing * 0.62;

  vec3 ink = abyss * 0.9 + second * second * vec3(0.012, 0.010, 0.022);
  c = mix(c, ink, dust * 0.93);
  c += mix(mix(first, second, 0.5), hot, 0.45) * rim * (shineMain + shineSide * 0.8) * 0.62;

  // The stars themselves, seen only as the light they leave in what surrounds them.
  float veiling = 1.0 - dust * 0.8;
  c += mix(hot, second, 0.3) * (0.0013 * (1.0 + 0.3 * surge)) / (main_ + 0.0026) * veiling * (0.35 + 0.65 * cover);
  c += mix(second, hot, 0.45) * 0.00045 / (side + 0.0016) * veiling;

  // Where the lanes take the whole width, as on a phone, the engine shades everything.
  c *= 1.0 + 0.45 * smoothstep(0.6, 0.95, field.z / size.x);
  color = vec4(c / (1.0 + c * 0.42), 1);
}`;

const starVert = `${HEAD}
${LIBRARY}
layout(location = 0) in vec4 star;   // position in the square, a seed for its life, a seed for its kind
uniform vec2 heart, lesser;
uniform float surge;
out vec2 q;
out vec3 vColor;
out float vBright;
flat out float vSpike;
void main() {
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  float aspect = size.x / size.y;
  float kind = star.w;
  float cycle = fract(star.z + flow * (0.0012 + 0.0022 * kind));
  vec2 p = (star.xy - 0.5) * vec2(aspect, 1.0) * 1.12;
  // Each star creeps toward the heart over its life, fading in and out as it goes.
  p = heart + spin(0.05 * cycle) * (p - heart) * (1.06 - 0.12 * cycle);
  float grand = pow(fract(kind * 91.7), 14.0);
  float major = float(gl_InstanceID < 2);
  if (gl_InstanceID == 0) p = heart;
  if (gl_InstanceID == 1) p = lesser;
  float life = max(smoothstep(0.0, 0.14, cycle) * smoothstep(1.0, 0.86, cycle), major);
  float twinkle = 1.0 + 0.22 * sin(flow * (0.7 + 2.0 * fract(kind * 7.3)) + kind * 40.0) * (0.5 + treble) * (1.0 - calm);
  float radius = 0.45 + 0.55 * fract(kind * 13.1) + 1.3 * grand + major * 0.7;
  float spike = max(step(0.45, grand), major);
  float extent = radius * mix(3.0, 11.0, spike);
  vBright = (0.10 + 0.34 * pow(fract(kind * 5.7), 3.0) + 0.6 * grand + major * 0.75) * life * twinkle;
  vec3 warm = mix(tintB, vec3(1.0, 0.86, 0.72), 0.45), cool = mix(tintA, vec3(0.82, 0.90, 1.0), 0.5);
  vColor = mix(cool, warm, smoothstep(0.55, 0.9, fract(kind * 3.9)));
  vec2 px = vec2(p.x * size.y + size.x * 0.5, size.y * 0.5 - p.y * size.y);
  vBright *= 1.0 - 0.75 * veil(px);
  vSpike = spike;
  q = corner * extent / radius;
  vec2 at = p + corner * extent / size.y;
  gl_Position = vec4(at.x * 2.0 / aspect, at.y * 2.0, 0, 1);
}`;

const starFrag = `${HEAD}
in vec2 q;
in vec3 vColor;
in float vBright;
flat in float vSpike;
uniform float presence;
out vec4 color;
void main() {
  float r2 = dot(q, q);
  float a = exp(-r2 * 1.3);
  if (vSpike > 0.5) {
    a += 0.16 * exp(-r2 * 0.16);
    a += 0.22 * (exp(-abs(q.x) * 2.6) * exp(-abs(q.y) * 0.42) + exp(-abs(q.y) * 2.6) * exp(-abs(q.x) * 0.42));
  }
  a *= smoothstep(mix(9.0, 121.0, vSpike), mix(4.0, 30.0, vSpike), r2);
  color = vec4(vColor * a * vBright * presence, 0);
}`;

const STARS = 1100;

export default {
  id: 'nebula',
  scale: [0.4, 0.6, 0.75],
  bloom: 0.34,
  create(kit) {
    const { gl } = kit;
    const gas = kit.pass(GAS, { OCTAVES: [3, 4, 5][kit.detail], WARP: [2, 3, 4][kit.detail] });
    const stars = kit.program(starVert, starFrag);
    const data = new Float32Array(STARS * 4);
    let seed = 71;
    const random = () => {
      seed = (seed * 48271) % 2147483647;
      return seed / 2147483647;
    };
    for (let i = 0; i < data.length; i += 1) data[i] = random();
    const field = kit.mesh(data, 4, [[0, 4, 0]], { instanced: true });
    const heart = new Float32Array(2);
    const lesser = new Float32Array(2);
    const more = { heart, lesser, surge: 0, pull: 1 };
    let surge = 0;
    let tension = 0;

    return {
      draw(scene) {
        surge += (scene.drop - surge) * (1 - Math.exp(-scene.dt * (scene.drop > surge ? 2.2 : 1)));
        tension += (scene.build - tension) * (1 - Math.exp(-scene.dt * 1.5));
        const aspect = scene.width / scene.height;
        const tall = aspect < 1;
        heart[0] = -(tall ? 0.20 : 0.285) * aspect;
        heart[1] = tall ? 0.19 : 0.135;
        lesser[0] = (tall ? 0.30 : 0.335) * aspect;
        lesser[1] = tall ? -0.17 : -0.19;
        more.surge = surge;
        more.pull = 0.85 + 0.22 * tension;
        gas.draw(scene, more);
      },
      sharp(scene) {
        stars.use(scene, more);
        gl.bindVertexArray(field.vao);
        const share = Math.min(1, 0.55 * scene.density + 0.08);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, Math.round(STARS * share));
        gl.bindVertexArray(null);
      },
      dispose() {},
    };
  },
};
