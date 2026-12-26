// Listens to a whole piece ahead of time and writes down what the picture will follow.
// Pure arithmetic on samples: it runs in a worker, and in the tests.

export const RATE = 50;       // readings per second
const SIZE = 1024;            // samples per window, after thinning to about 22 kHz
const LOW = [30, 170];
const MIDDLE = [170, 2200];
const HIGH = [2200, 9000];
const MEMORY = 1.6;           // seconds over which energy is felt
const APART = 14;             // seconds between two drops

const clamp = (x, low = 0, high = 1) => Math.min(high, Math.max(low, x));

// In place, radix 2. `cos` and `sin` hold half a turn.
function transform(re, im, cos, sin) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i += 1) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1;
    const step = n / size;
    for (let from = 0; from < n; from += size) {
      for (let k = 0; k < half; k += 1) {
        const a = from + k;
        const b = a + half;
        const c = cos[k * step];
        const s = sin[k * step];
        const x = re[b] * c + im[b] * s;
        const y = im[b] * c - re[b] * s;
        re[b] = re[a] - x;
        im[b] = im[a] - y;
        re[a] += x;
        im[a] += y;
      }
    }
  }
}

function share(list, part) {
  const sorted = Float32Array.from(list).sort();
  return sorted[Math.floor((sorted.length - 1) * part)] || 0;
}

// Quiet pieces fill the same range as loud ones.
function level(list, from = 0.08, to = 0.985) {
  const low = share(list, from);
  const span = Math.max(share(list, to) - low, 1e-6);
  return list.map((x) => clamp((x - low) / span));
}

function average(list, width) {
  const out = new Float32Array(list.length);
  let sum = 0;
  let count = 0;
  let head = 0;
  let tail = 0;
  for (let i = 0; i < list.length; i += 1) {
    while (head < Math.min(list.length, i + width + 1)) {
      sum += list[head];
      head += 1;
      count += 1;
    }
    while (tail < i - width) {
      sum -= list[tail];
      tail += 1;
      count -= 1;
    }
    out[i] = sum / count;
  }
  return out;
}

const bytes = (list) => Uint8Array.from(list, (x) => Math.round(clamp(x) * 255));

// The part the player performs is not in the accompaniment, so it is added from the score.
function perform(melody, bands, length) {
  for (const { time, ring = 0.3, midi, velocity } of melody) {
    const at = Math.round(time * RATE);
    if (at < 0 || at >= length) continue;
    const weight = (velocity / 127) ** 1.6;
    const [low, middle, high] = midi < 48 ? [0.8, 0.35, 0] : midi < 76 ? [0.05, 0.8, 0.15] : [0, 0.5, 0.6];
    bands.onset[at] += weight * 0.8;
    const last = Math.min(length, at + Math.round(clamp(ring, 0.12, 1.6) * RATE));
    for (let i = at; i < last; i += 1) {
      const held = weight * Math.exp(-((i - at) / RATE) * 2.6);
      bands.bass[i] += low * held;
      bands.mid[i] += middle * held;
      bands.treble[i] += high * held;
    }
  }
}

function findDrops(energy, onset, bass) {
  const n = energy.length;
  const before = Math.round(5 * RATE);
  const after = Math.round(4 * RATE);
  const sums = new Float64Array(n + 1);
  for (let i = 0; i < n; i += 1) sums[i + 1] = sums[i] + energy[i] * 0.6 + bass[i] * 0.4;
  const mean = (a, b) => (sums[clamp(b, 0, n)] - sums[clamp(a, 0, n)]) / Math.max(1, clamp(b, 0, n) - clamp(a, 0, n));
  const found = [];
  for (let i = Math.round(8 * RATE); i < n - after; i += 5) {
    const rise = mean(i, i + after) - mean(i - before, i);
    if (rise > 0.17 && mean(i, i + after) > 0.52) found.push({ i, rise });
  }
  found.sort((a, b) => b.rise - a.rise);
  const kept = [];
  for (const one of found) {
    if (kept.length === 5) break;
    if (kept.some((other) => Math.abs(other.i - one.i) < APART * RATE)) continue;
    // It lands on the strongest attack nearby, not merely where the average turns.
    let best = one.i;
    for (let k = one.i - RATE; k <= Math.min(n - 1, one.i + RATE); k += 1) if (onset[k] + bass[k] * 0.4 > onset[best] + bass[best] * 0.4) best = k;
    kept.push({ i: best, rise: one.rise });
  }
  return kept.map((one) => one.i).sort((a, b) => a - b);
}

