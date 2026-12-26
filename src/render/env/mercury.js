// A body of liquid metal hanging over a still pool of itself, lit as a product would be in a dark
// studio: a few long soft boxes and a horizon, coloured by the piece. Metal is only what it
// reflects, so most of the work is in the studio and in letting the metal see itself.
const COUNT = 7;
const FLOOR = -1.25;

const FRAG = `
uniform float res, zoom, swell;
uniform vec2 centre;
uniform vec4 blob[${COUNT}];

const float FLOOR = ${FLOOR.toFixed(2)};

// A cubic join keeps curvature continuous; on a mirror, anything less shows as a kink in the light.
float join(float a, float b, float k) {
  float h = max(k - abs(a - b), 0.0) / k;
  return min(a, b) - h * h * h * k / 6.0;
}

float body(vec3 p) {
  float d = length(p - blob[0].xyz) - blob[0].w;
  for (int i = 1; i < ${COUNT}; i++) d = join(d, length(p - blob[i].xyz) - blob[i].w, 0.68);
  // Slow surface swell, and the fine standing ripple a held tension raises.
  float t = flow * 0.55;
  vec3 q = p * 2.1;
  d += swell * sin(q.x + 1.3 * sin(q.y * 0.7 + t) + t) * sin(q.y * 1.1 - t * 0.8) * sin(q.z + sin(q.x * 0.6 - t * 0.5));
  d += build * 0.0085 * sin((p.y + 0.25 * sin(p.x * 2.0 + t)) * 17.0 - flow * 3.2) * smoothstep(FLOOR, FLOOR + 0.6, p.y);
  return d;
}

// The pool belongs to the same liquid, so whatever comes near it draws up a neck.
float scene(vec3 p) {
  return join(body(p), p.y - FLOOR, 0.46);
}

// Where a ray can meet metal at all: the span of the generous spheres around each drop.
vec2 span(vec3 ro, vec3 rd) {
  vec2 s = vec2(1e4, -1e4);
  for (int i = 0; i < ${COUNT}; i++) {
    vec3 o = ro - blob[i].xyz;
    float r = blob[i].w + 0.34;
    float b = dot(o, rd);
    float h = b * b - dot(o, o) + r * r;
    if (h <= 0.0) continue;
    h = sqrt(h);
    s = vec2(min(s.x, -b - h), max(s.y, -b + h));
  }
  return s;
}

vec3 normal(vec3 p, float e) {
  const vec2 k = vec2(1, -1);
  return normalize(k.xyy * scene(p + k.xyy * e) + k.yyx * scene(p + k.yyx * e) + k.yxy * scene(p + k.yxy * e) + k.xxx * scene(p + k.xxx * e));
}

// A soft rounded rectangle of light facing the origin from direction l.
float lamp(vec3 d, vec3 l, vec2 half_, float soft) {
  float face = dot(d, l);
  if (face <= 0.05) return 0.0;
  vec3 side = normalize(cross(l, vec3(0, 1, 0)));
  vec3 up = cross(side, l);
  vec2 q = vec2(dot(d, side), dot(d, up)) / face;
  float round_ = min(half_.x, half_.y) * 0.9;
  float edge = length(max(abs(q) - half_ + round_, 0.0)) - round_;
  // Brighter towards its middle, as a diffused lamp is.
  vec2 k = q / half_;
  return (1.0 - smoothstep(-soft, soft, edge)) * (1.0 - 0.34 * min(dot(k, k), 1.0));
}

vec3 studio(vec3 d) {
  float below = 1.0;
  if (d.y < 0.0) {
    below = mix(1.0, 0.45, smoothstep(0.0, 0.08, -d.y));
    d.y = -d.y;
  }
  d.xz = spin(0.16 * sin(flow * 0.11)) * d.xz;
  float warm = 0.5 + 0.5 * d.x;
  vec3 silver = mix(accent, vec3(0.86, 0.89, 0.95), 0.5);
  vec3 key = mix(tintB, tintA, warm);
  // A lit horizon, a dark waist and a broad pale ceiling: the banding that makes metal look like metal.
  vec3 c = vec3(0.012, 0.017, 0.03);
  float rise = 0.1 + 0.015 * sin(d.x * 3.0 + flow * 0.3);
  c += key * (exp(-pow((d.y - rise) / 0.085, 2.0)) * 0.46 + exp(-d.y * 4.5) * 0.06);
  float lean = d.y + 0.14 * d.x * sin(flow * 0.07) + 0.07 * d.z;
  c += silver * smoothstep(0.4, 0.96, lean) * 0.55;
  c += key * exp(-pow((lean - 0.47) / 0.07, 2.0)) * 0.14;
  // A wide pale wall behind the camera, cut by one dark band, so what faces us is silver and not black.
  float front = smoothstep(-0.55, 0.75, d.z + 0.22 * d.x);
  float waist = exp(-pow((d.y - 0.2 - 0.09 * sin(d.x * 2.4 + flow * 0.21)) / 0.11, 2.0));
  c += silver * front * (0.4 + 0.45 * smoothstep(0.0, 0.75, d.y) - 0.24 * smoothstep(0.0, 1.0, d.x)) * (1.0 - 0.9 * waist);
  // The long box overhead, two tall strips at the sides and one low behind.
  float roll = 0.05 * sin(flow * 0.17);
  c += silver * lamp(d, normalize(vec3(-0.25, 0.86 + roll, 0.45)), vec2(1.1, 0.19), 0.06) * 2.2;
  c += mix(tintA, silver, 0.25) * lamp(d, normalize(vec3(-0.93, 0.3, 0.2 + roll)), vec2(0.1, 0.6), 0.045) * 2.1;
  c += tintB * lamp(d, normalize(vec3(0.95, 0.22 - roll, -0.1)), vec2(0.17, 0.72), 0.08) * 1.5;
  c += mix(tintA, accent, 0.5) * lamp(d, normalize(vec3(0.3, 0.36, -0.89)), vec2(0.9, 0.06), 0.035) * 1.5;
  c += tintB * lamp(d, normalize(vec3(0.45, 0.5, 0.74)), vec2(0.07, 0.3), 0.045) * 1.0;
  return c * below * (0.92 + 0.16 * level + 0.3 * drop);
}

// Height of the pool's small waves: a slow swell from under the body, and rings from played notes.
float waves(vec2 at, vec3 eye) {
  float r = length(at - blob[0].xz);
  float h = 0.0048 * (1.0 + bass) * sin(r * 6.0 - flow * 1.7) * exp(-r * 0.42) * smoothstep(0.1, 0.9, r);
  h += 0.0026 * sin(at.x * 1.7 + at.y * 2.3 + flow * 0.6) + 0.002 * sin(at.x * -3.1 + at.y * 1.9 - flow * 0.45);
  for (int i = 0; i < 8; i++) {
    vec4 hit = hits[i];
    if (hit.z > 2.2) continue;
    vec2 s = seen(hit.xy) - centre;
    vec2 drop_ = vec2(s.x * 3.6, 1.6 - 0.9 * sat(-s.y * 2.0));
    float d = length(at - drop_);
    float front = d - hit.z * 1.5;
    h += 0.016 * hit.w * sin(front * 16.0) * exp(-front * front * 9.0) * exp(-hit.z * 1.8) * smoothstep(0.0, 0.1, hit.z);
  }
  return h;
}

vec3 metal(vec3 p, vec3 n, vec3 rd, bool pool) {
  // Right at the outline a normal can tip past the eye; lean it back, and hold the light there down,
  // or the last pixel of every edge glints and reads as a dotted wire.
  float graze = smoothstep(0.03, 0.42, -dot(n, rd));
  n = normalize(n - rd * max(0.2 + dot(n, rd), 0.0));
  vec3 r = reflect(rd, n);
  vec3 f0 = mix(vec3(0.78, 0.8, 0.85), mix(tintA, tintB, 0.5), 0.14);
  float facing = sat(-dot(n, rd));
  vec3 f = f0 + (1.0 - f0) * pow(1.0 - facing, 5.0);
  vec3 seenThere = vec3(0);
  float mixed = 0.0;
#if DETAIL > 0
  // Does the reflection find more metal?
  vec2 reachable = span(p, r);
  float t = max(0.06, reachable.x);
  // The pool looks up at the whole body from further off, so it is given longer to find it.
  int tries = pool ? BOUNCE + BOUNCE / 2 : BOUNCE;
  for (int i = 0; i < tries; i++) {
    if (t > reachable.y) break;
    vec3 q = p + n * 0.012 + r * t;
    float d = body(q);
    if (d < 0.004) {
      // Settle onto the surface, or the steps show as stripes in the reflection.
      q += r * d;
      q += r * body(q);
      const vec2 k = vec2(1, -1);
      vec3 m = normalize(k.xyy * body(q + k.xyy * 0.004) + k.yyx * body(q + k.yyx * 0.004) + k.yxy * body(q + k.yxy * 0.004) + k.xxx * body(q + k.xxx * 0.004));
      seenThere = studio(reflect(r, m)) * f0 * 0.82;
      // Only what is close: distant drops would read as pinholes in the surface.
      mixed = pool ? 1.0 : 1.0 - smoothstep(0.3, 0.75, t);
      break;
    }
    t += max(d * 0.9, 0.005);
  }
#endif
  vec3 c = mix(studio(r), seenThere, mixed);
  // Creases where drops join, and the pool in the shade of what hangs over it.
  float open_ = sat(0.35 + 0.65 * body(p + n * 0.22) / 0.22);
  if (pool) open_ = mix(0.3, 1.0, smoothstep(-0.15, 0.85, body(p + vec3(0, 0.35, 0))));
  return c * f * mix(0.45, 1.0, open_) * mix(pool ? 1.0 : 0.42, 1.0, graze);
}

void main() {
  vec2 q = view(uv) - centre;
  vec3 ro = vec3(0.0, 1.22, 5.3);
  vec3 ahead = normalize(vec3(0.0, -0.06, 0.0) - ro);
  vec3 right = normalize(cross(ahead, vec3(0, 1, 0)));
  vec3 up = cross(right, ahead);
  vec3 rd = normalize(ahead * zoom + right * q.x + up * q.y);
  float pixel = 1.0 / (zoom * res);

  // The dark room behind.
  float rise = rd.y;
  vec3 room = mix(vec3(0.04, 0.059, 0.094), vec3(0.018, 0.027, 0.047), smoothstep(0.0, 0.5, rise));
  room += mix(tintB, tintA, sat(0.5 + rd.x)) * exp(-pow((rise - 0.012) / 0.06, 2.0)) * (0.045 + 0.03 * level + 0.05 * drop);
  float aura = length(q * vec2(0.85, 1.0));
  room += mix(tintA, tintB, sat(0.5 - q.y)) * exp(-aura * aura * 9.0) * 0.035;

  float flat_ = rd.y < -1e-3 ? (FLOOR - ro.y) / rd.y : 1e4;

  vec2 within = span(ro, rd);
  float t = 0.0, hit = -1.0, near = 1e4, nearT = 0.0;
  if (within.y > 0.0) {
    float to = min(within.y, flat_ + 0.3);
    t = max(within.x, 0.0);
    float last = 1e4, lastT = t;
    for (int i = 0; i < STEPS; i++) {
      if (t > to) break;
      vec3 p = ro + rd * t;
      float d = scene(p);
      if (d < pixel * t * 0.35) { hit = t; break; }
      // Where the ray was closest and drew away again it passed an edge, which is softened below.
      if (d > last && last / lastT < near && (ro + rd * lastT).y > FLOOR + 0.12) { near = last / lastT; nearT = lastT; }
      last = d;
      lastT = t;
      t += d * 0.9;
    }
    // A ray that ran out of steps while skimming is still on an edge.
    if (hit < 0.0 && last / lastT < near && (ro + rd * lastT).y > FLOOR + 0.12) { near = last / lastT; nearT = lastT; }
  }

  vec3 col = room;
  float depth = -1.0;
  if (hit > 0.0) depth = hit;
  else if (flat_ < 40.0) depth = flat_;

  if (depth > 0.0) {
    vec3 p = ro + rd * depth;
    vec3 n;
    bool pool = p.y < FLOOR + 0.035;
    if (pool) {
      float e = 0.015 + depth * pixel;
      float h = waves(p.xz, ro);
      vec2 slope = vec2(waves(p.xz + vec2(e, 0), ro) - h, waves(p.xz + vec2(0, e), ro) - h) / e;
      vec3 flatN = normalize(vec3(-slope.x, 1.0, -slope.y));
      // Where a neck rises out of it, take the shape's own normal.
      float close_ = body(p);
      n = close_ < 0.6 ? normalize(mix(normal(p, 0.004), flatN, smoothstep(0.3, 0.6, close_))) : flatN;
    } else {
      // Sampled a pixel and a half wide, so a crease finer than that cannot sparkle.
      n = normal(p, max(0.004, depth * pixel * 1.5));
    }
    vec3 lit = metal(p, n, rd, pool);
    if (pool) {
      // The far pool sinks into the room.
      float far_ = smoothstep(5.5, 17.0, depth);
      // Its mirror image fades with depth below the surface, as a real dark pool does.
      lit = mix(lit * mix(0.68, 0.3, smoothstep(0.22, 0.55, -rd.y)), room, far_);
    }
    col = lit;
  }

  // Outline: blend the body over what lies behind by how nearly the ray touched it.
  if (near < pixel * 1.3) {
    vec3 p = ro + rd * nearT;
    vec3 n = normal(p, max(0.004, nearT * pixel));
    // Fresnel would draw a bright wire along the very edge; hold it back there.
    col = mix(col, metal(p, n, rd, false) * 0.7, 1.0 - smoothstep(0.0, 1.3, near / pixel));
  }

  col = shoulder(col * 0.96);
  col *= 1.0 - 0.3 * smoothstep(0.4, 1.3, length(view(uv) - centre * 0.5));
  color = vec4(col, 1);
}`;

