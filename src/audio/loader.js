// Fetches and decodes audio. Every file opens with a short marker pulse 0.3 s before its
// content; finding it cancels whatever start delay the codec or browser introduced.

const PULSE_SEARCH = 0.35;
const PULSE_TO_BODY = 0.3;

export function bodyStart(buffer) {
  const data = buffer.getChannelData(0);
  const end = Math.min(data.length, Math.floor(PULSE_SEARCH * buffer.sampleRate));
  let peak = 0;
  let at = 0;
  for (let i = 0; i < end; i += 1) {
    const level = Math.abs(data[i]);
    if (level > peak) {
      peak = level;
      at = i;
    }
  }
  if (peak < 0.3) throw new Error('Audio marker not found');
  return at / buffer.sampleRate + PULSE_TO_BODY;
}

export async function download(url, { signal, onProgress } = {}) {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`${response.status} for ${url}`);
  return readAll(response, onProgress);
}

export async function decodeClip(ctx, bytes) {
  const buffer = await ctx.decodeAudioData(bytes);
  return { buffer, start: bodyStart(buffer) };
}

export const loadClip = async (ctx, url) => decodeClip(ctx, await download(url));

async function readAll(response, onProgress) {
  const size = Number(response.headers.get('content-length'));
  if (!onProgress || !size || !response.body) return response.arrayBuffer();
  const reader = response.body.getReader();
  const chunks = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.length;
    onProgress(Math.min(received / size, 1));
  }
  const out = new Uint8Array(received);
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.length;
  }
  return out.buffer;
}

export async function loadJson(url, options) {
  const response = await fetch(url, options);
  if (!response.ok) throw new Error(`${response.status} for ${url}`);
  return response.json();
}
