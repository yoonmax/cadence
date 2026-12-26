// Hears a player's own music: where the beat falls, where each sound starts, what pitch it has
// and how long it lasts. Pure arithmetic on samples: it runs in a worker, and in the tests.

const SIZE = 1024;            // onset window, after thinning to about 22 kHz
const HOP = 128;              // about 6 ms between onset readings
const LAG = 3;                // how far back an attack is compared, in readings
const LONG = 4096;            // pitch window
const STRIDE = 1024;
const LOWEST = 36;            // midi range heard for pitch
const TONES = 72;
const TUNE = [43, 92];        // where a tune is looked for
const PARTIALS = [[0, 1], [12, 0.7], [19, 0.45], [24, 0.35], [28, 0.2]];
const SLOWEST = 60;
const FASTEST = 200;
const USUAL = 135;            // the tempo leaned towards when two readings fit equally
const CURVE = 50;             // loudness readings per second
const BIN = 128;              // samples in the finest waveform bin

const clamp = (x, low = 0, high = 1) => Math.min(high, Math.max(low, x));
const lean = (bpm) => Math.exp(-0.5 * (Math.log2(bpm / USUAL) / 0.75) ** 2);

// FNV-1a. Names the audio, and seeds everything chosen from it.
export function hashBytes(bytes) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i += 1) hash = Math.imul(hash ^ bytes[i], 0x01000193);
  return hash >>> 0;
}

export function mixdown(channels) {
  const [left, right] = channels;
  if (!right) return left;
  const out = new Float32Array(left.length);
  for (let i = 0; i < out.length; i += 1) out[i] = (left[i] + right[i]) / 2;
  return out;
}

function fourier(size) {
  const cos = Float32Array.from({ length: size / 2 }, (_, i) => Math.cos((2 * Math.PI * i) / size));
  const sin = Float32Array.from({ length: size / 2 }, (_, i) => Math.sin((2 * Math.PI * i) / size));
  const order = new Uint16Array(size);
  for (let i = 1, j = 0; i < size; i += 1) {
    let bit = size >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    order[i] = j;
  }
  // In place, radix 2.
  return (re, im) => {
    for (let i = 1; i < size; i += 1) {
      const j = order[i];
      if (i < j) {
        let t = re[i];
        re[i] = re[j];
        re[j] = t;
        t = im[i];
        im[i] = im[j];
        im[j] = t;
      }
    }
    for (let span = 2; span <= size; span <<= 1) {
      const half = span >> 1;
      const step = size / span;
      for (let k = 0; k < half; k += 1) {
        const c = cos[k * step];
        const s = sin[k * step];
        for (let a = k; a < size; a += span) {
          const b = a + half;
          const x = re[b] * c + im[b] * s;
          const y = im[b] * c - re[b] * s;
          re[b] = re[a] - x;
          im[b] = im[a] - y;
          re[a] += x;
          im[a] += y;
        }
      }
    }
  };
}

// Magnitudes of one window every `hop` samples, centred on it. Two real windows are
// transformed together, so each costs half.
function spectra(x, size, hop, top, each) {
  const transform = fourier(size);
  const shape = Float32Array.from({ length: size }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size));
  const re = new Float32Array(size);
  const im = new Float32Array(size);
  const one = new Float32Array(top);
  const two = new Float32Array(top);
  const frames = Math.floor(x.length / hop) + 1;
  for (let frame = 0; frame < frames; frame += 2) {
    const from = frame * hop - size / 2;
    for (let i = 0; i < size; i += 1) {
      const a = from + i;
      const b = a + hop;
      re[i] = a >= 0 && a < x.length ? x[a] * shape[i] : 0;
      im[i] = b >= 0 && b < x.length ? x[b] * shape[i] : 0;
    }
    transform(re, im);
    for (let k = 1; k < top; k += 1) {
      const m = size - k;
      const p = re[k] + re[m];
      const q = im[k] - im[m];
      const r = im[k] + im[m];
      const s = re[m] - re[k];
      one[k] = Math.sqrt(p * p + q * q) / (2 * size);
      two[k] = Math.sqrt(r * r + s * s) / (2 * size);
    }
    each(frame, one);
    if (frame + 1 < frames) each(frame + 1, two);
  }
  return frames;
}

