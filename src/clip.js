const SECONDS = 15;
const KINDS = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'];

const kindFor = (kinds = KINDS) => kinds.find((kind) => globalThis.MediaRecorder?.isTypeSupported(kind)) ?? null;
export const canRecord = () => Boolean(kindFor() && globalThis.HTMLCanvasElement?.prototype.captureStream);

// Where the fifteen seconds with the most perfect touches begin, a little before the first.
export function bestMoment(events, duration, seconds = SECONDS) {
  const times = events.filter((e) => e.type === 'hit' && e.grade === 'perfect').map((e) => e.note.time);
  let best = 0;
  let from = 0;
  let last = 0;
  for (let first = 0; first < times.length; first += 1) {
    while (last < times.length && times[last] < times[first] + seconds - 1) last += 1;
    if (last - first > best) {
      best = last - first;
      from = times[first] - 1;
    }
  }
  return { from: Math.max(0, Math.min(from, duration - seconds)), seconds: Math.min(seconds, duration) };
}

// Films the canvas. `source` is an audio node to hear, or null for a silent clip.
export class Film {
  constructor(canvas, ctx, source) {
    const picture = canvas.captureStream(60);
    this.source = source;
    if (source) {
      this.ear = ctx.createMediaStreamDestination();
      source.connect(this.ear);
      picture.addTrack(this.ear.stream.getAudioTracks()[0]);
    }
    this.picture = picture;
    this.type = source ? kindFor() : kindFor(['video/mp4;codecs=avc1.640028', ...KINDS]);
    this.parts = [];
    this.recorder = new MediaRecorder(picture, { mimeType: this.type, videoBitsPerSecond: 14e6, audioBitsPerSecond: 192e3 });
    this.recorder.ondataavailable = ({ data }) => data.size && this.parts.push(data);
    this.done = new Promise((resolve, reject) => {
      this.recorder.onstop = () => resolve(new Blob(this.parts, { type: this.type.split(';')[0] }));
      this.recorder.onerror = ({ error }) => reject(error);
    });
    this.done.catch(() => {});
  }

  start() {
    this.recorder.start(1000);
  }

  stop() {
    if (this.recorder.state !== 'inactive') this.recorder.stop();
    if (this.ear) this.source.disconnect(this.ear);
    this.done.finally(() => this.picture.getTracks().forEach((track) => track.stop())).catch(() => {});
    return this.done;
  }

  get suffix() {
    return this.type.includes('mp4') ? 'mp4' : 'webm';
  }
}
