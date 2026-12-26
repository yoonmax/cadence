// Cut glass standing in the dark, one white beam through the largest piece. The solids are exact
// convex shapes (a ray meets each face plane in closed form), so facets and cut edges stay sharp,
// and each colour channel is bent by its own amount on the way in and on the way out.

// Face planes of each piece in its own space: [nx, ny, nz, distance].
function facets() {
  const unit = (x, y, z, d) => {
    const l = Math.hypot(x, y, z);
    return [x / l, y / l, z / l, d];
  };
  // A six-sided crystal pointed at both ends.
  const crystal = [];
  for (let k = 0; k < 6; k += 1) {
    const a = (k * Math.PI) / 3;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    crystal.push([c, 0, s, 0.55], [0.6 * c, 0.8, 0.6 * s, 0.8 * 1.3], [0.6 * c, -0.8, 0.6 * s, 0.8 * 1.05]);
  }
  const wedge = [[0, -1, 0, 0.85], [0, 1, 0, 0.85]];
  for (let k = 0; k < 3; k += 1) {
    const a = (k * Math.PI * 2) / 3 + Math.PI / 2;
    wedge.push([Math.cos(a), 0, Math.sin(a), 0.42]);
  }
  const shard = [unit(1, 1, 1, 0.42), unit(1, -1, -1, 0.42), unit(-1, 1, -1, 0.42), unit(-1, -1, 1, 0.42)];
  const gem = [];
  for (let k = 0; k < 8; k += 1) gem.push(unit(k & 1 ? 1 : -1, k & 2 ? 0.8 : -0.8, k & 4 ? 1 : -1, 0.6));
  return [crystal, wedge, shard, gem];
}

const PIECES = facets();
const STARTS = PIECES.map((_, i) => PIECES.slice(0, i).reduce((n, p) => n + p.length, 0));
const TOTAL = PIECES.reduce((n, p) => n + p.length, 0);
const RADII = [1.38, 1.14, 1.3, 1.1];
const GLINTS = 8;

