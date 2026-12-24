import { decodeClip, download, loadClip, loadJson } from './loader.js';
import { AudioClock } from './timeline.js';

const BASE = `${import.meta.env?.BASE_URL ?? '/'}audio`;
const ROOM = 0.84;
const NOW = 0.004;

// Owns the audio graph:  backing ─┐
//                        notes  ──┼─> room + dry ─> limiter ─> speakers
//                        effects ─┘
export class AudioEngine {
  constructor(settings) {
    this.settings = settings;
    this.ctx = null;
    this.songs = new Map();
    this.voices = new Set();
    this.preview = null;
    // Small and needed by every screen, so fetched before the first tap allows any sound.
    this.early = this.fetchShared();
    this.early.catch(() => {});
  }

  get ready() {
    return this.ctx?.state === 'running';
  }

  // Must first be called from a tap, click or key press. `shared` settles later.
  async wake() {
    if (!this.ctx) this.build();
    if (!this.shared) {
      this.shared = this.loadShared();
      // Forget a failed load so the next tap tries again.
      this.shared.catch(() => { this.shared = null; });
    }
    if (this.ctx.state !== 'running') {
      await this.ctx.resume();
      this.clock.reset();
    }
  }

  build() {
    const Context = window.AudioContext || window.webkitAudioContext;
    this.ctx = new Context({ latencyHint: 'interactive' });
    this.clock = new AudioClock(this.ctx);
    const { ctx } = this;
    this.limiter = new DynamicsCompressorNode(ctx, { threshold: -3, knee: 2, ratio: 16, attack: 0.002, release: 0.16 });
    this.limiter.connect(ctx.destination);
    this.master = new GainNode(ctx, { gain: 0.8 });
    this.master.connect(this.limiter);
    this.room = new ConvolverNode(ctx, { disableNormalization: true });
    this.roomLevel = new GainNode(ctx, { gain: ROOM });
    this.room.connect(this.roomLevel).connect(this.master);
    const bus = (level, wet) => {
      const node = new GainNode(ctx, { gain: level });
      node.connect(this.master);
      if (wet) {
        const send = new GainNode(ctx, { gain: wet });
        node.connect(send).connect(this.room);
      }
      return node;
    };
    this.music = bus(this.settings.music, 1);
    this.notes = bus(this.settings.notes, 1);
    this.effects = bus(this.settings.effects, 0.35);
    this.dryPreview = bus(this.settings.music, 0);
  }

  fetchShared() {
    return Promise.all([download(`${BASE}/room.mp3`), download(`${BASE}/interface.mp3`), loadJson(`${BASE}/interface.json`)]);
  }

  async loadShared() {
    const [roomBytes, clipBytes, spans] = await this.early.catch(() => this.fetchShared());
    const [room, clip] = await Promise.all([decodeClip(this.ctx, roomBytes), decodeClip(this.ctx, clipBytes)]);
    const from = Math.round(room.start * room.buffer.sampleRate);
    const impulse = this.ctx.createBuffer(2, room.buffer.length - from, room.buffer.sampleRate);
    for (let ch = 0; ch < 2; ch += 1) {
      impulse.copyToChannel(room.buffer.getChannelData(Math.min(ch, room.buffer.numberOfChannels - 1)).subarray(from), ch);
    }
    this.room.buffer = impulse;
    this.sounds = { clip, spans };
  }

  setLevel(name, value) {
    this.settings[name] = value;
    if (!this.ctx) return;
    this[name].gain.setTargetAtTime(value, this.ctx.currentTime, 0.02);
    if (name === 'music') this.dryPreview.gain.setTargetAtTime(value, this.ctx.currentTime, 0.02);
  }

  effect(name, { level = 1, at = 0, rate = 1 } = {}) {
    if (!this.sounds || !this.ready) return;
    const [offset, length] = this.sounds.spans[name];
    const source = new AudioBufferSourceNode(this.ctx, { buffer: this.sounds.clip.buffer, playbackRate: rate });
    const gain = new GainNode(this.ctx, { gain: level });
    source.connect(gain).connect(this.effects);
    source.start(at || this.ctx.currentTime, this.sounds.clip.start + offset, length);
    source.onended = () => gain.disconnect();
  }

  fetchSong(id) {
    const control = new AbortController();
    const job = { id, control, report: () => {} };
    const share = [0, 0];
    job.bytes = Promise.all(['backing', 'melody'].map((name, i) => download(`${BASE}/${id}/${name}.mp3`, {
      signal: control.signal,
      onProgress: (p) => {
        share[i] = p;
        job.report((share[0] + share[1]) / 2);
      },
    })));
    job.bytes.catch(() => {});
    return job;
  }

  // Starts downloading a piece the player is lingering on, dropping any earlier guess.
  prefetch(id) {
    if (this.ahead?.id === id) return;
    this.ahead?.control.abort();
    this.ahead = this.songs.has(id) || navigator.connection?.saveData ? null : this.fetchSong(id);
  }

