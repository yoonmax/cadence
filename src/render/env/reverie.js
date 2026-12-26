import { HEAD, LIBRARY } from '../glsl.js';

// Lengths of silk turning over one another. Each is a real surface: a spine that bends on a
// long wavelength, a width that twists around it and a cross-section with soft pleats, shaded as
// woven cloth and laid back to front so that overlaps deepen instead of adding up to white.
const COUNT = 7;

const ribbonVert = `${HEAD}
${LIBRARY}
layout(location = 0) in vec2 grid;
uniform float lift, fresh, soft;
out vec3 vNormal;
out vec3 vTangent;
out vec2 vCloth;
out vec3 vPlace;
flat out int vId;
flat out float vFade;
out float vFold;

// Ends of the spine (x in half screen widths, y in screen heights), depth and half width.
const vec4 ENDS[7] = vec4[7](
  vec4(-1.25, 0.24, 1.25, 0.46), vec4(-0.20, -0.66, 1.30, 0.30), vec4(-1.25, 0.46, 1.25, -0.26),
  vec4(-1.20, -0.46, -0.10, 0.68), vec4(0.14, -0.68, 1.24, 0.44), vec4(-1.30, -0.20, 1.30, -0.46),
  vec4(-1.25, -0.02, 1.25, 0.30));
const vec2 BODY[7] = vec2[7](
  vec2(-0.90, 0.200), vec2(-0.70, 0.180), vec2(-0.22, 0.150),
  vec2(0.00, 0.176), vec2(0.14, 0.140), vec2(0.34, 0.172), vec2(0.06, 0.072));
// Two bends: how far and how many half turns over the length.
const vec4 BEND[7] = vec4[7](
  vec4(0.13, 1.10, 0.040, 2.3), vec4(-0.12, 1.30, 0.035, 2.1), vec4(0.15, 1.55, -0.045, 2.7),
  vec4(-0.14, 1.20, 0.040, 2.4), vec4(0.12, 1.45, 0.030, 2.9), vec4(0.085, 1.70, 0.030, 2.6),
  vec4(-0.14, 1.75, 0.045, 3.1));
// Roll at the start, roll gained along the length, how much it breathes, and a phase.
const vec4 ROLL[7] = vec4[7](
  vec4(0.3, 2.2, 0.5, 0.0), vec4(2.0, -2.0, 0.6, 1.9), vec4(-0.5, 3.7, 0.7, 4.1),
  vec4(0.9, -3.1, 0.6, 2.6), vec4(-1.2, 3.3, 0.8, 5.3), vec4(0.5, 2.5, 0.5, 0.9),
  vec4(1.3, 4.4, 0.7, 3.4));

vec3 spine(int i, float s) {
  float aspect = size.x / size.y;
  vec4 e = ENDS[i];
  vec4 b = BEND[i];
  vec4 r = ROLL[i];
  vec2 from = e.xy * vec2(aspect * 0.5, 1.0), to = e.zw * vec2(aspect * 0.5, 1.0);
  vec2 along = to - from;
  vec2 across = normalize(vec2(-along.y, along.x));
  float t = flow * (0.052 + 0.006 * float(i));
  float wide = clamp(aspect / 1.6, 0.55, 1.15);
  float a = b.x * sin(3.14159 * b.y * s + r.w + t * 1.9) + b.z * sin(3.14159 * b.w * s + r.w * 2.1 - t * 2.7);
  vec2 p = mix(from, to, s) + across * a * wide * (1.0 + 0.18 * lift);
  p.y += 0.022 * sin(t * 2.3 + r.w * 1.7) + 0.020 * lift * sin(3.14159 * s);
  float z = BODY[i].x * 0.22 + 0.11 * sin(s * 4.0 + r.w + t * 1.4);
  return vec3(p, z);
}

// The wave a played note sends down the cloth.
float stirred(vec2 p) {
  float sum = 0.0;
  for (int k = 0; k < 8; k++) {
    vec4 h = hits[k];
    if (h.z > 4.0) continue;
    float d = abs(p.x - seen(h.xy).x) - h.z * 0.42;
    sum += h.w * exp(-d * d * 16.0) * sin(d * 11.0) * exp(-h.z * 0.9) * smoothstep(0.0, 0.45, h.z);
  }
  return sum;
}

vec3 cloth(int i, float s, float v, out float fold) {
  vec3 c = spine(i, s);
  vec3 t = normalize(spine(i, s + 0.012) - spine(i, s - 0.012));
  vec3 side = normalize(cross(vec3(0, 0, 1), t));
  vec3 face = cross(t, side);
  vec4 r = ROLL[i];
  float tm = flow * 0.085;
  float roll = r.x + r.y * s + r.z * sin(s * 5.2 + r.w + tm * 1.6) + 0.25 * sin(s * 2.0 - tm + r.w * 3.0);
  vec3 wide = side * cos(roll) + face * sin(roll);
  vec3 normal = cross(t, wide);
  float aspect = size.x / size.y;
  float w = BODY[i].y * clamp(aspect * 0.85, 0.62, 1.1);
  w *= 0.80 + 0.20 * sin(s * 3.6 + r.w * 2.0 + tm) + 0.10 * lift * sin(3.14159 * s);
  float pleat = sin(v * 3.1 + s * 5.0 + r.w - tm * 2.2) * 0.62 + sin(v * 6.2 - s * 3.4 + r.w * 2.0 + tm) * 0.17;
  fold = pleat;
  vec3 p = c + wide * v * w + normal * pleat * w * (0.34 + 0.18 * lift);
  p.y += stirred(p.xy) * 0.020;
  return p;
}

void main() {
  int i = gl_InstanceID + int(soft + 0.5);
  float s = grid.x, v = grid.y;
  float other;
  vec3 p = cloth(i, s, v, vFold);
  vec3 ds = cloth(i, s + 0.004, v, other) - p;
  vec3 dv = cloth(i, s, v + 0.04, other) - p;
  vNormal = cross(ds, dv);
  vTangent = ds;
  vCloth = vec2(s, v);
  vec2 screen = p.xy * (2.4 / (2.4 - p.z));
  vPlace = vec3(screen, BODY[i].x);
  vId = i;
  vFade = i == 6 ? fresh : 1.0;
  gl_Position = vec4(screen.x * 2.0 * size.y / size.x, screen.y * 2.0, 0.0, 1.0);
}`;