// How fast each band of the spectrum is growing: the raw signal of an attack.
function flux(x, rate, progress) {
  const bin = (hz) => Math.round((hz * SIZE) / rate);
  const edges = [Math.max(1, bin(30)), bin(170), bin(2200), Math.min(SIZE / 2 - 1, bin(9000))];
  const top = edges[3];
  const frames = Math.floor(x.length / HOP) + 1;
  const bands = [new Float32Array(frames), new Float32Array(frames), new Float32Array(frames)];
  const past = Array.from({ length: LAG + 1 }, () => new Float32Array(top + 1));
  spectra(x, SIZE, HOP, top, (frame, magnitude) => {
    const now = past[frame % (LAG + 1)];
    const before = past[(frame + 1) % (LAG + 1)];
    for (let k = edges[0]; k < top; k += 1) now[k] = Math.log1p(magnitude[k] * 1000);
    if (frame < LAG) return;
    for (let band = 0; band < 3; band += 1) {
      let sum = 0;
      for (let k = edges[band]; k < edges[band + 1]; k += 1) {
        // Against the neighbours too, so vibrato and slides are not heard as attacks.
        const rise = now[k] - Math.max(before[k - 1], before[k], before[k + 1]);
        if (rise > 0) sum += rise;
      }
      bands[band][frame] = sum / Math.max(1, edges[band + 1] - edges[band]);
    }
    if (frame % 4000 === 0) progress(frame / frames);
  });
  return bands;
}

function share(list, part) {
  const sorted = Float32Array.from(list).sort();
  return sorted[Math.floor((sorted.length - 1) * part)] || 0;
}

// Scaled so a strong attack reads about 1. A band with nothing in it stays quiet.
function scale(list, floor) {
  const span = Math.max(share(list, 0.98), floor);
  for (let i = 0; i < list.length; i += 1) list[i] = Math.min(list[i] / span, 2);
  return list;
}

function running(list, half) {
  const out = new Float32Array(list.length);
  let sum = 0;
  for (let i = -half; i < list.length; i += 1) {
    if (i + half < list.length) sum += list[i + half];
    if (i - half - 1 >= 0) sum -= list[i - half - 1];
    if (i >= 0) out[i] = sum / (Math.min(list.length - 1, i + half) - Math.max(0, i - half) + 1);
  }
  return out;
}

// Pins an attack to the sharpest rise of energy near where the spectrum first saw it.
function sharpen(x, rate) {
  const block = 32;
  const energy = new Float32Array(Math.ceil(x.length / block));
  for (let i = 1; i < x.length; i += 1) {
    const d = x[i] - x[i - 1] * 0.95;
    energy[(i / block) | 0] += d * d + x[i] * x[i] * 0.05;
  }
  const sum = (from, to) => {
    let total = 0;
    for (let i = Math.max(0, from); i < Math.min(energy.length, to); i += 1) total += energy[i];
    return total;
  };
  const reach = Math.round((0.04 * rate) / block);
  return (time) => {
    const centre = Math.round((time * rate) / block);
    let loud = 0;
    for (let i = centre - reach; i <= centre + reach; i += 1) loud = Math.max(loud, energy[i] || 0);
    const floor = loud * 0.05 + 1e-9;
    let best = centre;
    let most = 0;
    for (let i = Math.max(0, centre - reach); i <= centre + reach; i += 1) {
      const rise = sum(i, i + 4) / 4 - sum(i - 6, i) / 6;
      if (rise <= 0) continue;
      const weighed = rise / Math.sqrt(sum(i - 6, i) / 6 + floor);
      if (weighed > most) {
        most = weighed;
        best = i;
      }
    }
    return (best * block) / rate;
  };
}

