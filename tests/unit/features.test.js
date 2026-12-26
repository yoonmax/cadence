import { describe, expect, it } from 'vitest';
import { RATE, listen } from '../../src/audio/features.js';

const SR = 48000;

function sound(seconds, voice) {
  const out = new Float32Array(Math.round(seconds * SR));
  for (let i = 0; i < out.length; i += 1) out[i] = voice(i / SR);
  return out;
}
const near = (list, time) => Math.max(...list.slice(Math.max(0, Math.round(time * RATE) - 1), Math.round(time * RATE) + 2));

describe('listening to a piece', () => {
  it('hears attacks when they happen, measured from where the music starts', () => {
    const hits = [1, 2.5, 4, 5.5];
    const lead = 0.3;
    const audio = sound(7.5, (t) => hits.reduce((sum, at) => {
      const since = t - lead - at;
      return sum + (since < 0 ? 0 : 0.6 * Math.exp(-since * 9) * Math.sin(2 * Math.PI * 440 * since));
    }, 0));
    const track = listen({ channels: [audio], sampleRate: SR, start: lead, duration: 7 });
    for (const at of hits) expect(near(track.onset, at)).toBeGreaterThan(150);
    for (const at of [0.5, 1.8, 3.2, 4.8]) expect(near(track.onset, at)).toBeLessThan(25);
  });

  it('tells low sounds from high ones', () => {
    const audio = sound(8, (t) => 0.4 * Math.sin(2 * Math.PI * (t < 4 ? 80 : 4000) * t));
    const track = listen({ channels: [audio, audio], sampleRate: SR, duration: 8 });
    expect(track.bass[100]).toBeGreaterThan(200);
    expect(track.treble[100]).toBeLessThan(30);
    expect(track.bass[300]).toBeLessThan(30);
    expect(track.treble[300]).toBeGreaterThan(200);
  });

  it('finds the moment a piece opens up, and rises toward it', () => {
    const turn = 20;
    const audio = sound(40, (t) => {
      const beat = t % 0.5;
      const kick = Math.exp(-beat * 14) * Math.sin(2 * Math.PI * 60 * beat);
      return t < turn ? 0.05 * Math.sin(2 * Math.PI * 500 * t) : 0.7 * kick + 0.2 * Math.sin(2 * Math.PI * 500 * t);
    });
    const track = listen({ channels: [audio], sampleRate: SR, duration: 40 });
    expect(track.drops).toHaveLength(1);
    expect(Math.abs(track.drops[0] - turn)).toBeLessThan(0.06);
    expect(track.build[(turn - 1) * RATE]).toBeGreaterThan(150);
    expect(track.build[(turn - 12) * RATE]).toBeLessThan(40);
    expect(track.energy[30 * RATE]).toBeGreaterThan(track.energy[10 * RATE] + 120);
  });

  it('includes what the player performs', () => {
    const silence = new Float32Array(SR * 6);
    const melody = [{ time: 2, ring: 0.5, midi: 40, velocity: 100 }, { time: 4, ring: 0.5, midi: 90, velocity: 100 }];
    const track = listen({ channels: [silence], sampleRate: SR, duration: 6, melody });
    expect(near(track.onset, 2)).toBeGreaterThan(200);
    expect(track.bass[2 * RATE + 1]).toBeGreaterThan(track.treble[2 * RATE + 1]);
    expect(track.treble[4 * RATE + 1]).toBeGreaterThan(track.bass[4 * RATE + 1]);
  });

  it('survives silence and music shorter than a window', () => {
    for (const seconds of [0.005, 3]) {
      const track = listen({ channels: [new Float32Array(Math.ceil(SR * seconds))], sampleRate: SR, duration: seconds });
      expect(track.drops).toEqual([]);
      expect(track.level.every(Number.isFinite)).toBe(true);
    }
  });
});