const ribbonFrag = `${HEAD}
${LIBRARY}
in vec3 vNormal;
in vec3 vTangent;
in vec2 vCloth;
in vec3 vPlace;
flat in int vId;
flat in float vFade;
in float vFold;
uniform float shine;
out vec4 color;
// How far each length leans from the first tint toward the second.
const float LEAN[7] = float[7](0.85, 0.15, 0.05, 0.92, 0.45, 0.22, 0.65);

void main() {
  float s = vCloth.x, v = vCloth.y;
  float id = float(vId);
  vec3 n = normalize(vNormal);
  float front = smoothstep(-0.22, 0.22, n.z);
  n *= n.z >= 0.0 ? 1.0 : -1.0;
  vec3 t = normalize(vTangent);
  float near = clamp((vPlace.z + 0.9) / 1.25, 0.0, 1.0);

  float lean = clamp(LEAN[vId] + 0.22 * sin(s * 2.6 + id * 2.0 + flow * 0.03), 0.0, 1.0);
  vec3 dye = mix(tintA, tintB, lean);
  vec3 turned = mix(tintB, tintA, lean);
  dye = mix(turned, dye, front);
  dye = saturation(dye, 1.3);
  vec3 deep = dye * dye * dye * vec3(0.15, 0.17, 0.26);

  // Threads run along the length; their small differences in lie break the highlight into silk.
  float fine = 1.0 - smoothstep(0.03, 0.07, fwidth(v));
  float coarse = 1.0 - smoothstep(0.08, 0.2, fwidth(v));
  float thread = (noise(vec2(v * 5.0 + id * 7.0, s * 2.2)) - 0.5) * 0.55 * coarse + (noise(vec2(v * 34.0 - id * 3.0, s * 4.0)) - 0.5) * 0.30 * fine;

  vec3 key = normalize(vec3(-0.50, 0.62, 0.52));
  vec3 fill = normalize(vec3(0.75, -0.20, 0.38));
  float facing = n.z;
  float diffuse = max(dot(n, key), 0.0);
  float wrapped = max(dot(n, key) * 0.5 + 0.5, 0.0);
  vec3 c = mix(deep, dye * 0.54, pow(wrapped, 4.0));
  c += deep * 0.8 * max(dot(n, fill), 0.0);
  c += dye * turned * 0.10 * pow(max(dot(n, fill), 0.0), 2.0);

  vec3 bent = normalize(t + n * (thread * 0.34));
  vec3 h = normalize(key + vec3(0, 0, 1));
  float th = dot(bent, h);
  float across = sqrt(max(1.0 - th * th, 0.0));
  float lit = smoothstep(-0.1, 0.55, dot(n, key));
  float broad = pow(across, 8.0) * pow(max(dot(n, h), 0.0), 7.0);
  float tight = pow(across, 40.0) * pow(max(dot(n, h), 0.0), 34.0);
  // A band of sheen that walks along the weave.
  float walk = pow(0.5 + 0.5 * sin(s * 6.5 - flow * 0.42 + id * 2.4), 5.0);
  float grain = 1.0 + thread * 0.7;
  c += mix(dye, vec3(1), 0.25) * broad * lit * grain * (0.44 + 0.34 * shine + 0.44 * walk);
  c += mix(accent, vec3(1), 0.2) * tight * lit * (0.30 + 0.48 * shine + 0.55 * walk);
  c += dye * walk * 0.085 * wrapped * grain * (1.0 + 1.8 * shine);
  // The valleys of the pleats sit in their own shade, the crests take the light.
  c *= 0.86 + 0.30 * smoothstep(-0.7, 0.7, vFold) + thread * 0.14;

  float graze = pow(max(1.0 - facing, 0.0), 2.4);
  vec3 oil = film(0.55 + graze * 1.1 + s * 0.45 + thread * 0.12 + id * 0.17);
  c += mix(dye, oil, 0.62) * graze * (0.26 + 0.20 * shine + 0.12 * treble);

  // A woven selvage catches the light along both edges.
  float hem = smoothstep(0.82, 0.93, abs(v)) * (1.0 - smoothstep(0.93, 1.0, abs(v)));
  c += mix(dye, vec3(1), 0.35) * hem * (0.05 + 0.10 * diffuse + 0.08 * walk) * (1.0 - smoothstep(0.05, 0.14, fwidth(v)));

  float alpha = mix(0.64, 0.92, graze) + broad * lit * 0.15;
  float edge = max(fwidth(v) * 1.4, mix(0.03, 0.34, smoothstep(0.28, 0.34, vPlace.z)));
  alpha *= smoothstep(0.0, edge, 1.0 - abs(v));
  // Where a pleat turns edge-on it thins away rather than ending in a hard step.
  alpha *= 0.3 + 0.7 * smoothstep(0.0, 0.22, facing);
  alpha *= smoothstep(0.0, 0.035, s) * smoothstep(1.0, 0.965, s);

  vec3 air = vec3(0.030, 0.046, 0.082) + mix(tintA, tintB, 0.5) * 0.028;
  c = mix(air, c, 0.42 + 0.58 * near);
  // The lengths dim where the lanes will stand.
  vec2 px = vec2(vPlace.x * size.y + size.x * 0.5, size.y * 0.5 - vPlace.y * size.y);
  // Eased in over a wide margin, so the engine's own shading behind the lanes has no edge to show.
  // On a phone the lanes are the whole width, and the engine's shade is enough on its own.
  if (field.z > 1.0) {
    float column = smoothstep(0.95, 0.55, field.z / size.x) * (1.0 - smoothstep(0.20, 1.10, abs(px.x - field.x - field.z * 0.5) / field.z));
    c *= 1.0 - 0.30 * column;
    // Bright folds are folded down here, gradually, so none of them is cut off by a straight edge.
    float l = luma(c), over = max(l - 0.10, 0.0);
    c *= mix(1.0, (min(l, 0.10) + over / (1.0 + over * 4.5)) / max(l, 1e-4), column);
  }
  c *= 0.79 + 0.06 * level + 0.02 * drop;
  // Highlights roll off so that the brightest fold still has a shape.
  c /= 1.0 + 0.5 * max(luma(c) - 0.40, 0.0);
  if (vId >= 6) alpha *= vFade;
  color = vec4(c * alpha, alpha);
}`;

