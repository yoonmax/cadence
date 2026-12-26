import { spawn } from 'node:child_process';
import { chromium } from 'playwright';

const FLAGS = ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'];

export async function browser() {
  try {
    return await chromium.launch({ channel: 'chrome', args: FLAGS });
  } catch {
    return chromium.launch({ args: FLAGS });
  }
}

// Serves the production build unless CADENCE_URL points somewhere else.
export async function serve() {
  if (process.env.CADENCE_URL) return { url: process.env.CADENCE_URL, stop() {} };
  const child = spawn('npx', ['vite', 'preview', '--bypass-lock'], { stdio: 'pipe', detached: true });
  const url = 'http://localhost:5189/';
  for (let i = 0; i < 60; i += 1) {
    if (await fetch(url).then((r) => r.ok, () => false)) break;
    await new Promise((r) => { setTimeout(r, 100); });
  }
  const stop = () => {
    try {
      process.kill(-child.pid);
    } catch {
      // Another run was already serving this port.
    }
  };
  return { url, stop };
}

export async function open(instance, url, { width = 1440, height = 900, scale = 1, touch = false, query = '?test', introduced = true, reduced = false, video } = {}) {
  const context = await instance.newContext({
    viewport: { width, height }, deviceScaleFactor: scale, hasTouch: touch, isMobile: touch, reducedMotion: reduced ? 'reduce' : 'no-preference', recordVideo: video,
  });
  if (introduced) {
    await context.addInitScript(() => localStorage.getItem('cadence.v1') || localStorage.setItem('cadence.v1', JSON.stringify({ introduced: true })));
  }
  const page = await context.newPage();
  page.problems = [];
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && page.problems.push(m.text().slice(0, 300)));
  page.on('pageerror', (e) => page.problems.push(String(e.stack).slice(0, 400)));
  page.on('response', (r) => r.status() >= 400 && page.problems.push(`${r.status()} ${r.url()}`));
  await page.goto(url + query);
  await page.waitForFunction(() => window.cadence);
  return page;
}

// Opens a piece through the normal loading path, then moves its transport to `from` seconds.
// `how` is what App.play takes. `honest` counts everything before `from` as missed, so that the
// recording of the performance is a true one.
export async function performFrom(page, song, level, from, how = {}, honest = false) {
  await page.evaluate(async ([id, chart, start, given, whole]) => {
    const app = window.cadence;
    app.go('library');
    // Wireless headphones report their delay a moment after sound begins. A real start has its count-in for that.
    await app.wake();
    const { clock } = app.engine;
    for (let still = 0, last = -1, began = performance.now(); still < 40 && performance.now() - began < 4000; last = clock.latency) {
      still = Math.abs(clock.latency - last) < 0.0002 ? still + 1 : 0;
      await new Promise(requestAnimationFrame);
    }
    await app.play(app.songs.find((s) => s.id === id), chart, given);
    clearTimeout(app.startTimer);
    const { session, stage } = app;
    const at = session.engine.ctx.currentTime + 0.4;
    session.transport.start(at, start);
    session.play(at, start);
    session.pulses = [];
    session.phase = 'playing';
    if (whole) session.advance(start);
    else if (!session.playback) session.judge.advance(start + session.judge.windows.good + 0.001);
    session.cursor = session.notes.findIndex((n) => n.time > start);
    stage.pulseAt = Math.max(session.song.pulses.findIndex((p) => p[0] >= start), 0);
  }, [song, level, from, how, honest]);
}

// Plays the chart with real DOM key events, `lag` seconds after each note is heard.
export async function startBot(page, lag = 0) {
  await page.evaluate((shift) => {
    const app = window.cadence;
    const { session } = app;
    const codes = app.store.settings.keys;
    const now = () => session.transport.heardAt(performance.now());
    const queue = [];
    for (const note of session.notes) {
      if (note.time < now() + 0.2) continue;
      queue.push({ at: note.time + shift, type: 'keydown', code: codes[note.lane] });
      queue.push({ at: note.time + shift + Math.max(note.duration, 0.05), type: 'keyup', code: codes[note.lane] });
    }
    queue.sort((a, b) => a.at - b.at);
    window.botQueue = queue;
    const channel = new MessageChannel();
    channel.port1.onmessage = () => {
      if (app.session !== session || !queue.length) return;
      if (session.phase === 'playing') {
        while (queue.length && queue[0].at <= now()) {
          const { type, code } = queue.shift();
          window.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true, cancelable: true }));
        }
      }
      if (queue.length && queue[0].at - now() > 0.03) setTimeout(() => channel.port2.postMessage(0), 8);
      else channel.port2.postMessage(0);
    };
    channel.port2.postMessage(0);
  }, lag);
}

// Records what reaches the speakers, sample for sample, on the audio clock.
export async function record(page, seconds, node = 'limiter') {
  return page.evaluate(async ([length, name]) => {
    const { engine } = window.cadence;
    const { ctx } = engine;
    const code = `registerProcessor('tap', class extends AudioWorkletProcessor {
      process([input]) { if (input[0]) this.port.postMessage([currentTime, input.map((c) => c.slice())]); return true; } })`;
    if (!engine.tapReady) {
      await ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })));
      engine.tapReady = true;
    }
    const tap = new AudioWorkletNode(ctx, 'tap', { numberOfOutputs: 0 });
    const blocks = [];
    tap.port.onmessage = (e) => blocks.push(e.data);
    engine[name].connect(tap);
    await new Promise((r) => { setTimeout(r, length * 1000); });
    engine[name].disconnect(tap);
    const starts = blocks.map(([t], k) => t - (k * 128) / ctx.sampleRate).sort((x, y) => x - y);
    const start = starts[Math.floor(starts.length / 2)];
    // Blocks arrive in order; Chrome's frame counter can repeat a value,
    // so count them and take the median of what their stamps imply.
    const mono = new Float32Array(blocks.length * 128);
    let peak = 0;
    blocks.forEach(([, channels], k) => {
      const right = channels[1] || channels[0];
      for (let i = 0; i < 128; i += 1) {
        peak = Math.max(peak, Math.abs(channels[0][i]), Math.abs(right[i]));
        mono[k * 128 + i] = (channels[0][i] + right[i]) / 2;
      }
    });
    window.recording = { start, mono, rate: ctx.sampleRate };
    let sum = 0;
    for (const x of mono) sum += x * x;
    return { start, peak, rms: Math.sqrt(sum / mono.length), seconds: mono.length / ctx.sampleRate };
  }, [seconds, node]);
}

export const state = (page) => page.evaluate(() => {
  const app = window.cadence;
  const score = app.session?.score;
  return { screen: app.screen, phase: app.session?.phase, counts: score && { ...score.counts }, combo: score?.combo, judged: score?.judged };
});
