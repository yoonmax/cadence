import { decodeClip, download, loadClip, loadJson } from './loader.js';
import { AudioClock } from './timeline.js';
import { unpackSong } from '../game/song.js';

const BASE = `${import.meta.env?.BASE_URL ?? '/'}audio`;
const ROOM = 0.84;
const NOW = 0.004;

// Owns the audio graph:  backing ─┐
//                        notes  ──┼─> room + dry ─> limiter ─> speakers
//                        effects ─┤
//                        feedback ┘
// A finished recording already has its own space around it, so it skips the room.
export class AudioEngine {
  constructor(settings, versions = {}) {
    this.settings = settings;
    this.ctx = null;
    this.songs = new Map();
    this.samples = new Map();
    this.versions = versions;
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
    this.feedback = bus(this.settings.feedback, 0.6);
    this.finished = bus(this.settings.music, 0);
  }

  fetchShared() {
    return Promise.all([download(`${BASE}/room.mp3`), download(`${BASE}/interface.mp3`), loadJson(`${BASE}/interface.json`), download(`${BASE}/palette.mp3`), loadJson(`${BASE}/palette.json`)]);
  }

  async loadShared() {
    const [roomBytes, clipBytes, spans, paletteBytes, paletteSpans] = await this.early.catch(() => this.fetchShared());
    const [room, clip, palette] = await Promise.all([roomBytes, clipBytes, paletteBytes].map((bytes) => decodeClip(this.ctx, bytes)));
    const from = Math.round(room.start * room.buffer.sampleRate);
    const impulse = this.ctx.createBuffer(2, room.buffer.length - from, room.buffer.sampleRate);
    for (let ch = 0; ch < 2; ch += 1) {
      impulse.copyToChannel(room.buffer.getChannelData(Math.min(ch, room.buffer.numberOfChannels - 1)).subarray(from), ch);
    }
    this.room.buffer = impulse;
    this.sounds = {};
    for (const [name, span] of Object.entries(spans)) this.sounds[name] = { clip, span, bus: this.effects };
    // The third entry says a sound answers play rather than the interface.
    for (const [name, span] of Object.entries(paletteSpans)) this.sounds[name] = { clip: palette, span, bus: span[2] ? this.feedback : this.effects };
  }

  setLevel(name, value) {
    this.settings[name] = value;
    if (!this.ctx) return;
    this[name].gain.setTargetAtTime(value, this.ctx.currentTime, 0.02);
    if (name === 'music') this.finished.gain.setTargetAtTime(value, this.ctx.currentTime, 0.02);
  }

  effect(name, { level = 1, at = 0, rate = 1 } = {}) {
    const sound = this.sounds?.[name];
    if (!sound || !this.ready) return;
    const { clip, span: [offset, length], bus } = sound;
    const source = new AudioBufferSourceNode(this.ctx, { buffer: clip.buffer, playbackRate: rate });
    const gain = new GainNode(this.ctx, { gain: level });
    source.connect(gain).connect(bus);
    source.start(at || this.ctx.currentTime, clip.start + offset, length);
    source.onended = () => gain.disconnect();
  }

  // Tagged with the build it came from, so a cache can never serve an older one.
  url(path, version = this.versions[path.split('/')[0]]) {
    return `${BASE}/${path}${version ? `?v=${version}` : ''}`;
  }

  // A piece is its chart, its accompaniment and the piano recordings its tune is played on,
  // which it shares with every other piece.
  fetchSong(id) {
    const control = new AbortController();
    // Imported music comes from this device: `local(id)` resolves to { chart, audio } or is absent.
    const own = this.local?.(id);
    if (own) return { id, control, report: () => {}, files: Promise.resolve(own).then(({ chart, audio }) => [chart, audio, [], true]) };
    const { signal } = control;
    const job = { id, control, report: () => {} };
    let backing = 0;
    let piano = 0;
    let share = 0.4;
    const report = () => job.report(backing * (1 - share) + piano * share);
    const accompaniment = download(this.url(`${id}/backing.mp3`), {
      signal,
      onProgress: (p) => {
        backing = p;
        report();
      },
    });
    const chart = loadJson(this.url(`${id}/song.json`), { signal });
    const keys = chart.then(({ samples }) => {
      let done = 0;
      if (!samples.length) share = 0;
      return Promise.all(samples.map(async (name) => {
        const bytes = this.samples.has(name) ? null : await download(this.url(`piano/${name}.mp3`), { signal });
        done += 1;
        piano = done / samples.length;
        report();
        return bytes;
      }));
    });
    job.files = Promise.all([chart, accompaniment, keys]);
    job.files.catch(() => {});
    return job;
  }

