// A workbench for environments, away from the game. Development only: it is not part of the build.
//   lab.html?env=reverie                       runs live on a made-up pulse
//   lab.html?env=reverie&at=12&state=drop      one exact, repeatable moment (window.done turns true)
import { Backdrop } from '../../src/render/backdrop.js';
import { Kit } from '../../src/render/kit.js';
import { TIERS } from '../../src/render/quality.js';

const q = new URLSearchParams(location.search);
const canvas = document.getElementById('stage');
const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: true });
const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255);
const tier = TIERS[q.get('tier') ?? 'high'];
const ratio = Math.min(devicePixelRatio, tier.ratio);
const empty = gl.createVertexArray();
gl.bindVertexArray(empty);
gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(4), gl.STATIC_DRAW);
gl.enableVertexAttribArray(0);
gl.vertexAttribPointer(0, 1, gl.FLOAT, false, 0, 0);
gl.bindVertexArray(null);
const renderer = { gl, canvas, empty, width: innerWidth, height: innerHeight };
canvas.width = Math.round(innerWidth * ratio);
canvas.height = Math.round(innerHeight * ratio);

const STATES = {
  calm: { level: 0.2, bass: 0.15, mid: 0.2, treble: 0.12, intensity: 0.2, act: 0.4 },
  full: { level: 0.7, bass: 0.7, mid: 0.6, treble: 0.5, intensity: 0.75, act: 2, combo: 0.8, beat: 0.6, onset: 0.5 },
  build: { level: 0.55, bass: 0.2, mid: 0.6, treble: 0.7, intensity: 0.55, build: 1, act: 1.5, combo: 0.5 },
  drop: { level: 0.95, bass: 1, mid: 0.7, treble: 0.7, intensity: 1, drop: 1, act: 2, combo: 1, beat: 1, onset: 1 },
};
const play = q.has('play');
const pitch = Math.min(172, (innerWidth - 20) / 4);
const scene = {
  time: 0, dt: 0, flow: 0, width: innerWidth, height: innerHeight, ratio,
  field: { x: innerWidth / 2 - pitch * 2, y: innerHeight * 0.115, w: play ? pitch * 4 : 0, h: innerHeight },
  level: 0, bass: 0, mid: 0, treble: 0, beat: 0, onset: 0, intensity: 0, build: 0, drop: 0, act: 1, progress: 0.4, combo: 0, hold: 0,
  hits: new Float32Array(32).fill(9), tintA: hex(q.get('a') ?? '#B8D4F5'), tintB: hex(q.get('b') ?? '#C8B8EF'), accent: [0.9, 0.93, 1],
  density: tier.particles, detail: tier.detail, calm: q.has('reduced'), presence: 1, energy: 0.3, focus: [innerWidth / 2, innerHeight * 0.45],
};
const grade = { intensity: 1, brightness: 1, dim: play ? 0.25 : 0, hush: 0 };
const backdrop = new Backdrop(renderer);
backdrop.tune(tier.detail, 1, 1);
backdrop.resize();
await backdrop.set(q.get('env') ?? 'reverie', true);

function step(dt) {
  scene.time += dt;
  scene.dt = dt;
  scene.flow += dt * (scene.calm ? 0.12 : 0.75 + 0.5 * scene.level + 0.35 * scene.intensity + 0.9 * scene.drop * scene.level);
  for (let i = 2; i < 32; i += 4) scene.hits[i] += dt;
  backdrop.draw(scene, grade);
}

window.lab = { scene, backdrop, gl, step, Kit };
while (backdrop.busy) {
  step(0);
  await new Promise(requestAnimationFrame);
}
if (q.has('at')) {
  Object.assign(scene, STATES[q.get('state') ?? 'calm']);
  const end = Number(q.get('at'));
  scene.flow = Math.max(0, end - 4) * 0.9;
  scene.time = Math.max(0, end - 4);
  for (let t = 0; t < 4; t += 1 / 30) {
    if (q.has('hits') && t > 3.6 && t < 3.64) scene.hits.set([scene.field.x + pitch * 0.5, innerHeight * 0.78, 0, 1, scene.field.x + pitch * 2.5, innerHeight * 0.78, 0, 1]);
    step(1 / 30);
  }
  // Cost of one frame, waited for on the GPU.
  const pixel = new Uint8Array(4);
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
  const began = performance.now();
  for (let i = 0; i < 20; i += 1) step(0);
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
  window.cost = (performance.now() - began) / 20;
  window.done = true;
} else {
  let last = performance.now();
  const loop = (now) => {
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    const t = scene.time;
    const pulse = Math.exp(-((t * 2) % 1) * 5);
    const swell = 0.5 + 0.5 * Math.sin(t * 0.25);
    Object.assign(scene, { beat: pulse * swell, onset: pulse * 0.7, bass: 0.25 + 0.5 * pulse * swell, level: 0.3 + 0.4 * swell, mid: 0.4, treble: 0.3 + 0.2 * Math.sin(t), intensity: swell, act: 1 + swell, combo: swell, drop: Math.exp(-((t % 20) * 0.75)), build: Math.max(0, ((t % 20) - 14) / 6) });
    step(dt);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
