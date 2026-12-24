// Maps the page clock, which stamps input events and frames, onto the audio clock,
// which decides what the player hears. Song position is always derived, never counted.

export class AudioClock {
  constructor(ctx, now = () => performance.now()) {
    this.ctx = ctx;
    this.now = now;
    this.offset = null;
    this.latency = readLatency(ctx);
  }

  reset() {
    this.offset = null;
  }

  // Call once per frame. The audio clock advances in blocks, so single readings
  // jitter by a few milliseconds; a slow filter removes that without adding drift.
  sample() {
    const measured = this.ctx.currentTime - this.now() / 1000;
    if (this.offset === null || Math.abs(measured - this.offset) > 0.03) this.offset = measured;
    else this.offset += (measured - this.offset) * 0.06;
    this.latency += (readLatency(this.ctx) - this.latency) * 0.05;
  }

  audioTimeAt(pageMs) {
    if (this.offset === null) this.sample();
    return pageMs / 1000 + this.offset;
  }

  // The audio time leaving the speakers at a given page time.
  heardTimeAt(pageMs) {
    return this.audioTimeAt(pageMs) - this.latency;
  }
}

function readLatency(ctx) {
  const value = ctx.outputLatency || ctx.baseLatency || 0;
  return Math.min(Math.max(value, 0), 0.35);
}

export class Transport {
  constructor(clock) {
    this.clock = clock;
    this.running = false;
    this.origin = 0;
    this.held = 0;
  }

  // Song position `position` will be reached at audio time `at`.
  start(at, position = 0) {
    this.origin = at - position;
    this.running = true;
  }

  pause(pageMs = this.clock.now()) {
    if (this.running) this.held = this.heardAt(pageMs);
    this.running = false;
    return this.held;
  }

  // Where the listener is in the song at a page timestamp.
  heardAt(pageMs) {
    return this.running ? this.clock.heardTimeAt(pageMs) - this.origin : this.held;
  }

  audioTimeOf(songTime) {
    return this.origin + songTime;
  }
}