  async loadSong(id, onProgress = () => {}) {
    if (this.songs.has(id)) {
      const kept = this.songs.get(id);
      this.songs.delete(id);
      this.songs.set(id, kept);
      return kept;
    }
    const early = this.ahead?.id === id ? this.ahead : null;
    this.ahead = null;
    const job = early || this.fetchSong(id);
    job.report = onProgress;
    const bytes = early ? job.bytes.catch(() => {
      const again = this.fetchSong(id);
      again.report = onProgress;
      return again.bytes;
    }) : job.bytes;
    const entry = bytes.then((files) => Promise.all(files.map((file) => decodeClip(this.ctx, file))))
      .then(([backing, melody]) => ({ backing, melody }));
    this.songs.set(id, entry);
    entry.catch(() => this.songs.delete(id));
    // Decoded audio is large; keep only the current piece and the one before it.
    while (this.songs.size > 2) this.songs.delete(this.songs.keys().next().value);
    return entry;
  }

  // Starts the accompaniment so that song position `position` sounds at audio time `at`.
  startBacking(clip, at, position, fade = 0.02) {
    this.stopBacking(0.02);
    const source = new AudioBufferSourceNode(this.ctx, { buffer: clip.buffer });
    const gain = new GainNode(this.ctx, { gain: 0 });
    source.connect(gain).connect(this.music);
    const when = position < 0 ? at - position : at;
    const from = Math.max(position, 0);
    gain.gain.setValueAtTime(0, when);
    gain.gain.linearRampToValueAtTime(1, when + fade);
    source.start(when, clip.start + from);
    this.backing = { source, gain };
  }

  stopBacking(fade = 0.12) {
    if (!this.backing) return;
    const { source, gain } = this.backing;
    this.backing = null;
    const t = this.ctx.currentTime;
    gain.gain.cancelScheduledValues(t);
    gain.gain.setTargetAtTime(0, t, fade / 3);
    source.stop(t + fade * 2);
    source.onended = () => gain.disconnect();
  }

  // Sounds one melody tone. `at` and `until` are audio times.
  playTone(clip, spans, tone, { at = 0, until, level = 1, bright = 0 } = {}) {
    const { ctx } = this;
    const [offset, length, root] = spans[tone.span];
    const rate = 2 ** ((tone.midi - root) / 12);
    const start = Math.max(at, ctx.currentTime + NOW);
    const source = new AudioBufferSourceNode(ctx, { buffer: clip.buffer, playbackRate: rate });
    const gain = new GainNode(ctx, { gain: tone.gain * level });
    source.connect(gain).connect(this.notes);
    source.start(start, clip.start + offset, length);
    const voice = { source, gain, start, level: tone.gain * level, midi: tone.midi };
    if (until !== undefined) this.release(voice, Math.max(until, start + 0.08));
    if (bright > 0) {
      // A trace of the note's own octave, so a perfect touch shimmers in tune.
      const upper = new AudioBufferSourceNode(ctx, { buffer: clip.buffer, playbackRate: rate * 2 });
      const veil = new GainNode(ctx, { gain: 0 });
      veil.gain.setValueAtTime(tone.gain * bright, start);
      veil.gain.setTargetAtTime(0, start + 0.05, 0.22);
      upper.connect(veil).connect(this.notes);
      upper.start(start, clip.start + offset, Math.min(length, 2));
      upper.onended = () => veil.disconnect();
    }
    this.voices.add(voice);
    source.onended = () => {
      gain.disconnect();
      this.voices.delete(voice);
    };
    return voice;
  }

  release(voice, at = this.ctx.currentTime) {
    const time = Math.max(at, this.ctx.currentTime);
    const damp = Math.min(Math.max(0.2 - (voice.midi - 48) * 0.0026, 0.07), 0.2);
    voice.gain.gain.cancelScheduledValues(time);
    voice.gain.gain.setValueAtTime(voice.level, time);
    voice.gain.gain.setTargetAtTime(0, time, damp * 0.55);
    voice.source.stop(time + damp * 4);
  }

  silence(fade = 0.1) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    for (const voice of this.voices) {
      voice.gain.gain.cancelScheduledValues(t);
      voice.gain.gain.setTargetAtTime(0, t, fade / 3);
      voice.source.stop(t + fade * 2);
    }
    this.voices.clear();
  }

  async startPreview(id) {
    if (!this.ready || this.preview?.id === id) return;
    this.stopPreview();
    const token = { id };
    this.preview = token;
    this.previews ||= new Map();
    if (!this.previews.has(id)) this.previews.set(id, loadClip(this.ctx, `${BASE}/${id}/preview.mp3`));
    let clip;
    try {
      clip = await this.previews.get(id);
    } catch {
      this.previews.delete(id);
      return;
    }
    if (this.preview !== token) return;
    const source = new AudioBufferSourceNode(this.ctx, { buffer: clip.buffer });
    const gain = new GainNode(this.ctx, { gain: 0 });
    source.connect(gain).connect(this.dryPreview);
    gain.gain.setTargetAtTime(0.75, this.ctx.currentTime, 0.12);
    source.start(0, clip.start);
    source.onended = () => {
      gain.disconnect();
      if (this.preview === token) this.preview = null;
    };
    Object.assign(token, { source, gain, began: this.ctx.currentTime, length: clip.buffer.duration - clip.start });
  }

  stopPreview(fade = 0.35) {
    const now = this.preview;
    this.preview = null;
    if (!now?.source) return;
    const t = this.ctx.currentTime;
    now.gain.gain.cancelScheduledValues(t);
    now.gain.gain.setTargetAtTime(0, t, fade / 3);
    now.source.stop(t + fade * 2);
  }
}
