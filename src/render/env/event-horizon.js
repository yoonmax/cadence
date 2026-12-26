// A black hole with a thin disk. Light is followed around it along its real path: the orbit of
// each ray obeys u'' = 1.5u^2 - u (u = 1/r, horizon at r = 1), so the far side of the disk lifts
// over the top and tucks under the bottom by itself, and the shadow and ring are where they should be.
const FRAG = `
uniform float stance;

const float FAR = 24.0;       // camera distance in horizon radii
const float CRITICAL = 2.598; // rays closer than this never leave
const float INNER = 2.55;

// Stars on the faces of a cube around everything, never smaller than a pixel.
vec3 starfield(vec3 d, float foot, float cells, float keep, float seed) {
  vec3 a = abs(d);
  vec3 f = a.x > a.y && a.x > a.z ? vec3(d.yz / a.x, d.x > 0.0 ? 1.0 : 2.0)
    : a.y > a.z ? vec3(d.xz / a.y, d.y > 0.0 ? 3.0 : 4.0) : vec3(d.xy / a.z, d.z > 0.0 ? 5.0 : 6.0);
  vec2 g = f.xy * cells;
  vec2 cell = floor(g);
  vec2 id = cell + f.z * 57.0 + seed;
  float h = hash(id);
  if (h < keep) return vec3(0);
  vec2 at = 0.2 + 0.6 * hash2(id);
  float dist = length(g - cell - at) / cells;
  float radius = max(0.0011, foot * 0.85);
  float bright = (h - keep) / (1.0 - keep);
  float dot_ = exp(-dist * dist / (radius * radius) * 2.2) * pow(min(0.0016 / radius, 1.0), 0.7);
  return mix(tintA, vec3(1), 0.55 + 0.45 * fract(h * 37.0)) * dot_ * (0.12 + 1.1 * bright * bright * bright);
}

// Gas streaked along its orbit. The angle enters as a point on a circle so there is no seam, and
// each octave fades out before a pixel grows wider than the streaks it draws.
float gas(float r, float angle, float foot) {
  float lr = log(r);
  float span = foot / r;
  vec2 ring = vec2(cos(angle), sin(angle));
  float warp = noise3(vec3(ring * 1.6, lr * 2.0));
  float n = (noise3(vec3(ring * 2.2, lr * 5.0 + warp * 2.4)) - 0.5) * 0.62 * (1.0 - smoothstep(0.1, 0.45, span * 5.0));
  n += (noise3(vec3(ring * 4.3 + 7.0, lr * 11.0 + warp * 3.0)) - 0.5) * 0.4 * (1.0 - smoothstep(0.1, 0.45, span * 11.0));
  n += (noise3(vec3(ring * 9.0 + 3.0, lr * 23.0 + warp * 2.0)) - 0.5) * 0.24 * (1.0 - smoothstep(0.1, 0.4, span * 23.0));
  return clamp(0.5 + n * 1.25, 0.0, 1.0);
}

void main() {
  float aspect = size.x / size.y;
  float wide = smoothstep(0.65, 1.25, aspect);
  vec2 p = view(uv);
  vec2 home = mix(vec2(0.045, 0.17), vec2(min(aspect * 0.5 - 0.49, 0.31), 0.045), wide);
  vec2 aside = mix(vec2(0.07, 0.30), vec2(aspect * 0.5 - 0.27, 0.19), wide);
  vec2 centre = mix(home, aside, stance) + vec2(sin(flow * 0.047), cos(flow * 0.033)) * 0.006;
  float radius = mix(mix(0.068, 0.128, wide), mix(0.047, 0.068, wide), stance);

  float tilt = -0.23 + 0.025 * sin(flow * 0.029);
  vec2 q = spin(tilt) * (p - centre);
  float lift = 0.135 + 0.018 * sin(flow * 0.041) - 0.012 * build;
  vec3 eye = vec3(0.0, sin(lift), cos(lift));
  vec3 upward = vec3(0.0, cos(lift), -sin(lift));
  float k = CRITICAL / (FAR * radius);
  vec3 ray = normalize(-eye + vec3(1, 0, 0) * q.x * k + upward * q.y * k);

  // The plane the ray stays in: e1 towards the camera, e2 across.
  float along = dot(ray, eye);
  vec3 across = ray - along * eye;
  float s = max(length(across), 1e-5);
  vec3 e2 = across / s;
  float b = FAR * s;
  float pixel = FAR * k / (size.y * 0.8);
  float u = 1.0 / FAR;
  float w = u * -along / s;

  float outer = 11.5 + 2.5 * drop + 0.8 * combo;
  vec3 col = vec3(0);
  float clear = 1.0;
  float leave = -1.0;
  // Each image of the disk is kept apart until the end, so its inner edge can be widened to a pixel.
  vec3 glow0 = vec3(0), glow1 = vec3(0), glow2 = vec3(0);
  vec3 cover3 = vec3(0);
  vec3 reach = vec3(0);
  if (b > outer + 2.0) {
    leave = 3.14159265 - asin(min(s, 1.0)) + (1.0 - along) / b + 2.9 / (b * b);
  } else {
    float phi = 0.0;
    float next = mod(atan(-eye.y, e2.y), 3.14159265);
    if (next < 0.05) next += 3.14159265;
    int order = 0;
    for (int i = 0; i < STEPS; i++) {
      float h = min(STRIDE, next - phi);
      w += 0.5 * h * (1.5 * u * u - u);
      u += h * w;
      w += 0.5 * h * (1.5 * u * u - u);
      phi += h;
      if (u > 1.0) break;
      if (w < 0.0 && u < 0.075) {
        leave = phi + atan(max(u, 0.0), -w);
        break;
      }
      if (phi >= next - 1e-4) {
        next += 3.14159265;
        float r = 1.0 / max(u, 1e-4);
        if (order < 3) reach[order] = min(r, outer);
        if (r > INNER - 0.6 && r < outer) {
          vec3 radial = cos(phi) * eye + sin(phi) * e2;
          vec3 around = -sin(phi) * eye + cos(phi) * e2;
          vec3 path = normalize(-w * radial + u * around);
          vec3 at = radial * r;
          vec3 orbit = normalize(vec3(-at.z, 0.0, at.x));
          float speed = min(sqrt(0.5 / max(r - 1.0, 0.5)), 0.56);
          float doppler = sqrt(1.0 - speed * speed) / (1.0 - speed * dot(orbit, -path));
          float boost = (0.3 + 0.7 * pow(doppler, 2.1)) * sqrt(max(1.0 - 1.0 / r, 0.0));
          float angle = atan(at.x, at.z);

          // Inner gas laps outer gas. Two copies hand over to each other so the shear never winds up.
          float omega = 2.6 / (r * sqrt(r));
          float turn = flow / 15.0;
          float a = fract(turn), c = fract(turn + 0.5);
          float blend = abs(a * 2.0 - 1.0);
          // How much of the disk one pixel covers: far more when seen edge on or after circling.
          float foot = pixel / max(abs(path.y), 0.07) * (order == 0 ? 1.0 : 5.0);
          float drift = flow * 0.11;
          float n = mix(
            gas(r, angle - drift - omega * a * 15.0 + floor(turn) * 2.4, foot),
            gas(r, angle - drift - omega * c * 15.0 + floor(turn + 0.5) * 2.4 + 3.0, foot), blend);
          n = clamp((n - 0.5) * (1.0 + 0.4 * (1.0 - abs(blend * 2.0 - 1.0))) + 0.5, 0.0, 1.0);
          float clump = noise3(vec3(cos(angle - flow * 0.16) * 1.4, sin(angle - flow * 0.16) * 1.4, log(r) * 2.6 + 5.0));

          float body = 1.0 - smoothstep(outer * 0.42, outer, r);
          float fall = pow(INNER / max(r, INNER), 1.35);
          float lanes = smoothstep(0.24, 0.8, n);
          float rim = exp(-pow((r - INNER - 0.42 - 0.2 * bass) / (0.24 + 0.5 * bass + 0.2 * drop), 2.0));
          float glow = body * fall * (0.22 + 2.3 * lanes * lanes) * (0.55 + 0.9 * clump) + rim * (0.34 + 0.55 * bass) * (0.45 + 0.6 * n);

          // A played note leaves a warm knot circling where its lane points.
          float knot = 0.0;
          for (int j = 0; j < 8; j++) {
            vec4 hit = hits[j];
            if (hit.z > 1.8) continue;
            float want = (hit.x / size.x - 0.5) * 2.4 + omega * hit.z * 1.5;
            float da = atan(sin(angle - want), cos(angle - want));
            knot += exp(-da * da * 14.0 - pow((r - 3.9) * 0.9, 2.0)) * hit.w * exp(-hit.z * 2.4) * smoothstep(0.0, 0.08, hit.z);
          }
          glow += knot * 0.45;

          float heat = smoothstep(INNER, INNER + 3.4, r);
          vec3 tone = mix(mix(accent, vec3(1.0, 0.97, 0.93), 0.45), tintA * 0.92, smoothstep(0.0, 0.55, heat));
          tone = mix(tone, tintB * tintB * 0.85 + tintB * 0.1, smoothstep(0.35, 1.0, heat));
          // The receding side cools towards the second colour.
          tone = mix(tone * mix(vec3(1), tintB, 0.55), tone, smoothstep(0.55, 1.1, doppler));
          float power = 0.78 + 0.22 * level + 0.75 * drop + 0.18 * intensity + 0.1 * smoothstep(0.5, 2.0, act) - 0.1 * smoothstep(2.4, 3.0, act);
          float cover = clamp(glow * 1.9, 0.0, 0.93);
          // Images that went round the back are squeezed towards the shadow's edge; fade them before they break up.
          float shade = order == 0 ? 1.0 : (order == 1 ? 0.8 : 0.35) * smoothstep(CRITICAL + 0.02, CRITICAL + 0.4, b);
          cover *= order == 0 ? 1.0 : shade;
          vec3 lit = tone * glow * boost * power * shade;
          if (order == 0) glow0 = lit;
          else if (order == 1) glow1 = lit;
          else glow2 = lit;
          cover3[order] = cover;
        }
        order += 1;
        if (order > 2) break;
      }
    }
  }

  vec3 soft = min(fwidth(reach), vec3(0.7)) + 0.06;
  vec3 inner = smoothstep(INNER - soft, INNER + 0.22 + soft, reach);
  cover3 *= inner;
  float seen1 = cover3.x;
  col = glow0 * inner.x + (1.0 - cover3.x) * (glow1 * inner.y + (1.0 - cover3.y) * glow2 * inner.z);
  clear = (1.0 - cover3.x) * (1.0 - cover3.y) * (1.0 - cover3.z);

  float edge = max(fwidth(b), 0.012);
  float open_ = smoothstep(CRITICAL - edge, CRITICAL + edge, b);

  // Sky, seen by wherever the ray finally went.
  vec3 gone = cos(leave) * eye + sin(leave) * e2;
  float foot = min(length(fwidth(gone)), 0.05);
  if (leave >= 0.0) {
    gone.xz = spin(flow * 0.0035) * gone.xz;
    gone.xy = spin(0.4) * gone.xy;
    float steady = 1.0 - smoothstep(0.008, 0.03, foot);
    vec3 sky = starfield(gone, foot, 34.0, 0.9, 1.0) + starfield(gone, foot, 92.0, 0.93, 9.0) * 0.55 * float(DETAIL > 0);
    float cloud = noise3(gone * 2.6 + 4.0) * 0.62 + noise3(gone * 6.5) * 0.38;
    float band = exp(-pow(dot(gone, normalize(vec3(0.35, 0.9, 0.25))) * 3.0, 2.0));
    vec3 haze = mix(tintB, tintA, cloud) * smoothstep(0.3, 0.95, cloud) * (0.04 + 0.1 * band);
    col += clear * open_ * (sky * steady * (0.75 + 0.45 * combo + 0.25 * treble) + haze);
  }

  // Light that circled the hole before leaving piles up just outside the shadow.
  float thin = 0.06 - 0.03 * build;
  float wr = max(thin, fwidth(b) * 0.9);
  float ring = exp(-pow((b - CRITICAL - 0.07) / wr, 2.0)) * sqrt(thin / wr);
  float side = 0.62 + 0.38 * clamp(q.x / max(length(q), 1e-3), -1.0, 1.0);
  col += (1.0 - seen1) * mix(accent, tintA, 0.3) * ring * side * (0.5 + 0.55 * build + 0.2 * hold + 0.3 * drop);
  col += (1.0 - seen1) * open_ * tintA * exp(-max(b - CRITICAL, 0.0) * 1.6) * 0.05 * (1.0 + drop);

  float near = length((p - centre) * vec2(0.75, 1.0));
  col += mix(tintB, tintA, 0.35) * exp(-near * near / (radius * radius * 34.0)) * (0.05 + 0.025 * level + 0.035 * drop) * (1.0 - (1.0 - open_) * clear);
  // Midnight, deepest far from the hole, so the shadow stays the darkest thing in the picture.
  col += mix(vec3(0.044, 0.066, 0.104), vec3(0.022, 0.033, 0.056), smoothstep(0.1, 1.1, near)) * open_ * clear;
  color = vec4(col / (1.0 + col * 0.52), 1);
}`;

export default {
  id: 'event-horizon',
  scale: [0.45, 0.65, 1],
  bloom: 0.55,
  create(kit) {
    const steps = [16, 30, 58][kit.detail];
    const sky = kit.pass(FRAG, { STEPS: steps, STRIDE: ['0.46', '0.29', '0.17'][kit.detail] });
    const more = { stance: 0 };
    let stance = -1;
    return {
      draw(scene) {
        // The playfield appears at once, so the composition walks to its new place itself.
        const goal = scene.field.w > 0 ? 1 : 0;
        stance = stance < 0 ? goal : stance + (goal - stance) * (1 - Math.exp(-scene.dt * 2.2));
        more.stance = stance;
        sky.draw(scene, more);
      },
    };
  },
};
