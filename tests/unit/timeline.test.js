import { describe, expect, it } from 'vitest';
import { AudioClock, Transport } from '../../src/audio/timeline.js';
import { Judge } from '../../src/game/judge.js';

// A page clock and an audio clock that advances in 128-frame blocks, as real ones do.
function rig({ latency = 0.02, rate = 48000 } = {}) {
  let ms = 5000;
  let audio = 0;
  let suspended = false;
  const ctx = {
    outputLatency: latency,
    get currentTime() {
      return Math.floor((audio * rate) / 128) * (128 / rate);
    },
  };
  const clock = new AudioClock(ctx, () => ms);
  return {
    ctx,
    clock,
    transport: new Transport(clock),
    now: () => ms,
    suspend: (v) => { suspended = v; },
    run(seconds) {
      ms += seconds * 1000;
      if (!suspended) audio += seconds;
    },
    frames(seconds, fps, each = () => {}) {
      const n = Math.round(seconds * fps);
      for (let i = 0; i < n; i += 1) {
        ms += 1000 / fps;
        if (!suspended) audio += 1 / fps;
        clock.sample();
        each();
      }
    },
  };
}

describe('song position', () => {
  it('follows the audio clock less output latency', () => {
    const r = rig({ latency: 0.05 });
    r.clock.sample();
    r.transport.start(r.ctx.currentTime + 1);
    r.frames(3, 60);
    expect(r.transport.heardAt(r.now())).toBeCloseTo(1.95, 2);
  });

  it.each([24, 30, 60, 120, 144])('is the same at %i frames per second', (fps) => {
    const r = rig();
    r.clock.sample();
    r.transport.start(0);
    r.frames(20, fps);
    expect(Math.abs(r.transport.heardAt(r.now()) - 19.98)).toBeLessThan(0.004);
  });

  it('advances smoothly although the audio clock moves in blocks', () => {
    const r = rig({ rate: 44100 });
    r.clock.sample();
    r.transport.start(0);
    r.frames(1, 120);
    let previous = r.transport.heardAt(r.now());
    r.frames(2, 120, () => {
      const at = r.transport.heardAt(r.now());
      expect(Math.abs(at - previous - 1 / 120)).toBeLessThan(0.0006);
      previous = at;
    });
  });

  it('ignores a single bad reading but follows a real change', () => {
    let audio = 0;
    let ms = 0;
    const clock = new AudioClock({ get currentTime() { return audio; }, outputLatency: 0 }, () => ms);
    const tick = (slip = 0) => {
      ms += 16;
      audio += 0.016;
      audio += slip;
      clock.sample();
      audio -= slip;
    };
    for (let i = 0; i < 60; i += 1) tick();
    const before = clock.heardTimeAt(ms) - audio;
    tick(0.08);
    expect(Math.abs(clock.heardTimeAt(ms) - audio - before)).toBeLessThan(0.001);
    audio += 0.2;
    for (let i = 0; i < 6; i += 1) tick();
    expect(Math.abs(clock.heardTimeAt(ms) - audio)).toBeLessThan(0.003);
  });

  it('places an input event by its own timestamp, not by when it is handled', () => {
    const r = rig();
    r.clock.sample();
    r.transport.start(0);
    r.frames(2, 60);
    const stamp = r.now();
    const position = r.transport.heardAt(stamp);
    r.run(0.03);
    expect(r.transport.heardAt(stamp)).toBeCloseTo(position, 6);
  });
});

