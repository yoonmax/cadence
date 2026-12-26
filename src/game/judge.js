// Decides what every press and release was worth. Knows only song time, so it can be
// driven by the live transport or by a test with a hand-cranked clock.

export const WINDOWS = { perfect: 0.045, great: 0.095, good: 0.15 };
const RELEASE_GRACE = 0.18;

const WAITING = 0;
const HOLDING = 1;
const DONE = 2;

export class Judge {
  // `first` to `end` judges part of a chart while indexes stay those of the whole.
  constructor(notes, { windows = WINDOWS, leniency = 1, first = 0, end = notes.length } = {}) {
    this.notes = notes;
    this.windows = {
      perfect: windows.perfect * leniency,
      great: windows.great * leniency,
      good: windows.good * leniency,
    };
    this.state = new Uint8Array(notes.length).fill(DONE);
    this.lanes = [[], [], [], []];
    for (let i = first; i < end; i += 1) {
      this.state[i] = WAITING;
      this.lanes[notes[i].lane].push(i);
    }
    this.next = [0, 0, 0, 0];
    this.holding = [-1, -1, -1, -1];
    this.remaining = end - first;
  }

  grade(delta) {
    const off = Math.abs(delta);
    if (off <= this.windows.perfect) return 'perfect';
    if (off <= this.windows.great) return 'great';
    if (off <= this.windows.good) return 'good';
    return null;
  }

  // The note a press in this lane would claim, or -1.
  candidate(lane, time) {
    const queue = this.lanes[lane];
    const at = this.next[lane];
    if (at >= queue.length) return -1;
    const delta = time - this.notes[queue[at]].time;
    if (delta < -this.windows.good) return -1;
    return queue[at];
  }

  press(lane, time) {
    const events = this.advance(time);
    if (this.holding[lane] >= 0) this.finishHold(lane, time, events);
    const queue = this.lanes[lane];
    let index = this.candidate(lane, time);
    if (index >= 0) {
      // With fast repeats a late press may really belong to the following note.
      const following = queue[this.next[lane] + 1];
      const late = time - this.notes[index].time;
      const spacing = following === undefined ? 0 : this.notes[following].time - this.notes[index].time;
      if (following !== undefined && late > Math.min(this.windows.great, spacing * 0.6) && this.notes[following].time - time < late * 0.6
        && this.notes[following].time - time <= this.windows.good) {
        this.miss(index, events);
        index = following;
      }
      const note = this.notes[index];
      const delta = time - note.time;
      this.next[lane] += 1;
      if (note.duration) {
        this.state[index] = HOLDING;
        this.holding[lane] = index;
      } else {
        this.settle(index);
      }
      events.push({ type: 'hit', index, note, delta, grade: this.grade(delta) });
      return events;
    }
    const crowded = [0, 1, 2, 3].some((other) => other !== lane && this.candidate(other, time) >= 0);
    events.push({ type: 'stray', lane, slip: crowded });
    return events;
  }

  release(lane, time) {
    const events = this.advance(time);
    if (this.holding[lane] >= 0) this.finishHold(lane, time, events);
    return events;
  }

  // Let go of every sustained note without penalty, used when the game pauses.
  suspend(time) {
    const events = [];
    for (let lane = 0; lane < 4; lane += 1) {
      if (this.holding[lane] >= 0) this.finishHold(lane, time, events, true);
    }
    return events;
  }

  advance(time) {
    const events = [];
    for (let lane = 0; lane < 4; lane += 1) {
      const held = this.holding[lane];
      if (held >= 0 && time >= this.notes[held].time + this.notes[held].duration) this.finishHold(lane, time, events);
      const queue = this.lanes[lane];
      while (this.next[lane] < queue.length && time - this.notes[queue[this.next[lane]]].time > this.windows.good) {
        this.miss(queue[this.next[lane]], events);
      }
    }
    return events;
  }

  // Puts the events of one judgement in the order they came due, for rules where order matters.
  order(events, time) {
    return events.sort((a, b) => this.due(a, time) - this.due(b, time));
  }

  due({ type, note }, time) {
    if (type === 'miss') return Math.min(note.time + this.windows.good, time);
    if (type === 'holdEnd') return Math.min(note.time + note.duration, time);
    return time;
  }

  miss(index, events) {
    const note = this.notes[index];
    this.next[note.lane] += 1;
    this.settle(index);
    events.push({ type: 'miss', index, note });
  }

  finishHold(lane, time, events, forgiven = false) {
    const index = this.holding[lane];
    const note = this.notes[index];
    const held = Math.min(Math.max((time - note.time) / note.duration, 0), 1);
    const clean = forgiven || time >= note.time + note.duration - RELEASE_GRACE;
    this.holding[lane] = -1;
    this.settle(index);
    events.push({ type: 'holdEnd', index, note, held: clean ? 1 : held, clean });
  }

  settle(index) {
    if (this.state[index] !== DONE) this.remaining -= 1;
    this.state[index] = DONE;
  }

  isWaiting(index) {
    return this.state[index] === WAITING;
  }

  isHolding(index) {
    return this.state[index] === HOLDING;
  }

  get finished() {
    return this.remaining === 0;
  }
}
