// A corridor without an end: a vaulted rectangular hall of panels, rails and frames that bends
// as it goes. Walls are found by stepping along each ray; the frames are flat planes solved exactly,
// with lines held to the width of a pixel, so nothing shimmers however far off it is.
const PERIOD = 720;   // metres after which the whole hall repeats, so distance never grows unbounded
const SPACING = 3;    // between frames
const CRUISE = 2.1;           // metres for each second of the music's clock
const FRAMES = [10, 18, 26];
const W = 1.75;
const H = 1.18;
const TAU = Math.PI * 2;
const F1 = (TAU * 8) / PERIOD;
const F2 = (TAU * 19) / PERIOD;
const F3 = (TAU * 11) / PERIOD;
const F4 = (TAU * 5) / PERIOD;

const FRAG = `
uniform float res, travel, open_, sway;
uniform vec2 vanish;
uniform vec4 base;                 // path position and slope at the camera
uniform vec4 frames[COUNT];        // offset x, y, twist, distance ahead
uniform vec4 pulses, weights;      // beat light on its way down the hall

const float SPACING = ${SPACING.toFixed(1)};
const vec2 HALF = vec2(${W.toFixed(2)}, ${H.toFixed(2)});
const float ROUND = 0.34;

vec2 offset(float z) {
  float s = travel + z;
  return sway * vec2(
    2.1 * sin(s * ${F1.toFixed(7)}) + 0.75 * sin(s * ${F2.toFixed(7)} + 1.3),
    0.8 * sin(s * ${F3.toFixed(7)} + 2.0)) - base.xy - base.zw * z;
}

float twist(float z) {
  return 0.16 * sin((travel + z) * ${F4.toFixed(7)});
}

float section(vec2 v, vec2 half_) {
  vec2 q = abs(v) - half_ + ROUND;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - ROUND;
}

// A line of half-width w seen where one pixel covers fp: it fades rather than breaking up.
float stroke(float d, float w, float fp) {
  float h = max(w, fp * 0.75);
  return (1.0 - smoothstep(h - fp * 0.75, h + fp * 0.75, d)) * min(w / h, 1.0);
}

// Light on its way along the hall: a slow endless procession and a packet for each beat.
float carried(float z) {
  float s = travel + z;
  float a = fract((s + flow * 5.5) / 24.0) - 0.5;
  float sum = exp(-a * a * 190.0) * (0.55 + 0.45 * level);
  for (int i = 0; i < 4; i++) {
    float d = z - pulses[i];
    sum += exp(-d * d * 0.32) * weights[i];
  }
  return sum;
}

// How far inside the wall the ray still is at depth z; negative once it has passed through.
float room(vec2 q, float z, vec2 half_) {
  return -section(spin(twist(z)) * (q * z - offset(z)), half_);
}

void main() {
  vec2 p = view(uv) - vanish;
  p = spin(0.035 * sin(flow * 0.083)) * p;
  float focal = 0.86;
  vec2 q = p / focal;
  float pixel = 1.0 / (res * focal);
  vec2 half_ = HALF * open_;

  // Walk out until the ray passes the wall, then halve back onto it.
  float z = 0.25, within_ = 0.25;
  float lean = length(q) + 0.12;
  bool through = false;
  for (int i = 0; i < STEPS; i++) {
    float d = room(q, z, half_);
    if (d < 0.0) { through = true; break; }
    within_ = z;
    // Rays that skim a corner would crawl; make them stride and let the halving find the wall.
    z += d / lean + GROW * z;
    if (z > 80.0) break;
  }
  if (through) {
    for (int i = 0; i < HALVE; i++) {
      float mid = 0.5 * (within_ + z);
      if (room(q, mid, half_) < 0.0) z = mid;
      else within_ = mid;
    }
    // The wall is nearly straight over what is left, so one secant step lands on it.
    float a = room(q, within_, half_), b = room(q, z, half_);
    z = mix(within_, z, sat(a / max(a - b, 1e-5)));
  }
  z = min(z, 80.0);
  vec2 v = spin(twist(z)) * (q * z - offset(z));
  float s = travel + z;

  vec3 ground = vec3(0.042, 0.064, 0.104);
  vec3 distant = mix(ground, tintB, 0.12) + tintB * 0.04 * drop;
  // Footprints from the geometry itself: screen derivatives break at corners and bends.
  float reach_ = z * pixel;
  vec2 outward = abs(v) - half_ + ROUND;
  outward = sign(v) * (max(outward.x, outward.y) > 0.0 ? normalize(max(outward, 0.0)) : vec2(step(outward.y, outward.x), step(outward.x, outward.y)));
  float slant = max(abs(dot(outward, spin(twist(z)) * q)) / sqrt(1.0 + dot(q, q)), 0.04);
  float fpA = min(reach_ / max(slant, 0.25), 1.0);
  float fpS = min(reach_ / slant, 3.0);

  // Which surface: floor, ceiling or a side.
  vec2 rel = v / half_;
  float floor_ = smoothstep(0.02, -0.02, rel.y + 0.93 - max(abs(rel.x) - 0.9, 0.0));
  float ceil_ = smoothstep(0.9, 0.97, rel.y);
  float side = (1.0 - floor_) * (1.0 - ceil_);

  // Panels four metres long, each a slightly different tone, lit from the slot beneath the ceiling.
  float panel = floor(s / 4.0);
  // Each wall has its own run of tones; floor and ceiling span the hall, so theirs are whole.
  float seed = panel * 12.9898;
  float tone = mix(hash1(seed + step(0.0, v.x) * 4.1), hash1(seed + 7.7), max(floor_, ceil_));
  float far_ = smoothstep(0.15, 1.2, fpS);
  tone = mix(tone, 0.5, far_);
  float within = fract(s / 4.0);
  float sheen = 0.6 + 0.4 * mix(smoothstep(0.0, 0.9, within), 0.5, far_);
  vec3 wall = mix(vec3(0.058, 0.088, 0.146), vec3(0.19, 0.245, 0.36), tone * tone) * sheen;
  wall = mix(wall, wall * (0.7 + 0.6 * mix(tintA, tintB, tone)), 0.6);
  wall *= side * (0.7 + 0.5 * smoothstep(-1.0, 0.5, v.y / half_.y)) + floor_ * 0.5 + ceil_ * 0.62;

  float light = carried(z);

  float slot = abs(v.y - half_.y * 0.52);
  float lamp = smoothstep(0.2, 0.42, tone) * side * (1.0 - far_ * 0.4);
  float span = mix(smoothstep(0.06, 0.16, within) * (1.0 - smoothstep(0.84, 0.94, within)), 0.8, far_);
  wall += mix(tintB, tintA, step(0.0, v.x)) * span * lamp * (stroke(slot, 0.04, fpA) * 0.75 + exp(-slot * 3.0) * 0.17) * (0.8 + 0.5 * intensity);
  // The floor is polished: it holds a soft image of the lamps above.
  float gloss = exp(-pow((abs(v.x) - half_.x * 0.78) * 4.0, 2.0)) * floor_;
  wall += mix(tintB, tintA, step(0.0, v.x)) * gloss * (0.17 + 0.12 * light) * span;
  // Floor plates, two metres long, that catch the light ahead at a low angle.
  float plate = abs(fract(s / 2.0 + 0.5) - 0.5) * 2.0;
  wall += tintB * floor_ * (1.0 - far_) * (0.022 * smoothstep(0.0, 1.0, fract(s / 2.0)) + 0.06 * stroke(plate, min(0.009, reach_), fpS)) * (1.0 - smoothstep(half_.x * 0.66 - fpA, half_.x * 0.66 + fpA, abs(v.x)));

  // Slender ribs ring the whole section; each passing packet of light picks them out in turn.
  float rib = abs(fract(s + 0.5) - 0.5);
  float ribbed = (1.0 - smoothstep(0.07, 0.3, fpS)) * exp(-z / 26.0);
  wall += mix(tintB, accent, 0.25) * stroke(rib, min(0.006, reach_), fpS) * ribbed * (0.07 + 0.34 * light);
  // A shadow gap at each joint gives the panels a thickness.
  float joint = abs(fract(s / 4.0 + 0.5) - 0.5) * 4.0;
  wall *= 1.0 - 0.6 * (1.0 - smoothstep(0.09 - fpS, 0.09 + fpS, joint)) * (1.0 - far_);
  // Side walls carry an inset field, bright along its upper lip.
  float inset = max(abs(v.y + half_.y * 0.1) - half_.y * 0.24, abs(within - 0.5) * 4.0 - 1.45);
  float field_ = 1.0 - smoothstep(-fpA, fpA, inset);
  wall *= 1.0 + field_ * side * (0.34 * sat(0.5 + (v.y + half_.y * 0.1) / half_.y * 1.8) - 0.12) * (1.0 - far_);
  float lip = abs(v.y - half_.y * 0.14);
  wall += tintA * stroke(lip, min(0.006, reach_), fpA) * side * (1.0 - smoothstep(1.45 - fpS, 1.45 + fpS, abs(within - 0.5) * 4.0)) * (1.0 - far_) * (0.12 + 0.2 * light);

  // Seams between panels.
  float seam = abs(joint - 0.1);
  wall += tintA * stroke(seam, min(0.012, reach_ * 1.2), fpS) * 0.34 * (1.0 - floor_ * 0.4) * (1.0 - far_);

  // A dado line low on the walls and two shallow strips of light let into the ceiling.
  wall += tintB * stroke(abs(v.y + half_.y * 0.46), min(0.007, reach_), fpA) * side * 0.16;
  float cove = abs(abs(v.x) - half_.x * 0.42);
  wall += mix(tintA, accent, 0.4) * ceil_ * span * (stroke(cove, 0.026, fpA) * 0.34 + exp(-cove * 7.0) * 0.07) * (0.6 + 0.8 * light);

  // Rails along the corners and the head of each wall.
  float edge = min(length(abs(v) - half_ + ROUND * 0.293), length(vec2(abs(v.x) - half_.x, v.y - half_.y * 0.2)));
  float rail = stroke(edge, min(0.011, reach_ * 1.3), fpA);
  wall += mix(tintA, vec3(1), 0.2) * rail * (0.3 + 0.9 * light) + tintA * exp(-edge * 9.0) * (0.02 + 0.09 * light);

  // Four ways marked in the floor, one for each lane; a played note runs out along its own.
  float lane = clamp(floor((v.x / half_.x + 0.66) / 0.33), 0.0, 3.0);
  float way = abs(v.x - (lane * 0.33 - 0.495) * half_.x);
  float run = 0.0;
  for (int i = 0; i < 8; i++) {
    vec4 hit = hits[i];
    if (hit.z > 1.6) continue;
    float its = clamp(floor((hit.x - (field.z > 1.0 ? field.x : 0.0)) / (field.z > 1.0 ? field.z : size.x) * 4.0), 0.0, 3.0);
    if (its != lane) continue;
    float d = z - 1.5 - hit.z * 26.0;
    run += exp(-d * d * 0.14) * hit.w * exp(-hit.z * 1.6) * smoothstep(0.0, 0.08, hit.z);
  }
  wall += tintA * floor_ * (stroke(way, min(0.006, reach_), fpA) * (0.1 + 0.12 * light + 0.8 * run) + exp(-way * 14.0) * run * 0.14);

  float fog = exp(-z / (19.0 + 8.0 * drop));
  vec3 col = through ? mix(distant, wall, fog) : distant;

  // Frames, nearest first; the deep ones have a body that hides what is behind it.
  vec3 front = vec3(0);
  float clear = 1.0;
  float first = floor(travel / SPACING) + 1.0;
  for (int k = 0; k < COUNT; k++) {
    vec4 f = frames[k];
    if (through && f.w > z + 0.15) break;
    vec2 w = spin(f.z) * (q * f.w - f.xy);
    float fp = f.w * pixel;
    bool gate = mod(first + float(k), 4.0) < 0.5;
    float d = section(w, half_ * (gate ? 0.9 : 0.975));
    float see = exp(-f.w / 22.0) * smoothstep(0.3, 1.4, f.w) * (1.0 - smoothstep(0.75, 1.0, float(k) / float(COUNT)));
    float glow = carried(f.w);
    float key = sat(0.6 + 0.5 * w.y / half_.y);
    if (gate) {
      float band = smoothstep(-fp, fp, d) * (1.0 - smoothstep(0.17 - fp, 0.17 + fp, d));
      vec3 face = mix(vec3(0.02, 0.032, 0.056), vec3(0.085, 0.115, 0.18), key * sat(1.0 - d * 4.0));
      face = mix(distant, face, exp(-f.w / 22.0));
      front += clear * band * face * smoothstep(0.3, 1.4, f.w);
      clear *= 1.0 - band * 0.94 * smoothstep(0.3, 1.4, f.w);
      vec3 line = mix(accent, tintA, 0.4);
      front += clear * line * (stroke(abs(d), min(0.014, fp * 1.5), fp) * (0.75 + 0.9 * glow) + exp(-abs(d) * 11.0) * (0.05 + 0.12 * glow)) * see;
      front += tintB * stroke(abs(d - 0.17), min(0.007, fp), fp) * 0.3 * see * clear;
      front += tintA * stroke(abs(d - 0.09), min(0.004, fp * 0.8), fp) * step(half_.y * 0.55, abs(w.y)) * 0.35 * see * clear;
    } else {
      vec3 line = mix(tintB, accent, key * 0.6);
      front += clear * line * (stroke(abs(d), min(0.008, fp * 1.2), fp) * (0.22 + 0.34 * key + 0.8 * glow) + exp(-abs(d) * 16.0) * glow * 0.08) * see;
    }
  }
  col = col * clear + front;

  // The far end breathes a little light.
  vec2 end_ = p + offset(45.0) * -focal / 45.0;
  col += mix(tintB, tintA, 0.5) * exp(-dot(end_, end_) * 90.0) * (0.06 + 0.05 * level + 0.09 * drop);

  col *= 1.0 - 0.24 * smoothstep(0.5, 1.3, length(view(uv)));
  color = vec4(col / (1.0 + col * 0.28), 1);
}`;