function pick(full, bands, fps, x, rate) {
  const around = running(full, Math.round(0.1 * fps));
  const near = running(full, Math.round(4 * fps));
  const refine = sharpen(x, rate);
  const reach = Math.round(0.03 * fps);
  const found = [];
  const peak = (list, at) => {
    let most = 0;
    for (let i = Math.max(0, at - 2); i <= Math.min(list.length - 1, at + 2); i += 1) most = Math.max(most, list[i]);
    return most;
  };
  for (let k = 0; k < full.length; k += 1) {
    const value = full[k];
    if (value < around[k] * 1.1 + 0.06 || value < near[k] * 0.8) continue;
    let top = true;
    for (let i = Math.max(0, k - reach); i <= Math.min(full.length - 1, k + reach) && top; i += 1) top = i < k ? full[i] < value : full[i] <= value;
    if (!top) continue;
    const time = refine((k * HOP) / rate);
    if (found.length && time - found[found.length - 1].time < 0.04) continue;
    found.push({ time, raw: value, low: peak(bands[0], k), mid: peak(bands[1], k), high: peak(bands[2], k) });
  }
  // Against the strongest attacks nearby, so quiet passages count as much as loud ones.
  const whole = share(found.map((o) => o.raw), 0.6);
  let from = 0;
  let to = 0;
  for (const onset of found) {
    while (found[from].time < onset.time - 4) from += 1;
    while (to < found.length && found[to].time < onset.time + 4) to += 1;
    const local = share(found.slice(from, to).map((o) => o.raw), 0.92);
    onset.strength = Math.min(1.5, onset.raw / Math.max(local, whole * 0.5, 1e-6));
  }
  return found.map(({ raw, ...onset }) => onset);
}

function autocorrelation(env, longest) {
  const out = new Float64Array(longest + 1);
  for (let lag = 1; lag <= longest; lag += 1) {
    let sum = 0;
    for (let i = lag; i < env.length; i += 1) sum += env[i] * env[i - lag];
    out[lag] = sum / Math.max(1, env.length - lag);
  }
  return out;
}

// Lengths a beat might have, in seconds, with how well the attacks repeat after four and
// eight of them: that is what tells a true beat from one half as long again.
function periods(env, fps) {
  const longest = Math.min(env.length - 1, Math.ceil((fps * 60 * 8) / SLOWEST) + 2);
  const mean = env.reduce((sum, v) => sum + v, 0) / env.length;
  const centred = env.map((v) => v - mean);
  const ac = autocorrelation(centred, longest);
  const variance = centred.reduce((sum, v) => sum + v * v, 0) / env.length || 1;
  const at = (lag) => {
    const i = Math.floor(lag);
    if (i + 1 > longest) return 0;
    return (ac[i] + (ac[i + 1] - ac[i]) * (lag - i)) / variance;
  };
  // The tallest reading within a frame or so, since no beat is a whole number of frames.
  const near = (lag) => Math.max(at(lag - 1), at(lag - 0.5), at(lag), at(lag + 0.5), at(lag + 1));
  const rated = [];
  for (let bpm = SLOWEST; bpm <= FASTEST; bpm += 0.5) {
    const lag = (fps * 60) / bpm;
    rated.push({ period: 60 / bpm, value: (near(lag) + 0.6 * near(2 * lag) + 0.5 * near(4 * lag) + 0.3 * near(lag / 2)) * lean(bpm) });
  }
  rated.sort((a, b) => b.value - a.value);
  const found = [];
  const offer = (period) => {
    const bpm = 60 / period;
    if (bpm < SLOWEST || bpm > FASTEST || found.some((o) => Math.abs(o / period - 1) < 0.025)) return;
    found.push(period);
  };
  const peaks = [];
  for (const { period } of rated) {
    if (peaks.length === 4) break;
    if (!peaks.some((p) => Math.abs(p / period - 1) < 0.04)) peaks.push(period);
  }
  peaks.forEach(offer);
  for (const p of peaks) for (const ratio of [2, 0.5, 1.5, 2 / 3, 4 / 3, 0.75]) offer(p * ratio);
  return found.map((period) => ({ period, repeats: Math.max(0, near(4 * period * fps)) + Math.max(0, near(8 * period * fps)) }));
}