const FRAG = `
uniform float res, stance, spread;
uniform vec4 planes[${TOTAL}];
uniform vec4 ball[4];
uniform vec4 glint[${GLINTS}];
uniform vec4 beam, leave;   // beam: start and entry. leave: exit point and direction of the fan.

const int START[4] = int[4](${STARTS.join(', ')});
const int SIZE[4] = int[4](${PIECES.map((p) => p.length).join(', ')});
const float EYE = 6.0;

struct Cut { float near; float far; int face; int back; };

Cut slice(int s, vec3 ro, vec3 rd) {
  Cut c = Cut(-1e4, 1e4, -1, -1);
  int last = START[s] + SIZE[s];
  for (int i = START[s]; i < last; i++) {
    vec4 f = planes[i];
    float facing = dot(f.xyz, rd);
    float room = f.w - dot(f.xyz, ro);
    if (abs(facing) < 1e-5) { if (room < 0.0) return Cut(1e4, -1e4, -1, -1); continue; }
    float t = room / facing;
    if (facing < 0.0) { if (t > c.near) { c.near = t; c.face = i; } }
    else if (t < c.far) { c.far = t; c.back = i; }
  }
  return c;
}

// Where a ray inside leaves, and through which face.
float out_(int s, vec3 p, vec3 rd, out int face) {
  float best = 1e4;
  face = START[s];
  int last = START[s] + SIZE[s];
  for (int i = START[s]; i < last; i++) {
    vec4 f = planes[i];
    float facing = dot(f.xyz, rd);
    if (facing <= 1e-5) continue;
    float t = (f.w - dot(f.xyz, p)) / facing;
    if (t < best) { best = t; face = i; }
  }
  return best;
}

// Distance across a face to its nearest cut edge.
float toEdge(int s, int face, vec3 p) {
  float best = 1e4;
  vec3 n = planes[face].xyz;
  int last = START[s] + SIZE[s];
  for (int i = START[s]; i < last; i++) {
    if (i == face) continue;
    vec4 f = planes[i];
    float lean = dot(f.xyz, n);
    best = min(best, (f.w - dot(f.xyz, p)) / sqrt(max(1.0 - lean * lean, 0.02)));
  }
  return max(best, 0.0);
}

// A soft strip of light: thin in one direction, long in the other.
float strip(vec3 d, vec3 axis, vec3 along, float thin, float long_) {
  float face = smoothstep(-0.1, 0.5, dot(d, axis));
  vec3 side = cross(axis, along);
  float a = dot(d, side), b = dot(d, along);
  return face * exp(-a * a / (thin * thin)) * exp(-b * b * b * b / (long_ * long_ * long_ * long_));
}

// What the glass sees: a dark studio with hard-edged panels and thin strip lamps. The contrast is the
// point, since each facet shows a different slice of it.
vec3 room(vec3 d) {
  d.xz = spin(flow * 0.045) * d.xz;
  d.yz = spin(0.2 * sin(flow * 0.07)) * d.yz;
  vec3 c = mix(vec3(0.008, 0.012, 0.022), vec3(0.04, 0.058, 0.098), smoothstep(-0.5, 0.9, d.y));
  c += tintB * pow(max(dot(d, vec3(-0.6, -0.5, -0.62)), 0.0), 3.0) * 0.24;
  c += tintA * pow(max(dot(d, vec3(0.7, 0.1, 0.7)), 0.0), 4.0) * 0.18;
  c += vec3(1.0) * strip(d, vec3(0.53, 0.66, -0.53), vec3(0.76, -0.24, 0.6), 0.06, 0.75) * 2.3;
  c += tintA * strip(d, vec3(-0.8, 0.2, -0.57), vec3(0.0, 1.0, 0.0), 0.075, 0.8) * 1.7;
  c += tintB * strip(d, vec3(0.2, -0.75, 0.63), vec3(1.0, 0.0, 0.0), 0.11, 0.7) * 1.3;
  c += accent * strip(d, vec3(-0.25, 0.55, 0.8), vec3(0.87, 0.4, 0.0), 0.03, 0.6) * 2.2;
  c += tintA * strip(d, vec3(0.95, -0.2, -0.24), vec3(0.0, 0.9, 0.44), 0.04, 0.55) * 1.4;
  c += accent * strip(d, vec3(0.0, 0.1, -1.0), vec3(0.55, 0.83, 0.0), 0.02, 0.5) * 1.3;
  // Broad diffusers behind, so most facets carry a gradient rather than a flat tone.
  c += mix(tintA, accent, 0.4) * strip(d, vec3(-0.45, 0.35, -0.82), vec3(0.88, 0.2, -0.4), 0.3, 0.6) * 0.42;
  c += tintB * strip(d, vec3(0.75, -0.45, -0.48), vec3(0.4, 0.89, -0.2), 0.24, 0.65) * 0.42;
  c += accent * strip(d, vec3(0.1, 0.9, -0.42), vec3(1.0, 0.0, 0.24), 0.2, 0.5) * 0.55;
  float slats = smoothstep(0.55, 0.9, sin(d.y * 14.0 + d.x * 6.0 + 0.8));
  c += mix(tintA, tintB, sat(0.5 + d.x)) * slats * smoothstep(0.55, -0.6, d.z + d.x * 0.5) * 0.2;
  return c * (0.86 + 0.3 * level + 0.2 * drop);
}

// The colour and strength of a cut edge at p. Light runs along the cuts unevenly, so they read as
// ground glass and not as a wire frame.
vec3 ridge(vec3 n, vec3 p, int piece, float fresnel) {
  float key = sat(0.25 + 0.75 * dot(n, normalize(vec3(-0.5, 0.65, 0.57))) + 0.3 * fresnel);
  float run = 0.5 + 0.5 * sin(dot(p, vec3(2.3, 3.1, 1.7)) - flow * 0.8 + float(piece) * 2.0);
  vec3 tone = mix(mix(tintA, tintB, sat(0.5 - p.y * 0.7)), vec3(1), 0.45);
  float dim = piece == 0 ? 1.2 : 0.42 + 0.22 * sat(act - 0.5);
  return tone * (0.07 + 0.3 * key + 0.62 * run * run * run) * (0.85 + 0.3 * combo + 0.3 * bass) * dim;
}

vec3 spectrum(float t) {
  vec3 c = mix(vec3(0.93, 0.52, 0.55), vec3(0.96, 0.76, 0.5), smoothstep(0.0, 0.28, t));
  c = mix(c, vec3(0.7, 0.9, 0.7), smoothstep(0.22, 0.52, t));
  c = mix(c, vec3(0.52, 0.78, 0.98), smoothstep(0.46, 0.76, t));
  c = mix(c, vec3(0.68, 0.54, 0.95), smoothstep(0.72, 1.0, t));
  return mix(c, mix(tintA, tintB, t), 0.3);
}

vec2 alongSegment(vec2 p, vec2 a, vec2 b) {
  vec2 ab = b - a;
  float h = sat(dot(p - a, ab) / dot(ab, ab));
  return vec2(length(p - a - ab * h), h);
}

// The beam and the light it breaks into, drawn flat over the room.
vec3 light(vec2 p, float px) {
  vec3 col = vec3(0);
  float gain = 0.75 + 0.45 * build + 0.35 * drop + 0.2 * level;
  vec2 s = alongSegment(p, beam.xy, beam.zw);
  float core = exp(-pow(s.x / (px * 1.25), 2.0)) * 0.85 + exp(-s.x / (px * 7.0)) * 0.11;
  col += mix(vec3(1), accent, 0.35) * core * gain * (0.3 + 0.7 * s.y);
  vec2 inside = alongSegment(p, beam.zw, leave.xy);
  col += accent * exp(-pow(inside.x / (px * 1.6), 2.0)) * 0.24 * gain;

  vec2 d = p - leave.xy;
  float r = length(d);
  vec2 axis = leave.zw;
  float a = atan(axis.x * d.y - axis.y * d.x, dot(axis, d));
  float soft = 0.014 + px * 2.0 / max(r, 0.02);
  float inFan = smoothstep(-spread - soft, -spread + soft * 2.0, a) * (1.0 - smoothstep(spread - soft * 2.0, spread + soft, a));
  if (inFan > 0.0 && dot(axis, d) > 0.0) {
    float t = sat(a / spread * 0.5 + 0.5);
    // Faint filaments run out along the fan, as they do in a real caustic.
    float fine = noise(vec2(a / spread * 7.0, r * 2.2 - flow * 0.16)) * 0.65 + noise(vec2(a / spread * 17.0 + 9.0, r * 3.6 - flow * 0.27)) * 0.35;
    float threads = mix(1.0, 0.3 + 1.45 * fine, smoothstep(0.05, 0.3, r));
    float fall = smoothstep(0.004, 0.06, r) / (1.0 + r * r * 2.2);
    float middle = 1.0 - 0.45 * pow(abs(t * 2.0 - 1.0), 2.0);
    col += spectrum(1.0 - t) * inFan * fall * threads * middle * 0.95 * gain;
  }
  return col;
}

void main() {
  vec2 p = view(uv);
  float px = 1.0 / res;
  vec3 rd = normalize(vec3(p * 3.0, -EYE));
  vec3 ro = vec3(0, 0, EYE);

  // The room: near black, with a low pool of colour behind the large piece.
  vec3 col = mix(vec3(0.024, 0.036, 0.062), vec3(0.05, 0.07, 0.112), smoothstep(-0.5, 0.6, uv.y - 0.5 + 0.1 * (uv.x - 0.5)));
  vec2 g = p - (beam.zw + leave.xy) * 0.5;
  col += mix(tintB, tintA, sat(0.5 + g.y * 2.0)) * exp(-dot(g, g) * 11.0) * (0.05 + 0.025 * bass + 0.04 * drop);
  col += light(p, px);

  // Nearest of the pieces along this ray, and how close a miss was to the outline of one.
  int piece = -1, face = -1;
  float best = 1e4, graze = 0.0;
  vec3 grazeLight = vec3(0);
  for (int s = 0; s < SHOWN; s++) {
    vec3 oc = ro - ball[s].xyz;
    float b = dot(oc, rd);
    if (b * b - dot(oc, oc) + ball[s].w * ball[s].w < 0.0) continue;
    Cut c = slice(s, ro, rd);
    float pw = -b * 3.0 * px / EYE;
    if (c.near < c.far) {
      if (c.near < best) { best = c.near; piece = s; face = c.face; }
    } else if (c.face >= 0 && c.back >= 0) {
      // How far outside the outline this ray passed, to finish the edge off softly.
      float a = -dot(planes[c.face].xyz, rd), k = dot(planes[c.back].xyz, rd);
      float gap = (c.near - c.far) * a * k / max(a + k, 1e-4);
      float near_ = exp(-pow(gap / (pw * 1.35), 2.0));
      if (near_ > graze && near_ > 0.004) {
        // Past a corner the two planes still nearly meet; the others say how far out this really is.
        vec3 q = ro + rd * ((a * c.near + k * c.far) / max(a + k, 1e-4));
        for (int i = START[s]; i < START[s] + SIZE[s]; i++) gap = max(gap, dot(planes[i].xyz, q) - planes[i].w);
        near_ = exp(-pow(gap / (pw * 1.35), 2.0));
      }
      if (near_ > graze) {
        graze = near_;
        grazeLight = ridge(planes[c.face].xyz, ro + rd * c.near, s, 0.5);
      }
    }
  }

  if (piece >= 0) {
    vec3 p1 = ro + rd * best;
    vec3 n1 = planes[face].xyz;
    float facing = max(-dot(n1, rd), 0.0);
    float fresnel = 0.04 + 0.96 * pow(1.0 - facing, 4.0);
    float pw = best * 3.0 * px / EYE / max(facing, 0.25);

    vec3 through = vec3(0);
    vec3 ghost = vec3(0);
    float inner = 0.0, thick = 0.0;
    for (int ch = 0; ch < 3; ch++) {
      float ior = 1.6 + float(ch) * 0.038;
      vec3 r = refract(rd, n1, 1.0 / ior);
      int f2;
      float t = out_(piece, p1, r, f2);
      vec3 q = p1 + r * t;
      vec3 away = refract(r, -planes[f2].xyz, ior);
      float keep = 1.0;
      if (ch == 1) {
        thick = t;
        inner = toEdge(piece, f2, q);
#if DETAIL > 0
        // Part of the light turns back at the far face: a second, fainter picture inside the first.
        vec3 back = reflect(r, planes[f2].xyz);
        int f3;
        vec3 q3 = q + back * out_(piece, q, back, f3);
        vec3 gone = refract(back, -planes[f3].xyz, ior);
        ghost = room(dot(gone, gone) < 0.5 ? reflect(back, planes[f3].xyz) : gone);
        inner = min(inner, toEdge(piece, f3, q3));
#endif
      }
#if DETAIL > 0
      if (dot(away, away) < 0.5) {
        // Trapped: off the back face once more and out where it can.
        r = reflect(r, planes[f2].xyz);
        t = out_(piece, q, r, f2);
        q += r * t;
        away = refract(r, -planes[f2].xyz, ior);
        keep = 0.85;
        if (ch == 1) inner = min(inner, toEdge(piece, f2, q));
      }
#endif
      if (dot(away, away) < 0.5) away = reflect(r, planes[f2].xyz);
      through[ch] = room(away)[ch] * keep;
    }
    // Dispersion kept to a tint at the margins rather than a primary colour.
    through = mix(vec3(luma(through)), through, 0.4);
    through /= 1.0 + through * 1.05;
    ghost /= 1.0 + ghost * 0.55;
    vec3 body = mix(vec3(1), mix(tintA, tintB, sat(p1.y * 0.6 + 0.5)), sat(0.25 + thick * 0.3));
    vec3 glass = (through * body + ghost * body * 0.38) * (1.0 - fresnel) + room(reflect(rd, n1)) * (fresnel * 1.4 + 0.02);
    glass += mix(tintA, tintB, sat(0.5 - n1.y)) * 0.02 * (0.5 + n1.x * 0.5);
    // Each face has its own faint polish, so neighbours never merge.
    glass += accent * 0.022 * sat(dot(n1, vec3(-0.35, 0.75, 0.56)));

    float dim = piece == 0 ? 1.2 : 0.42 + 0.22 * sat(act - 0.5);
    if (piece == 0) {
      // Where the beam crosses inside, the body of the glass takes up a little of it.
      vec2 s = alongSegment(p, beam.zw, leave.xy);
      glass += mix(tintA, accent, 0.5) * exp(-s.x * 26.0) * (0.06 + 0.05 * build + 0.07 * drop) * (0.4 + 0.6 * s.y);
    }
    // What showed behind still shows a little through the glass.
    col = col * 0.1 + glass * dim;

    float e = toEdge(piece, face, p1);
    float cut = exp(-pow(e / (pw * 1.35), 2.0));
    float sheen = exp(-e / (pw * 7.0));
    vec3 edge = ridge(n1, p1, piece, fresnel);
    col += edge * (cut + sheen * 0.06);
#if DETAIL > 0
    col += mix(mix(tintA, tintB, sat(0.5 - p1.y * 0.7)), vec3(1), 0.45) * exp(-pow(inner / (pw * 1.6), 2.0)) * 0.11 * dim;
#endif
  }
  // Outline pixels just outside a piece, in front of whatever is there.
  if (graze > 0.004 && piece < 0) col += grazeLight * graze;

  // Glints where light gathers at a corner: a small hot point and a short level flare.
  for (int i = 0; i < ${GLINTS}; i++) {
    vec4 q = glint[i];
    if (q.z <= 0.003) continue;
    vec2 d = p - q.xy;
    float dot_ = exp(-dot(d, d) / (px * px * 7.0)) + exp(-length(d) / (px * 9.0)) * 0.2;
    float flare = exp(-pow(d.y / (px * 0.9), 2.0)) * exp(-abs(d.x) / (0.018 + 0.02 * q.z));
    col += mix(accent, spectrum(q.w), 0.35) * (dot_ + flare * 0.55) * q.z;
  }

  col *= 1.0 - 0.3 * smoothstep(0.35, 1.15, length(p));
  color = vec4(col / (1.0 + col * 0.3), 1);
}`;

