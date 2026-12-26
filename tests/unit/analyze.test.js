import { describe, expect, it } from 'vitest';
import { analyze, hashBytes, mixdown, pyramid } from '../../src/workshop/analyze.js';

const RATE = 44100;

function noise(seed = 1) {
  let state = seed;
  return () => {
    state = (state * 16807) % 2147483647;
    return (state / 2147483647) * 2 - 1;
  };
}

function add(out, at, seconds, wave) {
  const from = Math.round(at * RATE);
  for (let i = 0; i < seconds * RATE && from + i < out.length; i += 1) out[from + i] += wave(i / RATE);
}

const tone = (midi, level, decay) => (t) => {
  const hz = 440 * 2 ** ((midi - 69) / 12);
  let sum = 0;
  for (const k of [1, 2, 3]) sum += Math.sin(2 * Math.PI * hz * k * t) / k;
  return sum * level * Math.min(1, t * 400) * Math.exp(-t * decay);
};

const TUNE = [72, 76, 79, 76, 74, 77, 81, 77];

// Kick on every beat, a quiet tick halfway between, and a tune with one note to a beat.
function song({ times, seconds, tune = true }) {
  const out = new Float32Array(Math.ceil(seconds * RATE));
  const random = noise();
  times.forEach((time, i) => {
    add(out, time, 0.15, (t) => Math.sin(2 * Math.PI * (60 + 60 * Math.exp(-t * 40)) * t) * Math.exp(-t * 30) * 0.8 * (i % 4 ? 0.8 : 1));
    const next = times[i + 1] ?? time + 0.5;
    add(out, (time + next) / 2, 0.03, (t) => random() * Math.exp(-t * 200) * 0.12);
    if (tune) add(out, time, (next - time) * 0.9, tone(TUNE[i % 8], 0.18, 6));
  });
  return out;
}

const steady = (bpm, first, count) => Array.from({ length: count }, (_, i) => first + (i * 60) / bpm);
const listen = (samples) => analyze({ channels: [samples], sampleRate: RATE });
const nearest = (list, t) => list.reduce((best, x) => (Math.abs(x - t) < Math.abs(best - t) ? x : best), Infinity);

describe('hearing a steady piece', () => {
  const times = steady(128, 0.4, 64);
  const found = listen(song({ times, seconds: 31 }));

  it('finds the tempo and every beat', () => {
    expect(found.bpm).toBeGreaterThan(127.4);
    expect(found.bpm).toBeLessThan(128.6);
    expect(found.steady).toBe(true);
    for (const t of times) expect(Math.abs(nearest(found.beats, t) - t)).toBeLessThan(0.02);
    expect(found.confidence).toBeGreaterThan(0.5);
  });

  it('times each attack closely', () => {
    const off = times.map((t) => Math.abs(nearest(found.onsets.map((o) => o.time), t) - t)).sort((a, b) => a - b);
    expect(off[off.length >> 1]).toBeLessThan(0.006);
    expect(off[Math.floor(off.length * 0.95)]).toBeLessThan(0.012);
  });

  it('hears which notes are played', () => {
    const heard = times.slice(4, 40).map((t, i) => {
      const onset = found.onsets.find((o) => Math.abs(o.time - t) < 0.03);
      return onset && onset.pitch % 12 === TUNE[(i + 4) % 8] % 12;
    });
    expect(heard.filter(Boolean).length).toBeGreaterThan(heard.length * 0.8);
  });

  it('describes the whole of it', () => {
    expect(found.duration).toBeCloseTo(31, 1);
    expect(found.level.values.length).toBe(31 * found.level.rate);
    expect(Math.max(...found.level.values)).toBeLessThanOrEqual(1);
    expect(found.phrases.length).toBeGreaterThan(2);
    for (const t of found.phrases) expect(found.beats).toContain(t);
    expect(found.downbeat).toBeGreaterThanOrEqual(0);
    expect(found.downbeat).toBeLessThan(4);
  });

  it('gives the same answer for the same sound', () => {
    const again = listen(song({ times, seconds: 31 }));
    expect(again.hash).toBe(found.hash);
    expect(again.beats).toEqual(found.beats);
    expect(again.onsets).toEqual(found.onsets);
  });
});

describe('other music', () => {
  it('follows a tempo that drifts', () => {
    const times = [0.5];
    for (let i = 1; i < 80; i += 1) times.push(times[i - 1] + 60 / (104 + i * 0.22));
    const found = listen(song({ times, seconds: times.at(-1) + 1 }));
    const close = times.filter((t) => Math.abs(nearest(found.beats, t) - t) < 0.035);
    expect(close.length / times.length).toBeGreaterThan(0.9);
    expect(found.steady).toBe(false);
  });

  it('measures how long a held note sounds', () => {
    const out = new Float32Array(8 * RATE);
    add(out, 1, 2, tone(69, 0.5, 0.1));
    add(out, 4, 0.1, tone(72, 0.5, 30));
    const found = listen(out);
    const [long, short] = [1, 4].map((t) => found.onsets.find((o) => Math.abs(o.time - t) < 0.03));
    expect(long.pitch).toBe(69);
    expect(long.sustain).toBeGreaterThan(1.5);
    expect(long.sustain).toBeLessThan(2.3);
    expect(short.sustain).toBeLessThan(0.4);
  });

  it('copes with silence', () => {
    const found = listen(new Float32Array(6 * RATE));
    expect(found.onsets).toEqual([]);
    expect(found.confidence).toBe(0);
    expect(found.beats.length).toBeGreaterThan(1);
    expect(found.level.values.every((v) => v === 0)).toBe(true);
  });

  it('listens to four minutes in a few seconds', () => {
    const times = steady(124, 0.3, 494);
    const samples = song({ times, seconds: 240 });
    const before = process.cpuUsage();
    const found = analyze({ channels: [samples, samples], sampleRate: RATE, hash: 7 });
    const { user, system } = process.cpuUsage(before);
    expect((user + system) / 1e6).toBeLessThan(6);
    expect(found.hash).toBe(7);
    expect(Math.abs(found.bpm - 124)).toBeLessThan(0.6);
  }, 120000);
});

describe('helpers', () => {
  it('mixes two channels and passes one through', () => {
    const left = new Float32Array([1, 0]);
    expect(mixdown([left])).toBe(left);
    expect([...mixdown([left, new Float32Array([0, 1])])]).toEqual([0.5, 0.5]);
  });

  it('hashes bytes', () => {
    expect(hashBytes(new Uint8Array([]))).toBe(0x811c9dc5);
    expect(hashBytes(new Uint8Array([1, 2]))).not.toBe(hashBytes(new Uint8Array([2, 1])));
  });

  it('keeps the peaks of a waveform at every zoom', () => {
    const x = new Float32Array(1 << 20);
    x[5000] = 0.9;
    x[900000] = -0.7;
    const { levels, sampleRate } = pyramid(x, RATE);
    expect(sampleRate).toBe(RATE);
    expect(levels.length).toBeGreaterThan(1);
    expect(levels.at(-1).min.length).toBeLessThanOrEqual(1024);
    for (const { step, min, max } of levels) {
      expect(min.length).toBe(Math.ceil(x.length / step));
      expect(max[Math.floor(5000 / step)]).toBeCloseTo(0.9);
      expect(min[Math.floor(900000 / step)]).toBeCloseTo(-0.7);
    }
  });
});