// How much more of the attack strength falls on a grid than would by chance.
function fit(onsets, period, phase, division, reach) {
  const step = period / division;
  let on = 0;
  let all = 0;
  for (const o of onsets) {
    const away = o.time - phase;
    all += o.strength;
    if (Math.abs(away - Math.round(away / step) * step) < reach) on += o.strength;
  }
  const chance = Math.min(0.95, (2 * reach) / step);
  return (on / (all || 1) - chance) / (1 - chance);
}

// The beat whose quarters, halves and wholes the attacks actually fall on.
function findGrid(env, fps, onsets) {
  const rated = periods(env, fps).map(({ period, repeats }) => {
    const grid = steadyGrid(onsets, period);
    const { period: p, phase } = grid;
    const on = Math.max(0, fit(onsets, p, phase, 4, 0.018)) + Math.max(0, fit(onsets, p, phase, 2, 0.02)) + Math.max(0, fit(onsets, p, phase, 1, 0.025));
    return { grid, on, value: (on + 0.15) * (repeats + 0.05) * lean(60 / p) };
  }).sort((a, b) => b.value - a.value);
  const [best] = rated;
  // Loops repeat over long stretches and can pass for half their real tempo. Where the faster
  // reading places the attacks much better, it is the one meant.
  const twice = rated.find((o) => Math.abs((o.grid.period * 2) / best.grid.period - 1) < 0.02
    && o.on > best.on * 1.3 && o.value > best.value * 0.6);
  return (twice ?? best).grid;
}

const weigh = (o) => o.strength * (0.5 + o.low + 0.5 * o.mid + 0.2 * o.high);

// The exact period of a steady piece and where its beats fall, from the times of its attacks.
function steadyGrid(onsets, rough) {
  let period = rough;
  let most = -1;
  // Fine enough that the beat does not slip over a long piece.
  for (let step = -100; step <= 100; step += 1) {
    const p = rough * (1 + step * 0.0002);
    let value = 0;
    for (const [harmonic, weight] of [[1, 1], [2, 0.8], [4, 0.6]]) {
      let re = 0;
      let im = 0;
      for (const o of onsets) {
        const angle = (2 * Math.PI * harmonic * o.time) / p;
        const s = o.strength;
        re += s * Math.cos(angle);
        im += s * Math.sin(angle);
      }
      value += weight * Math.hypot(re, im);
    }
    if (value > most) {
      most = value;
      period = p;
    }
  }
  let phase = 0;
  most = -1;
  for (let at = 0; at < period; at += 0.003) {
    let value = 0;
    for (const o of onsets) {
      const away = o.time - at - Math.round((o.time - at) / period) * period;
      if (away > -0.04 && away < 0.04) value += weigh(o) * Math.exp(-((away / 0.014) ** 2));
    }
    if (value > most) {
      most = value;
      phase = at;
    }
  }
  // Least squares over the attacks that sit on a quarter of a beat.
  for (let pass = 0; pass < 3; pass += 1) {
    const step = period / 4;
    let n = 0;
    let sx = 0;
    let sy = 0;
    let sxx = 0;
    let sxy = 0;
    for (const o of onsets) {
      const slot = Math.round((o.time - phase) / step);
      if (Math.abs(o.time - phase - slot * step) > 0.025) continue;
      const w = weigh(o) * (slot % 4 === 0 ? 2 : 1);
      n += w;
      sx += w * slot;
      sy += w * o.time;
      sxx += w * slot * slot;
      sxy += w * slot * o.time;
    }
    const spread = n * sxx - sx * sx;
    if (spread <= 0) break;
    const slope = (n * sxy - sx * sy) / spread;
    if (Math.abs(slope * 4 - period) > period * 0.004) break;
    period = slope * 4;
    phase = (sy - slope * sx) / n;
  }
  return { period, phase: phase - Math.floor(phase / period) * period };
}