const HERO_POINTS = [[0, 1.3, 0], [0, -1.05, 0]];
for (let k = 0; k < 6; k += 1) {
  const a = (k * Math.PI) / 3 + Math.PI / 6;
  HERO_POINTS.push([0.635 * Math.cos(a), 0.89, 0.635 * Math.sin(a)]);
}

// Per piece: size, spin rate, tip and lean; then places as [x, y, depth] in screen heights.
const POSE = [
  { size: 0.66, turn: 0.085, tip: 0.3, lean: -0.3 },
  { size: 0.34, turn: -0.07, tip: 0.9, lean: 0.5 },
  { size: 0.34, turn: 0.105, tip: 0.35, lean: 0.9 },
  { size: 0.3, turn: -0.12, tip: 0.6, lean: 0.2 },
];

export default {
  id: 'prism',
  scale: [0.55, 0.8, 1.1],
  bloom: 0.45,
  create(kit) {
    const shown = [2, 3, 4][kit.detail];
    const pass = kit.pass(FRAG, { SHOWN: shown });
    const planes = new Float32Array(TOTAL * 4);
    const ball = new Float32Array(16);
    const glint = new Float32Array(GLINTS * 4);
    const beam = new Float32Array(4);
    const leave = new Float32Array(4);
    const more = { res: 900, stance: 0, spread: 0.2, planes, ball, glint, beam, leave };
    const m = new Float32Array(9);
    const at = new Float32Array(3);
    const places = new Float32Array(12);
    let stance = -1;

    // Rotation: spin about the vertical, then tip towards the viewer, then lean on screen.
    const rotation = (yaw, pitch, roll) => {
      const [cy, sy, cp, sp, cr, sr] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch), Math.cos(roll), Math.sin(roll)];
      const ax = cy;
      const az = -sy;
      const bx = sp * sy;
      const bz = sp * cy;
      const cx = cp * sy;
      const cz = cp * cy;
      m[0] = cr * ax - sr * bx; m[1] = cr * 0 - sr * cp; m[2] = cr * az - sr * bz;
      m[3] = sr * ax + cr * bx; m[4] = sr * 0 + cr * cp; m[5] = sr * az + cr * bz;
      m[6] = cx; m[7] = -sp; m[8] = cz;
    };
    const turn = (x, y, z) => {
      at[0] = m[0] * x + m[1] * y + m[2] * z;
      at[1] = m[3] * x + m[4] * y + m[5] * z;
      at[2] = m[6] * x + m[7] * y + m[8] * z;
    };

    return {
      resize(w, h) {
        more.res = h;
      },
      draw(scene) {
        const goal = scene.field.w > 0 ? 1 : 0;
        stance = stance < 0 ? goal : stance + (goal - stance) * (1 - Math.exp(-scene.dt * 2.2));
        more.stance = stance;
        const aspect = scene.width / scene.height;
        const wide = Math.min(1, Math.max(0, (aspect - 0.65) / 0.6));
        const half = aspect / 2;
        const t = scene.flow;
        const set = (i, ax, ay, bx, by, depth) => {
          places[i * 3] = ax + (bx - ax) * stance;
          places[i * 3 + 1] = ay + (by - ay) * stance;
          places[i * 3 + 2] = depth;
        };
        if (wide > 0.5) {
          set(0, Math.min(0.25, half - 0.45), 0.02, half - 0.24, 0.07, 0);
          set(1, Math.min(0.62, half - 0.13), 0.27, -half + 0.2, 0.2, -0.6);
          set(2, -Math.min(0.56, half - 0.16), -0.24, -half + 0.12, -0.2, -0.3);
          set(3, Math.min(0.58, half - 0.14), -0.32, half - 0.12, -0.34, -1.4);
        } else {
          set(0, 0.0, 0.11, 0.07, 0.28, 0);
          set(1, 0.13, 0.36, -0.15, 0.37, -0.6);
          set(2, -0.15, -0.2, -0.17, -0.1, -0.3);
          set(3, 0.13, -0.33, 0.17, -0.3, -1.4);
        }

        const shrink = (0.62 + 0.38 * wide) * (1 - 0.14 * stance);
        for (let i = 0; i < 4; i += 1) {
          const pose = POSE[i];
          rotation(t * pose.turn * 2 + i * 1.9 + 0.35, pose.tip + 0.22 * Math.sin(t * 0.09 + i * 2.1), pose.lean + 0.14 * Math.sin(t * 0.063 + i));
          const size = pose.size * shrink;
          const depth = places[i * 3 + 2];
          const reach = (6 - depth) / 6;
          const cx = places[i * 3] * 3 * reach;
          const cy = (places[i * 3 + 1] + 0.008 * Math.sin(t * 0.21 + i * 2.6)) * 3 * reach;
          ball[i * 4] = cx;
          ball[i * 4 + 1] = cy;
          ball[i * 4 + 2] = depth;
          ball[i * 4 + 3] = RADII[i] * size;
          let o = STARTS[i] * 4;
          for (const [x, y, z, d] of PIECES[i]) {
            turn(x, y, z);
            planes[o] = at[0];
            planes[o + 1] = at[1];
            planes[o + 2] = at[2];
            planes[o + 3] = d * size + at[0] * cx + at[1] * cy + at[2] * depth;
            o += 4;
          }
          if (i !== 0) continue;
          // Corners of the large piece, projected, catching the light as they turn through it.
          for (let k = 0; k < GLINTS; k += 1) {
            const [x, y, z] = HERO_POINTS[k];
            turn(x * size, y * size, z * size);
            const scale = 2 / (6 - (depth + at[2]));
            const front = Math.min(1, Math.max(0, at[2] / (size * 0.6) + 0.35));
            const catchLight = Math.max(0, Math.sin(t * 0.55 + k * 2.4)) ** 6;
            glint[k * 4] = (cx + at[0]) * scale;
            glint[k * 4 + 1] = (cy + at[1]) * scale;
            glint[k * 4 + 2] = front * (catchLight * 0.85 + 0.1 + 0.18 * scene.treble + 0.25 * scene.drop);
            glint[k * 4 + 3] = k / (GLINTS - 1);
          }
          // A played note wakes the corner that stands for its lane.
          for (let h = 0; h < 8; h += 1) {
            const age = scene.hits[h * 4 + 2];
            if (age > 1.4) continue;
            const lane = Math.min(3, Math.max(0, Math.floor(((scene.hits[h * 4] - scene.field.x) / (scene.field.w || scene.width)) * 4)));
            const k = 2 + lane;
            glint[k * 4 + 2] += scene.hits[h * 4 + 3] * Math.exp(-age * 3.5) * 0.8;
          }
        }

        const hx = places[0];
        const hy = places[1];
        const r = 0.24 * shrink;
        beam[2] = hx - r * 0.34;
        beam[3] = hy - r * 0.06;
        // Outside play the beam climbs in from the left; in play it falls from above, clear of the lanes.
        beam[0] = (-half - 0.05) * (1 - stance) + (hx - 0.3 * wide - 0.1) * stance;
        beam[1] = (hy - 0.24 * wide - 0.3 * (1 - wide)) * (1 - stance) + 0.56 * stance;
        leave[0] = hx + r * 0.32;
        leave[1] = hy + r * 0.08;
        const aim = -0.2 * (1 - stance) - 1.05 * stance - 0.55 * (1 - wide) * (1 - stance) + 0.06 * Math.sin(t * 0.11);
        leave[2] = Math.cos(aim);
        leave[3] = Math.sin(aim);
        more.spread = 0.2 + 0.03 * scene.intensity + 0.13 * scene.drop - 0.07 * scene.build + 0.012 * Math.sin(t * 0.17);
        pass.draw(scene, more);
      },
    };
  },
};