const GROUND = `
void main() {
  vec2 p = view(uv);
  float aspect = size.x / size.y;
  vec3 c = mix(vec3(0.018, 0.028, 0.052), vec3(0.040, 0.056, 0.100), smoothstep(-0.5, 0.55, p.y));
  float t = flow * 0.018;
  vec2 a = p - vec2(-aspect * 0.30 + 0.06 * sin(t), 0.18);
  vec2 b = p - vec2(aspect * 0.34, -0.16 + 0.05 * cos(t * 1.3));
  c += tintA * exp(-dot(a, a) * 5.0) * (0.050 + 0.030 * intensity);
  c += tintB * exp(-dot(b, b) * 4.2) * (0.040 + 0.028 * intensity);
  color = vec4(c, 1);
}`;

// The far lengths are kept out of focus.
const SOFT = `
uniform sampler2D image;
uniform vec2 texel;
void main() {
  vec3 c = texture(image, uv).rgb * 0.16;
  for (int i = 0; i < 6; i++) {
    float a = float(i) * 1.047 + 0.3;
    vec2 d = vec2(cos(a), sin(a)) * texel;
    c += texture(image, uv + d * 1.5).rgb * 0.085;
    c += texture(image, uv + spin(0.52) * d * 3.1).rgb * 0.055;
  }
  color = vec4(c, 1);
}`;

