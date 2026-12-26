// Maps the page clock, which stamps input events and frames, onto the audio clock,
// which decides what the player hears. Song position is always derived, never counted.

const STRAYS = 4;

export class AudioClock {
  constructor(ctx, now = () => performance.now()) {
    this.ctx = ctx;
    this.now = now;
    this.offset = null;
    this.strays = 0;
    this.latency = readLatency(ctx);
  }

  reset() {
    this.offset = null;
  }

  // Call once per frame. The audio clock advances in blocks, so single readings
  // jitter by a few milliseconds; a slow filter removes that without adding drift. One
  // reading far from the rest is a hiccup to ignore; several in a row mean the clock moved.
  sample() {
    const measured = this.ctx.currentTime - this.now() / 1000;
    const gap = Math.abs(measured - this.offset);
    this.strays = gap > 0.03 ? this.strays + 1 : 0;
    if (this.offset === null || this.strays >= STRAYS) {
      this.offset = measured;
      this.strays = 0;
    } else if (!this.strays) this.offset += (measured - this.offset) * 0.06;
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

// Song position runs `rate` song seconds to every real one, so practice can slow a piece down.
// Output latency is real time: it is taken off the audio clock before the rate is applied.
export class Transport {
  constructor(clock) {
    this.clock = clock;
    this.running = false;
    this.origin = 0;      // audio time at which the song's zero sounds
    this.held = 0;
    this.speed = 1;
    // A change of rate is heard only once it reaches the speakers; until then the old one applies.
    this.since = -Infinity;
    this.priorOrigin = 0;
    this.priorSpeed = 1;
  }

  get rate() {
    return this.speed;
  }

  set rate(value) {
    this.setRate(value);
  }

  // From audio time `at` the song moves at the new rate, without jumping.
  setRate(rate, at = this.clock.ctx.currentTime) {
    if (!(rate > 0) || rate === this.speed) return;
    if (this.running) {
      const position = this.songTimeAt(at);
      this.priorOrigin = this.origin;
      this.priorSpeed = this.speed;
      this.since = at;
      this.origin = at - position / rate;
    }
    this.speed = rate;
  }

  // Song position `position` will be reached at audio time `at`.
  start(at, position = 0) {
    this.origin = at - position / this.speed;
    this.since = -Infinity;
    this.running = true;
  }

  pause(pageMs = this.clock.now()) {
    if (this.running) this.held = this.heardAt(pageMs);
    this.running = false;
    return this.held;
  }

  // Where the listener is in the song at a page timestamp.
  heardAt(pageMs) {
    return this.running ? this.songTimeAt(this.clock.heardTimeAt(pageMs)) : this.held;
  }

  songTimeAt(audioTime) {
    if (audioTime < this.since) return (audioTime - this.priorOrigin) * this.priorSpeed;
    return (audioTime - this.origin) * this.speed;
  }

  audioTimeOf(songTime) {
    if (songTime < (this.since - this.origin) * this.speed) return this.priorOrigin + songTime / this.priorSpeed;
    return this.origin + songTime / this.speed;
  }
}