export default {
  id: 'hyperspace',
  scale: [0.55, 0.8, 1.15],
  bloom: 0.5,
  create(kit) {
    const count = FRAMES[kit.detail];
    const pass = kit.pass(FRAG, {
      COUNT: count, STEPS: [8, 20, 40][kit.detail], HALVE: [4, 5, 7][kit.detail], GROW: ['0.2', '0.09', '0.07'][kit.detail],
    });
    const vanish = new Float32Array(2);
    const base = new Float32Array(4);
    const frames = new Float32Array(count * 4);
    const pulses = new Float32Array(4).fill(-50);
    const weights = new Float32Array(4);
    const more = { res: 900, travel: 0, open_: 1, sway: 1, vanish, base, frames, pulses, weights };
    const at = (s) => [
      more.sway * (2.1 * Math.sin(s * F1) + 0.75 * Math.sin(s * F2 + 1.3)),
      more.sway * 0.8 * Math.sin(s * F3 + 2.0),
    ];
    let stance = -1;
    let speed = 0;
    let flow = null;
    let travel = 0;
    let extra = 0;
    let beat = 0;
    let next = 0;

    return {
      resize(w, h) {
        more.res = h;
      },
      draw(scene) {
        const goal = scene.field.w > 0 ? 1 : 0;
        const ease = 1 - Math.exp(-scene.dt * 2.2);
        stance = stance < 0 ? goal : stance + (goal - stance) * ease;
        // Gathers pace through a build and lets it go, gradually, when the drop opens the hall up.
        const want = CRUISE + 3.4 * scene.build + 0.7 * scene.intensity + 0.7 * scene.drop;
        speed = speed ? speed + (want - speed) * (1 - Math.exp(-scene.dt * 1.3)) : want;
        const moved = flow === null ? 0 : Math.min(Math.max(scene.flow - flow, 0), 0.25);
        flow = scene.flow;
        // Cruising distance follows the music's clock; anything faster is added on top.
        extra += moved * (speed - CRUISE);
        travel = (scene.flow * CRUISE + extra) % PERIOD;

        for (let i = 0; i < 4; i += 1) {
          pulses[i] -= moved * 17;
          if (pulses[i] < -6) weights[i] = 0;
        }
        if (scene.beat > 0.45 && beat <= 0.45 && !scene.calm) {
          pulses[next] = 36;
          weights[next] = 0.35 + 0.65 * scene.beat;
          next = (next + 1) % 4;
        }
        beat = scene.beat;

        const aspect = scene.width / scene.height;
        const wide = Math.min(1, Math.max(0, (aspect - 0.65) / 0.6));
        // In play the end of the hall sits above the lanes.
        vanish[0] = 0.17 * wide * (1 - stance);
        vanish[1] = (0.1 - 0.045 * wide) * (1 - stance) + 0.335 * stance;
        // Bends are gentler on a narrow screen and in play, so the far end stays where it was put.
        more.sway = (0.35 + 0.65 * wide) * (1 - 0.35 * stance);

        const here = at(travel);
        const ahead = at(travel + 0.5);
        const behind = at(travel - 0.5);
        base[0] = here[0];
        base[1] = here[1];
        base[2] = ahead[0] - behind[0];
        base[3] = ahead[1] - behind[1];
        const first = Math.floor(travel / SPACING) + 1;
        for (let k = 0; k < count; k += 1) {
          const z = (first + k) * SPACING - travel;
          const p = at(travel + z);
          frames[k * 4] = p[0] - base[0] - base[2] * z;
          frames[k * 4 + 1] = p[1] - base[1] - base[3] * z;
          frames[k * 4 + 2] = 0.16 * Math.sin((travel + z) * F4);
          frames[k * 4 + 3] = z;
        }
        more.travel = travel;
        more.open_ = 1 + 0.13 * scene.drop - 0.06 * scene.build;
        pass.draw(scene, more);
      },
    };
  },
};