// Dynamic programming: the run of beats that lands on the most attacks while keeping nearly
// even spacing, so a tempo that drifts is followed.
function track(env, period) {
  const score = new Float64Array(env.length);
  const back = new Int32Array(env.length).fill(-1);
  const near = Math.max(1, Math.round(period / 2));
  const far = Math.round(period * 2);
  const cost = Float64Array.from({ length: far + 1 }, (_, gap) => (gap ? 100 * Math.log(gap / period) ** 2 : 0));
  for (let i = 0; i < env.length; i += 1) {
    let best = 0;
    for (let gap = near; gap <= far && gap <= i; gap += 1) {
      const value = score[i - gap] - cost[gap];
      if (value > best) {
        best = value;
        back[i] = i - gap;
      }
    }
    score[i] = env[i] + best;
  }
  let at = env.length - 1;
  for (let i = Math.max(0, env.length - far); i < env.length; i += 1) if (score[i] > score[at]) at = i;
  const beats = [];
  for (; at >= 0; at = back[at]) beats.push(at);
  return beats.reverse();
}

function smoothBeats(beats) {
  return beats.map((time, i) => {
    const from = Math.max(0, i - 6);
    const to = Math.min(beats.length, i + 7);
    let sx = 0;
    let sy = 0;
    let sxx = 0;
    let sxy = 0;
    for (let k = from; k < to; k += 1) {
      sx += k;
      sy += beats[k];
      sxx += k * k;
      sxy += k * beats[k];
    }
    const n = to - from;
    const spread = n * sxx - sx * sx;
    if (!spread) return time;
    const slope = (n * sxy - sx * sy) / spread;
    return (sy - slope * sx) / n + slope * i;
  });
}

// Attacks are timed more finely than the frames, so the beats are moved onto them.
function settle(beats, onsets) {
  const away = [];
  let i = 0;
  for (const o of onsets) {
    while (i + 1 < beats.length && Math.abs(beats[i + 1] - o.time) <= Math.abs(beats[i] - o.time)) i += 1;
    const d = o.time - beats[i];
    if (Math.abs(d) < 0.05 && o.strength > 0.35) away.push(d);
  }
  const shift = away.length > 8 ? share(away, 0.5) : 0;
  return beats.map((t) => t + shift);
}

function findBeats(env, fps, onsets, duration) {
  const strong = onsets.filter((o) => o.strength > 0.2);
  if (strong.length < 8) return { beats: Array.from({ length: Math.floor(duration * 2) + 1 }, (_, i) => i / 2), period: 0.5, steady: false, confidence: 0 };
  const grid = findGrid(env, fps, strong);
  const spread = running(running(env, 2), 2);
  const deviation = Math.sqrt(spread.reduce((sum, v) => sum + v * v, 0) / spread.length) || 1;
  const tracked = track(spread.map((v) => v / deviation), grid.period * fps).map((k) => (k * HOP) / (fps * HOP));
  const followed = settle(tracked, strong);
  const onGrid = followed.filter((t) => Math.abs(t - grid.phase - Math.round((t - grid.phase) / grid.period) * grid.period) < 0.045).length;
  const steady = onGrid > followed.length * 0.72;
  let beats;
  let period = grid.period;
  if (steady) {
    beats = [];
    for (let i = 0; grid.phase + i * period <= duration; i += 1) beats.push(grid.phase + i * period);
  } else {
    beats = settle(smoothBeats(followed), strong);
    const gaps = beats.slice(1).map((t, i) => t - beats[i]);
    period = gaps.length ? share(gaps, 0.5) : grid.period;
    while (beats.length && beats[0] - period >= 0) beats.unshift(beats[0] - period);
    while (beats.length && beats[beats.length - 1] + period <= duration) beats.push(beats[beats.length - 1] + period);
    beats = beats.filter((t) => t >= 0 && t <= duration);
  }
  // The share of attack strength that falls on a quarter of a beat, above what chance would give.
  let on = 0;
  let all = 0;
  let at = 0;
  for (const o of strong) {
    while (at + 1 < beats.length && beats[at + 1] <= o.time) at += 1;
    const span = (beats[at + 1] ?? beats[at] + period) - beats[at] || period;
    const quarter = ((o.time - beats[at]) / span) * 4;
    all += o.strength;
    if (Math.abs(quarter - Math.round(quarter)) * (span / 4) < 0.02) on += o.strength;
  }
  const chance = clamp(0.04 / (period / 4));
  return { beats, period, steady, confidence: clamp((on / (all || 1) - chance) / Math.max(1 - chance, 0.01)) };
}