function lattice(columns, rows) {
  const data = new Float32Array(columns * rows * 12);
  let o = 0;
  const put = (i, j) => {
    data[o++] = i / columns;
    data[o++] = (j / rows) * 2 - 1;
  };
  // Row by row, so that where the cloth overlaps itself the order stays the same all along it.
  for (let j = 0; j < rows; j += 1) {
    for (let i = 0; i < columns; i += 1) {
      put(i, j); put(i + 1, j); put(i, j + 1);
      put(i, j + 1); put(i + 1, j); put(i + 1, j + 1);
    }
  }
  return data;
}

export default {
  id: 'reverie',
  scale: [0.55, 0.75, 1],
  bloom: 0.32,
  create(kit) {
    const { gl } = kit;
    const ground = kit.pass(GROUND);
    const soft = kit.pass(SOFT);
    const silk = kit.program(ribbonVert, ribbonFrag);
    const [columns, rows] = [[120, 10], [180, 12], [240, 16]][kit.detail];
    const sheet = kit.mesh(lattice(columns, rows), 2, [[0, 2, 0]]);
    const back = kit.target(2, 2);
    let width = 2;
    let height = 2;
    let lift = 0;
    let shine = 0;
    let fresh = 0;
    // Cloth is all silhouettes, so it is drawn with four samples and resolved into the target.
    const smoothed = gl.createFramebuffer();
    const samples = gl.createRenderbuffer();
    const far = { lift: 0, shine: 0, fresh: 0, soft: 0 };
    const blur = { image: back, texel: new Float32Array(2) };

    const lay = (scene, first, count) => {
      far.soft = first;
      silk.use(scene, far);
      gl.bindVertexArray(sheet.vao);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, sheet.count, count);
    };

    return {
      resize(w, h) {
        width = w;
        height = h;
        back.resize(w / 3, h / 3);
        blur.texel[0] = 1 / back.width;
        blur.texel[1] = 1 / back.height;
        gl.bindRenderbuffer(gl.RENDERBUFFER, samples);
        gl.renderbufferStorageMultisample(gl.RENDERBUFFER, Math.min(4, gl.getParameter(gl.MAX_SAMPLES)), kit.float ? gl.RGBA16F : gl.RGB10_A2, w, h);
        const bound = gl.getParameter(gl.FRAMEBUFFER_BINDING);
        gl.bindFramebuffer(gl.FRAMEBUFFER, smoothed);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, samples);
        gl.bindFramebuffer(gl.FRAMEBUFFER, bound);
      },
      draw(scene) {
        const ease = 1 - Math.exp(-scene.dt * 3);
        lift += (scene.bass * 0.8 + scene.drop * 0.4 - lift) * ease;
        shine += (Math.min(0.85, scene.combo * 0.6 + scene.drop * 0.3) - shine) * (1 - Math.exp(-scene.dt * 1.3));
        fresh += (Math.min(1, Math.max(0, (scene.combo - 0.12) * 2.2)) - fresh) * (1 - Math.exp(-scene.dt * 1.1));
        far.lift = lift;
        far.shine = shine;
        far.fresh = fresh;
        const out = gl.getParameter(gl.FRAMEBUFFER_BINDING);
        back.bind();
        ground.draw(scene);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        lay(scene, 0, 2);
        gl.disable(gl.BLEND);
        gl.bindFramebuffer(gl.FRAMEBUFFER, smoothed);
        gl.viewport(0, 0, width, height);
        soft.draw(scene, blur);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        // The narrow length that a long combo calls up sits behind the nearest one.
        lay(scene, 2, 3);
        if (fresh > 0.004) lay(scene, COUNT - 1, 1);
        lay(scene, 5, 1);
        gl.disable(gl.BLEND);
        gl.bindVertexArray(null);
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, smoothed);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, out);
        gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
        gl.bindFramebuffer(gl.FRAMEBUFFER, out);
      },
      dispose() {
        gl.deleteFramebuffer(smoothed);
        gl.deleteRenderbuffer(samples);
      },
    };
  },
};