// channels: one or two Float32Arrays. start: where the music begins in them, in seconds.
export function listen({ channels, sampleRate, start = 0, duration, melody = [], phrases = [] }) {
  const thin = Math.max(1, Math.round(sampleRate / 22050));
  const rate = sampleRate / thin;
  const length = Math.max(1, Math.ceil(duration * RATE));
  const [left, right = left] = channels;
  const cos = Float32Array.from({ length: SIZE / 2 }, (_, i) => Math.cos((2 * Math.PI * i) / SIZE));
  const sin = Float32Array.from({ length: SIZE / 2 }, (_, i) => Math.sin((2 * Math.PI * i) / SIZE));
  const shape = Float32Array.from({ length: SIZE }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / SIZE));
  const re = new Float32Array(SIZE);
  const im = new Float32Array(SIZE);
  const last = new Float32Array(SIZE / 2);
  const bin = (hz) => Math.min(SIZE / 2 - 1, Math.max(1, Math.round((hz * SIZE) / rate)));
  const [bassFrom, middleFrom, highFrom, highTo] = [LOW[0], MIDDLE[0], HIGH[0], HIGH[1]].map(bin);
  const names = ['bass', 'mid', 'treble', 'onset'];
  const bands = Object.fromEntries(names.map((name) => [name, new Float32Array(length)]));
  for (let frame = 0; frame < length; frame += 1) {
    const middle = Math.round((start + frame / RATE) * sampleRate);
    for (let i = 0; i < SIZE; i += 1) {
      // Averaging what is skipped keeps the highest sounds from folding down.
      const at = middle + (i - SIZE / 2) * thin;
      let sum = 0;
      for (let k = 0; k < thin; k += 1) sum += (left[at + k] ?? 0) + (right[at + k] ?? 0);
      re[i] = (sum / (2 * thin)) * shape[i];
      im[i] = 0;
    }
    transform(re, im, cos, sin);
    let flux = 0;
    const totals = [0, 0, 0];
    for (let k = bassFrom; k < highTo; k += 1) {
      const size = Math.hypot(re[k], im[k]) / SIZE;
      totals[k < middleFrom ? 0 : k < highFrom ? 1 : 2] += size * size;
      const loud = Math.log1p(size * 900);
      if (loud > last[k]) flux += (loud - last[k]) * (k < middleFrom ? 3 : 1);
      last[k] = loud;
    }
    bands.bass[frame] = Math.sqrt(totals[0]);
    bands.mid[frame] = Math.sqrt(totals[1]);
    bands.treble[frame] = Math.sqrt(totals[2]);
    bands.onset[frame] = frame ? flux : 0;
  }
  // Only what stands above its surroundings is an attack.
  const around = average(bands.onset, Math.round(0.25 * RATE));
  bands.onset = bands.onset.map((x, i) => Math.max(0, x - around[i] * 1.15));
  for (const name of names) bands[name] = level(bands[name], name === 'onset' ? 0 : 0.08);
  if (melody.length) {
    perform(melody, bands, length);
    for (const name of names) bands[name] = level(bands[name], name === 'onset' ? 0 : 0.05);
  }
  const loudness = Float32Array.from(bands.bass, (b, i) => 0.42 * b + 0.4 * bands.mid[i] + 0.18 * bands.treble[i]);
  const busy = average(bands.onset, Math.round(MEMORY * RATE));
  const energy = level(average(average(loudness, Math.round(MEMORY * RATE)), RATE).map((x, i) => x + busy[i] * 0.8), 0.04, 0.96);
  const drops = findDrops(energy, bands.onset, bands.bass);
  const build = new Float32Array(length);
  const sooner = Math.round(6 * RATE);
  for (const drop of drops) for (let i = Math.max(0, drop - sooner); i < drop; i += 1) build[i] = Math.max(build[i], ((i - drop + sooner) / sooner) ** 1.7);
  const ahead = Math.round(3 * RATE);
  for (let i = 0; i + ahead < length; i += 1) build[i] = Math.max(build[i], clamp((energy[i + ahead] - energy[i]) * 1.1) * 0.6);
  return {
    rate: RATE,
    length,
    bass: bytes(bands.bass),
    mid: bytes(bands.mid),
    treble: bytes(bands.treble),
    level: bytes(level(loudness)),
    onset: bytes(bands.onset),
    energy: bytes(energy),
    build: bytes(average(build, 6)),
    drops: drops.map((i) => i / RATE),
    sections: [...phrases],
  };
}
