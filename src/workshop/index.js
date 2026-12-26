// Opens a player's own audio as a project. Everything happens on this device: the file is read,
// decoded and listened to here, and nothing is sent anywhere.

import { hashBytes, mixdown } from './analyze.js';
import { createProject } from './project.js';
import WorkshopWorker from './worker.js?worker&inline';

export { MOTIFS, PALETTES, DIVISIONS, createProject, tapTempo } from './project.js';

export const MOST_BYTES = 200 * 1024 * 1024;
export const MOST_SECONDS = 12 * 60;
const LEAST_SECONDS = 5;
const TOO_LONG = 'that piece is longer than 12 minutes. choose a shorter one.';

export class WorkshopError extends Error {
  constructor(message, cause) {
    super(message, { cause });
    this.name = 'WorkshopError';
  }
}

const stopped = () => new WorkshopError('stopped.');

// How long a file says it is, without decoding it, or NaN when it does not say.
function lengthOf(file) {
  if (typeof Audio === 'undefined' || !(file instanceof Blob)) return NaN;
  const url = URL.createObjectURL(file);
  const audio = new Audio();
  let timer;
  return new Promise((done) => {
    timer = setTimeout(done, 3000, NaN);
    audio.onloadedmetadata = () => done(audio.duration);
    audio.onerror = () => done(NaN);
    audio.preload = 'metadata';
    audio.src = url;
  }).finally(() => {
    clearTimeout(timer);
    audio.onerror = null;
    audio.removeAttribute('src');
    audio.load();
    URL.revokeObjectURL(url);
  });
}

async function decode(file, ctx) {
  if (!file?.size) throw new WorkshopError('that file is empty.');
  if (file.size > MOST_BYTES) throw new WorkshopError('that file is over 200 mb. choose a smaller one.');
  // Decoded sound is many times larger than its file, so an hour of it could exhaust memory.
  if (await lengthOf(file) > MOST_SECONDS + 1) throw new WorkshopError(TOO_LONG);
  let bytes;
  try {
    bytes = await file.arrayBuffer();
  } catch (error) {
    throw new WorkshopError('that file could not be read.', error);
  }
  // Named before decoding, which takes the bytes away.
  const hash = hashBytes(new Uint8Array(bytes));
  let buffer;
  try {
    buffer = await (ctx ?? new OfflineAudioContext(2, 1, 44100)).decodeAudioData(bytes);
  } catch (error) {
    throw new WorkshopError('that file could not be read as audio. mp3, m4a and wav usually work.', error);
  }
  if (buffer.duration > MOST_SECONDS) throw new WorkshopError(TOO_LONG);
  if (buffer.duration < LEAST_SECONDS) throw new WorkshopError('that is under five seconds, too short to chart.');
  return { buffer, hash };
}

function listen(buffer, hash, chart, onProgress, signal) {
  const channels = Array.from({ length: Math.min(2, buffer.numberOfChannels) }, (_, i) => buffer.getChannelData(i));
  // A copy: the buffer stays here to be played.
  const mono = channels.length > 1 ? mixdown(channels) : channels[0].slice();
  return new Promise((done, fail) => {
    if (signal?.aborted) {
      fail(stopped());
      return;
    }
    const worker = new WorkshopWorker();
    const finish = (settle, value) => {
      worker.terminate();
      signal?.removeEventListener('abort', abort);
      settle(value);
    };
    const abort = () => finish(fail, stopped());
    signal?.addEventListener('abort', abort);
    worker.onmessage = ({ data }) => {
      if (data.analysis) finish(done, data);
      else if (data.error) finish(fail, new WorkshopError('that piece could not be listened to.', data.error));
      else onProgress(data.progress, data.label);
    };
    worker.onerror = (error) => finish(fail, new WorkshopError('the listener stopped. the file may be too large for this device.', error));
    worker.postMessage({ channels: [mono], sampleRate: buffer.sampleRate, hash, chart }, [mono.buffer]);
  });
}

// "artist - title.mp3" says both; anything else is a title.
export function namesFrom(filename = '') {
  const name = filename.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/_/g, ' ').trim();
  const split = name.indexOf(' - ');
  return split > 0 ? { composer: name.slice(0, split), title: name.slice(split + 3) } : { composer: '', title: name };
}

function ready(project, file, buffer, onProgress) {
  project.audio = file;
  project.buffer = buffer;
  onProgress(1, 'ready');
  return project;
}

export const workshop = {
  // `onProgress(fraction, label)`. Rejects with a WorkshopError whose message can be shown.
  async open(file, onProgress = () => {}, { ctx, signal } = {}) {
    onProgress(0, 'opening the file');
    const { buffer, hash } = await decode(file, ctx);
    const { analysis, charts } = await listen(buffer, hash, true, onProgress, signal);
    return ready(createProject({ analysis, charts, meta: namesFrom(file.name) }), file, buffer, onProgress);
  },

  // A piece kept earlier as `{ chart, audio }`, opened with its charts as they were left.
  async reopen({ chart, audio }, onProgress = () => {}, { ctx, signal } = {}) {
    onProgress(0, 'opening the file');
    const file = audio instanceof Blob ? audio : new Blob([audio]);
    const { buffer, hash } = await decode(file, ctx);
    const { analysis } = await listen(buffer, hash, false, onProgress, signal);
    return ready(createProject({ analysis, saved: chart }), file, buffer, onProgress);
  },
};