describe('pause and resume', () => {
  it('freezes, then continues without drift over many cycles', () => {
    const r = rig();
    r.clock.sample();
    r.transport.start(r.ctx.currentTime);
    r.frames(1, 60);
    for (let i = 0; i < 25; i += 1) {
      const held = r.transport.pause();
      r.frames(0.7, 60);
      expect(r.transport.heardAt(r.now())).toBe(held);
      const when = r.ctx.currentTime + 0.1;
      r.transport.start(when, held);
      r.frames(0.1 + 0.02 + 0.5, 60);
      expect(Math.abs(r.transport.heardAt(r.now()) - held - 0.5)).toBeLessThan(0.02);
    }
  });

  it('judges nothing while paused', () => {
    const r = rig();
    r.clock.sample();
    r.transport.start(r.ctx.currentTime);
    const judge = new Judge([{ time: 1.2, lane: 0, duration: 0 }]);
    r.frames(1, 60);
    r.transport.pause();
    r.frames(10, 60, () => expect(judge.advance(r.transport.heardAt(r.now()))).toHaveLength(0));
    expect(judge.isWaiting(0)).toBe(true);
  });

  it('recovers when the audio context was suspended by the system', () => {
    const r = rig();
    r.clock.sample();
    r.transport.start(r.ctx.currentTime);
    r.frames(1, 60);
    r.suspend(true);
    r.frames(4, 60);
    r.suspend(false);
    r.clock.reset();
    r.frames(1, 60);
    expect(r.transport.heardAt(r.now())).toBeCloseTo(1.98, 1);
  });
});

describe('calibration', () => {
  it('turns a consistently late player into a perfect one', () => {
    const judge = () => new Judge([{ time: 1, lane: 0, duration: 0 }]);
    const tap = 1.08;
    expect(judge().press(0, tap)[0].grade).toBe('great');
    expect(judge().press(0, tap - 0.08)[0].grade).toBe('perfect');
  });
});

describe('at another speed', () => {
  const rolling = (rate, latency = 0.05) => {
    const r = rig({ latency });
    r.clock.sample();
    r.transport.rate = rate;
    r.transport.start(r.ctx.currentTime + 1, 4);
    return r;
  };

  it.each([0.5, 0.75, 1, 1.5])('runs %f song seconds to each real one, less latency', (rate) => {
    const r = rolling(rate);
    r.frames(3, 60);
    expect(r.transport.heardAt(r.now())).toBeCloseTo(4 + 1.95 * rate, 2);
    expect(r.transport.songTimeAt(r.transport.audioTimeOf(7.25))).toBeCloseTo(7.25, 9);
    expect(r.transport.audioTimeOf(4)).toBeCloseTo(1, 2);
  });

  it('holds its place through pause and resume', () => {
    const r = rolling(0.5);
    r.frames(3, 60);
    const held = r.transport.pause();
    r.frames(2, 60);
    expect(r.transport.heardAt(r.now())).toBe(held);
    r.transport.start(r.ctx.currentTime + 0.2, held);
    r.frames(1.25, 60);
    expect(r.transport.heardAt(r.now())).toBeCloseTo(held + 0.5, 2);
  });

  it('changes speed without a jump, and only once the change is heard', () => {
    const r = rolling(1, 0.1);
    r.frames(3, 60);
    const before = r.transport.heardAt(r.now());
    const at = r.ctx.currentTime;
    const scheduled = r.transport.songTimeAt(at);
    r.transport.rate = 0.5;
    expect(r.transport.heardAt(r.now())).toBeCloseTo(before, 3);
    expect(r.transport.songTimeAt(at)).toBeCloseTo(scheduled, 9);
    expect(r.transport.audioTimeOf(before)).toBeCloseTo(r.transport.priorOrigin + before, 9);
    r.frames(2, 60);
    // A tenth of a second of the old speed was still on its way to the speakers.
    expect(r.transport.heardAt(r.now())).toBeCloseTo(before + 0.1 + 1.9 * 0.5, 2);
    expect(r.transport.songTimeAt(r.transport.audioTimeOf(scheduled + 1))).toBeCloseTo(scheduled + 1, 9);
  });

  it('takes a new speed while stopped from the next start', () => {
    const r = rig();
    r.transport.rate = 0.6;
    r.transport.start(10, 2);
    expect(r.transport.songTimeAt(11)).toBeCloseTo(2.6, 9);
  });
});
