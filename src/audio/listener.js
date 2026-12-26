import ListenerWorker from './listener.worker.js?worker&inline';

const KEPT = 12;
const tracks = new Map();
const waiting = new Map();
let worker = null;
let next = 0;

function ask(task, given) {
  if (!worker) {
    worker = new ListenerWorker();
    worker.onmessage = ({ data: { id, result, error } }) => {
      const asked = waiting.get(id);
      waiting.delete(id);
      if (result) asked?.done(result);
      else asked?.fail(new Error(error));
    };
    worker.onerror = () => {
      for (const { fail } of waiting.values()) fail(new Error('The listener stopped'));
      waiting.clear();
      worker = null;
    };
  }
  next += 1;
  const id = next;
  return new Promise((done, fail) => {
    waiting.set(id, { done, fail });
    worker.postMessage({ id, task, given }, given.channels.map((c) => c.buffer));
  });
}

// What the picture follows during a piece. Worked out once per piece, away from the main
// thread; null when that is not possible, and the picture then moves by itself.
export function trackFor(key, { data, backing }) {
  if (!tracks.has(key)) {
    const { buffer, start } = backing;
    const channels = Array.from({ length: Math.min(2, buffer.numberOfChannels) }, (_, i) => buffer.getChannelData(i).slice());
    const melody = data.recording ? [] : data.melody.map(({ time, ring, midi, velocity }) => ({ time, ring, midi, velocity }));
    const track = Promise.resolve()
      .then(() => ask('listen', { channels, sampleRate: buffer.sampleRate, start, duration: data.length ?? data.duration, melody, phrases: data.phrases }))
      .catch((error) => {
        console.error(error);
        tracks.delete(key);
        return null;
      });
    tracks.set(key, track);
    if (tracks.size > KEPT) tracks.delete(tracks.keys().next().value);
  }
  return tracks.get(key);
}

let slowed = { key: null, clip: null };

// The accompaniment at another speed and the same pitch, as a clip whose music starts at 0.
// Only the latest is kept: a slowed piece is large.
export function slowClip(ctx, key, { buffer, start }, rate) {
  if (rate === 1) return Promise.resolve({ buffer, start });
  const wanted = `${key} ${rate}`;
  if (slowed.key !== wanted) {
    const first = Math.round(start * buffer.sampleRate);
    const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i).slice(first));
    const clip = ask('stretch', { channels, sampleRate: buffer.sampleRate, rate }).then((parts) => {
      const result = new AudioBuffer({ numberOfChannels: parts.length, length: parts[0].length, sampleRate: buffer.sampleRate });
      parts.forEach((part, i) => result.copyToChannel(part, i));
      return { buffer: result, start: 0 };
    });
    clip.catch(() => { if (slowed.key === wanted) slowed = { key: null, clip: null }; });
    slowed = { key: wanted, clip };
  }
  return slowed.clip;
}