// A spectrum in semitones every few hundredths of a second, for pitch and length.
function semitones(x, rate, progress) {
  const top = Math.min(LONG / 2 - 1, Math.round((8500 * LONG) / rate));
  const low = new Int16Array(top);
  const part = new Float32Array(top);
  for (let k = 1; k < top; k += 1) {
    const place = 69 + 12 * Math.log2((k * rate) / LONG / 440) - LOWEST;
    low[k] = Math.floor(place);
    part[k] = place - low[k];
  }
  const frames = Math.floor(x.length / STRIDE) + 1;
  const bands = new Float32Array(frames * TONES);
  spectra(x, LONG, STRIDE, top, (frame, magnitude) => {
    const from = frame * TONES;
    for (let k = 1; k < top; k += 1) {
      const n = low[k];
      if (n >= 0 && n < TONES) bands[from + n] += magnitude[k] * (1 - part[k]);
      if (n + 1 >= 0 && n + 1 < TONES) bands[from + n + 1] += magnitude[k] * part[k];
    }
    for (let n = from; n < from + TONES; n += 1) bands[n] = Math.log1p(bands[n] * 600);
    if (frame % 500 === 0) progress(frame / frames);
  });
  return { bands, frames, step: STRIDE / rate };
}

const comb = (row, n) => {
  let sum = 0;
  for (const [up, weight] of PARTIALS) if (n + up < TONES) sum += row[n + up] * weight;
  return sum;
};

// Which note begins at each attack, and for how long it goes on sounding.
function pitches(onsets, { bands, frames, step }) {
  const frame = (t) => Math.round(clamp(t / step, 0, frames - 1));
  const row = new Float32Array(TONES);
  const now = new Float32Array(TONES);
  let last = 67;
  for (let i = 0; i < onsets.length; i += 1) {
    const onset = onsets[i];
    const before = frame(onset.time - 0.1) * TONES;
    const first = frame(onset.time + 0.06);
    const second = frame(onset.time + 0.11);
    let total = 0;
    for (let n = 0; n < TONES; n += 1) {
      now[n] = (bands[first * TONES + n] + bands[second * TONES + n]) / 2;
      row[n] = Math.max(0, now[n] - bands[before + n] * 0.7) + now[n] * 0.15;
    }
    // Only what stands above its neighbourhood is a note rather than noise.
    const floor = running(row, 4);
    for (let n = 0; n < TONES; n += 1) {
      row[n] = Math.max(0, row[n] - floor[n] * 0.9);
      total += row[n];
    }
    let best = last;
    let most = 0;
    let mean = 0;
    for (let midi = TUNE[0]; midi <= TUNE[1]; midi += 1) {
      const value = comb(row, midi - LOWEST);
      mean += value;
      const near = value * (1 - Math.min(Math.abs(midi - last), 14) * 0.012);
      if (near > most) {
        most = near;
        best = midi;
      }
    }
    mean /= TUNE[1] - TUNE[0] + 1;
    const clear = total > 0 ? most / (mean || 1) : 0;
    onset.pitch = best;
    last = best;
    onset.sustain = 0;
    if (clear < 2.5) continue;
    const n = best - LOWEST;
    const start = (now[n] + (now[n + 12] ?? 0) * 0.5) || 0;
    if (start < 0.3) continue;
    let k = second + 1;
    while (k < frames && k * step - onset.time < 6) {
      const held = bands[k * TONES + n] + (n + 12 < TONES ? bands[k * TONES + n + 12] * 0.5 : 0);
      if (held < start * 0.65) break;
      k += 1;
    }
    onset.sustain = Math.max(0, k * step - onset.time - 0.08);
  }
}