// Radius, orbit radius, height, speed and phase of each drop that circles the mass.
const DROPS = [
  [0.42, 1.08, 0.45, 0.21, 0.4],
  [0.33, 1.3, 0.6, -0.17, 2.3],
  [0.24, 1.55, 0.65, 0.29, 4.1],
  [0.17, 1.8, 0.85, -0.24, 1.2],
  [0.11, 2.05, 0.6, 0.33, 5.2],
];

export default {
  id: 'mercury',
  scale: [0.42, 0.6, 0.85],
  bloom: 0.3,
  create(kit) {
    const pass = kit.pass(FRAG, { STEPS: [22, 34, 56][kit.detail], BOUNCE: [0, 10, 18][kit.detail] });
    const blob = new Float32Array(COUNT * 4);
    const centre = new Float32Array(2);
    const more = { res: 600, zoom: 2, swell: 0.04, centre, blob };
    let stance = -1;
    let gather = -1;
    const put = (i, x, y, z, r) => {
      blob[i * 4] = x;
      blob[i * 4 + 1] = y;
      blob[i * 4 + 2] = z;
      blob[i * 4 + 3] = r;
    };
    return {
      resize(w, h) {
        more.res = h;
      },
      draw(scene) {
        const goal = scene.field.w > 0 ? 1 : 0;
        const opening = Math.min(scene.act, 1);
        const closing = Math.max(0, scene.act - 2);
        const spread = 0.72 + 0.28 * opening - 0.2 * closing + 0.3 * scene.drop - 0.12 * scene.build + 0.06 * scene.intensity;
        const ease = 1 - Math.exp(-scene.dt * 2.2);
        stance = stance < 0 ? goal : stance + (goal - stance) * ease;
        gather = gather < 0 ? spread : gather + (spread - gather) * (1 - Math.exp(-scene.dt * 1.6));

        const aspect = scene.width / scene.height;
        const wide = Math.min(1, Math.max(0, (aspect - 0.65) / 0.6));
        const homeX = wide * Math.min(aspect * 0.5 - 0.52, 0.28);
        const homeY = 0.1 - 0.035 * wide;
        const asideX = wide * (aspect * 0.5 - 0.25);
        const asideY = 0.25 - 0.13 * wide;
        centre[0] = homeX + (asideX - homeX) * stance;
        centre[1] = homeY + (asideY - homeY) * stance;
        // Zoom is the focal length in screen heights: smaller on a phone and when stood aside.
        more.zoom = (0.72 + 0.93 * wide) * (1 - 0.24 * stance);
        more.swell = 0.032 + 0.026 * scene.bass + 0.012 * scene.level;

        const t = scene.flow;
        put(0, 0.1 * Math.sin(t * 0.19), 0.1 + 0.1 * Math.sin(t * 0.27), 0.08 * Math.cos(t * 0.23), 0.72 - 0.08 * scene.drop + 0.035 * scene.bass);
        for (let i = 0; i < DROPS.length; i += 1) {
          const [r, orbit, height, speed, phase] = DROPS[i];
          const a = t * speed + phase;
          const out = orbit * gather * (0.86 + 0.14 * Math.sin(t * 0.13 + phase * 2));
          put(i + 1, Math.cos(a) * out, Math.sin(a * 1.37 + phase) * height * gather + 0.08, Math.sin(a) * out * 0.6, r);
        }
        // One drop keeps falling to the pool and lifting out of it again.
        const fall = 0.5 + 0.5 * Math.cos(t * 0.31);
        put(COUNT - 1, -0.75 * gather + 0.25 * Math.sin(t * 0.17), FLOOR + 0.04 + 1.05 * fall, 0.42, 0.2 + 0.05 * (1 - fall));
        pass.draw(scene, more);
      },
    };
  },
};