  async decodeSong([data, backing, keys, own = false]) {
    const [clip, ...piano] = await Promise.all([
      own ? this.ctx.decodeAudioData(backing).then((buffer) => ({ buffer, start: 0 })) : decodeClip(this.ctx, backing),
      ...data.samples.map((name, i) => {
        if (!this.samples.has(name)) {
          const bytes = keys[i] ? Promise.resolve(keys[i]) : download(this.url(`piano/${name}.mp3`));
          const clip = bytes.then((b) => decodeClip(this.ctx, b));
          this.samples.set(name, clip);
          clip.catch(() => this.samples.delete(name));
        }
        return this.samples.get(name);
      }),
    ]);
    return { data: unpackSong(data), backing: clip, piano: piano.map((p, i) => ({ ...p, root: parseInt(data.samples[i], 10) })) };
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
    const files = early ? job.files.catch(() => {
      const again = this.fetchSong(id);
      again.report = onProgress;
      return again.files;
    }) : job.files;
    const entry = files.then((loaded) => this.decodeSong(loaded));
    this.songs.set(id, entry);
    entry.then(() => this.tidy(), () => this.songs.delete(id));
    return entry;
  }

  // Decoded audio is large: keep the current piece, the one before it and their piano.
  async tidy() {
    while (this.songs.size > 2) this.songs.delete(this.songs.keys().next().value);
    const kept = await Promise.all(this.songs.values()).catch(() => null);
    if (!kept) return;
    const needed = new Set(kept.flatMap((song) => song.data.samples));
    for (const name of this.samples.keys()) if (!needed.has(name)) this.samples.delete(name);
  }

  // Starts the accompaniment so that song position `position` sounds at audio time `at`.
  // A clip already slowed to `rate` lasts 1 / rate times as long, so positions in it do too.
  startBacking(clip, at, position, fade = 0.02, bus = this.music, rate = 1) {
    this.stopBacking(0.02);
    const source = new AudioBufferSourceNode(this.ctx, { buffer: clip.buffer });
    const gain = new GainNode(this.ctx, { gain: 0 });
    source.connect(gain).connect(bus);
    const when = position < 0 ? at - position / rate : at;
    const from = Math.max(position, 0) / rate;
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
  playTone(piano, tone, { at = 0, until, level = 1, bright = 0 } = {}) {
    const { ctx } = this;
    const { buffer, start: from, root } = piano[tone.sample];
    const rate = 2 ** ((tone.midi - root) / 12);
    const start = Math.max(at, ctx.currentTime + NOW);
    const source = new AudioBufferSourceNode(ctx, { buffer, playbackRate: rate });
    const gain = new GainNode(ctx, { gain: tone.gain * level });
    source.connect(gain).connect(this.notes);
    source.start(start, from);
    const voice = { source, gain, start, level: tone.gain * level, midi: tone.midi };
    if (until !== undefined) this.release(voice, Math.max(until, start + 0.08));
    if (bright > 0) {
      // A trace of the note's own octave, so a perfect touch shimmers in tune.
      const upper = new AudioBufferSourceNode(ctx, { buffer, playbackRate: rate * 2 });
      const veil = new GainNode(ctx, { gain: 0 });
      veil.gain.setValueAtTime(tone.gain * bright, start);
      veil.gain.setTargetAtTime(0, start + 0.05, 0.22);
      upper.connect(veil).connect(this.notes);
      upper.start(start, from, 2);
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
    // Already fading: starting over would bring it back for a moment.
    if (voice.until <= this.ctx.currentTime) return;
    const time = Math.max(at, this.ctx.currentTime);
    voice.until = time;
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

  // `own` music has no preview file: a stretch from the middle of it is played instead.
  async startPreview(id, own = false) {
    if (!this.ready || this.preview?.id === id) return;
    this.stopPreview();
    const token = { id };
    this.preview = token;
    this.previews ||= new Map();
    if (!own && !this.previews.has(id)) this.previews.set(id, loadClip(this.ctx, this.url(`${id}/preview.mp3`)));
    let clip;
    try {
      clip = own
        ? await this.loadSong(id).then(({ backing: { buffer } }) => ({ buffer, start: buffer.duration * 0.35, length: Math.min(16, buffer.duration * 0.6) }))
        : await this.previews.get(id);
    } catch {
      this.previews.delete(id);
      return;
    }
    if (this.preview !== token) return;
    const source = new AudioBufferSourceNode(this.ctx, { buffer: clip.buffer });
    const gain = new GainNode(this.ctx, { gain: 0 });
    source.connect(gain).connect(this.finished);
    gain.gain.setTargetAtTime(0.75, this.ctx.currentTime, 0.12);
    const length = clip.length ?? clip.buffer.duration - clip.start;
    source.start(0, clip.start, length);
    if (own) gain.gain.setTargetAtTime(0, this.ctx.currentTime + length - 1.2, 0.35);
    source.onended = () => {
      gain.disconnect();
      if (this.preview === token) this.preview = null;
    };
    Object.assign(token, { source, gain, began: this.ctx.currentTime, length });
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