// Where bars and four-bar sections begin: where the harmony and the loudness change.
function measure(beats, onsets, { bands, frames, step }, curve) {
  const chroma = beats.map((time, i) => {
    const sum = new Float32Array(12);
    const from = Math.round(clamp(time / step + 1, 0, frames - 1));
    const to = Math.round(clamp((beats[i + 1] ?? time + 0.5) / step, from + 1, frames));
    for (let k = from; k < to; k += 1) for (let n = 0; n < TONES; n += 1) sum[(n + LOWEST) % 12] += bands[k * TONES + n];
    const mean = sum.reduce((a, b) => a + b, 0) / 12;
    let size = 0;
    for (let n = 0; n < 12; n += 1) {
      sum[n] -= mean;
      size += sum[n] * sum[n];
    }
    size = Math.sqrt(size) || 1;
    return sum.map((v) => v / size);
  });
  const loud = (from, to) => {
    let sum = 0;
    let count = 0;
    for (let k = Math.max(0, Math.round(from * CURVE)); k < Math.min(curve.length, Math.round(to * CURVE)); k += 1) {
      sum += curve[k];
      count += 1;
    }
    return count ? sum / count : 0;
  };
  const low = new Float32Array(beats.length);
  let at = 0;
  for (const onset of onsets) {
    while (at + 1 < beats.length && Math.abs(beats[at + 1] - onset.time) <= Math.abs(beats[at] - onset.time)) at += 1;
    if (Math.abs(beats[at] - onset.time) < 0.07) low[at] = Math.max(low[at], onset.low);
  }
  const harmony = beats.map((time, i) => {
    if (i < 2 || i + 1 >= beats.length) return 0;
    let alike = 0;
    for (let n = 0; n < 12; n += 1) alike += ((chroma[i - 1][n] + chroma[i - 2][n]) * (chroma[i][n] + chroma[i + 1][n])) / 4;
    return Math.max(0, 1 - alike);
  });
  const jump = beats.map((time, i) => {
    const span = (beats[i + 4] ?? time + 2) - time;
    return Math.abs(loud(time, time + span) - loud(time - span, time));
  });
  // Which of every `every` beats carries the most, each kind of evidence measured against its
  // own average so none drowns the others.
  const phase = (every, offsets) => {
    const totals = [[harmony, 3], [jump, 1], [low, 0.5]].map(([list, weight]) => {
      const sums = offsets.map((offset) => {
        let sum = 0;
        for (let i = offset; i < beats.length; i += every) sum += list[i];
        return sum;
      });
      const mean = sums.reduce((a, b) => a + b, 0) / sums.length || 1;
      return sums.map((sum) => (sum / mean) * weight);
    });
    let best = 0;
    const value = (k) => totals[0][k] + totals[1][k] + totals[2][k];
    for (let k = 1; k < offsets.length; k += 1) if (value(k) > value(best)) best = k;
    return offsets[best];
  };
  const downbeat = phase(4, [0, 1, 2, 3]);
  const section = phase(16, [downbeat, downbeat + 4, downbeat + 8, downbeat + 12]);
  const phrases = section === downbeat || beats[downbeat] === undefined ? [] : [beats[downbeat]];
  for (let i = section; i < beats.length - 4; i += 16) phrases.push(beats[i]);
  return { downbeat, phrases };
}

function loudness(x, rate) {
  const each = rate / CURVE;
  const out = new Float32Array(Math.max(1, Math.ceil(x.length / each)));
  for (let i = 0; i < out.length; i += 1) {
    const from = Math.floor(i * each);
    const to = Math.min(x.length, Math.floor((i + 1) * each));
    let sum = 0;
    for (let k = from; k < to; k += 1) sum += x[k] * x[k];
    out[i] = Math.sqrt(sum / Math.max(1, to - from));
  }
  const top = Math.max(share(out, 0.98), 1e-4);
  return out.map((v) => Math.min(1, v / top));
}

// The waveform as lows and highs at ever coarser steps, so any zoom draws from a short walk.
export function pyramid(x, sampleRate) {
  let step = BIN;
  let min = new Float32Array(Math.ceil(x.length / step));
  let max = new Float32Array(min.length);
  for (let i = 0; i < min.length; i += 1) {
    let low = 0;
    let high = 0;
    for (let k = i * step; k < Math.min(x.length, (i + 1) * step); k += 1) {
      if (x[k] < low) low = x[k];
      else if (x[k] > high) high = x[k];
    }
    min[i] = low;
    max[i] = high;
  }
  const levels = [{ step, min, max }];
  while (min.length > 1024) {
    const below = levels[levels.length - 1];
    step *= 4;
    min = new Float32Array(Math.ceil(below.min.length / 4));
    max = new Float32Array(min.length);
    for (let i = 0; i < below.min.length; i += 1) {
      const to = i >> 2;
      if (below.min[i] < min[to]) min[to] = below.min[i];
      if (below.max[i] > max[to]) max[to] = below.max[i];
    }
    levels.push({ step, min, max });
  }
  return { sampleRate, levels };
}

// channels: one or two Float32Arrays. hash names the source file; without it the samples do.
export function analyze({ channels, sampleRate, hash }, progress = () => {}) {
  const mono = mixdown(channels);
  const duration = mono.length / sampleRate;
  const thin = Math.max(1, Math.round(sampleRate / 22050));
  const rate = sampleRate / thin;
  const x = new Float32Array(Math.floor(mono.length / thin));
  let top = 0;
  for (let i = 0; i < x.length; i += 1) {
    let sum = 0;
    for (let k = i * thin; k < (i + 1) * thin; k += 1) sum += mono[k];
    x[i] = sum / thin || 0;
    top = Math.max(top, Math.abs(x[i]));
  }
  const gain = top > 0.001 ? 1 / top : 1;
  for (let i = 0; i < x.length; i += 1) x[i] *= gain;

  progress(0.02, 'listening for the beat');
  const bands = flux(x, rate, (p) => progress(0.02 + p * 0.4, 'listening for the beat'));
  bands.forEach((band) => scale(band, 0.02));
  const frames = bands[0].length;
  const full = new Float32Array(frames);
  for (let i = 0; i < frames; i += 1) full[i] = (bands[0][i] + bands[1][i] + bands[2][i] * 0.8) / 2.8;
  scale(full, 0.05);
  const fps = rate / HOP;
  progress(0.45, 'listening for notes');
  const onsets = top > 0.001 ? pick(full, bands, fps, x, rate) : [];

  progress(0.55, 'listening for the tempo');
  const around = running(full, Math.round(0.2 * fps));
  const env = new Float32Array(frames);
  for (let i = 0; i < frames; i += 1) env[i] = Math.max(0, full[i] - around[i]) + Math.max(0, bands[0][i]) * 0.3;
  const { beats, period, steady, confidence } = findBeats(env, fps, onsets, duration);

  progress(0.7, 'listening for the tune');
  const tones = semitones(x, rate, (p) => progress(0.7 + p * 0.2, 'listening for the tune'));
  pitches(onsets, tones);
  const curve = loudness(mono, sampleRate);
  const { downbeat, phrases } = measure(beats, onsets, tones, curve);
  progress(0.93, 'drawing the waveform');
  return {
    hash: hash ?? hashBytes(new Uint8Array(x.buffer)),
    duration,
    bpm: Math.round(6000 / period) / 100,
    confidence,
    steady,
    beats,
    downbeat,
    onsets,
    phrases,
    level: { rate: CURVE, values: curve },
    peaks: pyramid(mono, sampleRate),
  };
}
