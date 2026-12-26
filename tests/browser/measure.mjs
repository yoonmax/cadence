// Frame pacing, memory and a recording of the real output. Not part of the pass/fail suite.
import { mkdirSync, writeFileSync } from 'node:fs';
import { browser, open, performFrom, record, serve } from './helpers.mjs';

mkdirSync('test-results', { recursive: true });
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });

async function frames(page, seconds) {
  return page.evaluate(async (length) => {
    const app = window.cadence;
    const gaps = [];
    const work = [];
    const original = app.stage.frame.bind(app.stage);
    app.stage.frame = (...args) => {
      const t = performance.now();
      original(...args);
      work.push(performance.now() - t);
    };
    let last = performance.now();
    const end = last + length * 1000;
    await new Promise((done) => {
      const step = (now) => {
        gaps.push(now - last);
        last = now;
        if (now < end) requestAnimationFrame(step);
        else done();
      };
      requestAnimationFrame(step);
    });
    app.stage.frame = original;
    const at = (list, q) => [...list].sort((a, b) => a - b)[Math.floor(list.length * q)].toFixed(2);
    gaps.shift();
    return {
      fps: (gaps.length / (gaps.reduce((a, b) => a + b, 0) / 1000)).toFixed(1), gapP99: at(gaps, 0.99), over20ms: gaps.filter((g) => g > 20).length,
      cpuMedian: at(work, 0.5), cpuP99: at(work, 0.99), quality: app.stage.quality.name,
    };
  }, seconds);
}

const server = await serve();
const instance = await browser();
const job = process.argv[2];
const get = (name, fallback) => (process.argv.includes(`--${name}`) ? process.argv[process.argv.indexOf(`--${name}`) + 1] : fallback);

if (job === 'frames') {
  for (const [name, options, slow] of [
    ['desktop, 1440x900 at 2x', { scale: 2 }, 1],
    ['desktop, 2560x1440 at 2x', { width: 2560, height: 1440, scale: 2 }, 1],
    ['phone, 390x844 at 3x, CPU slowed 6x', { width: 390, height: 844, scale: 3, touch: true }, 6],
  ]) {
    const page = await open(instance, server.url, { ...options, query: '?test&auto' });
    await performFrom(page, 'turkish-march', 'hard', 92);
    if (slow > 1) await (await page.context().newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: slow });
    await wait(700);
    console.log(name, JSON.stringify(await frames(page, 8)));
    await page.context().close();
  }
}

// Piece after piece in one page: whatever is still held after the first few is a leak.
if (job === 'long') {
  const page = await open(instance, server.url, { query: '?test&auto' });
  const tools = await page.context().newCDPSession(page);
  await tools.send('Performance.enable');
  const held = async () => {
    await tools.send('HeapProfiler.collectGarbage');
    const { metrics } = await tools.send('Performance.getMetrics');
    const of = (name) => metrics.find((m) => m.name === name).value;
    return `${(of('JSHeapUsedSize') / 1e6).toFixed(1)} MB, ${of('Nodes')} nodes, ${of('JSEventListeners')} listeners`;
  };
  const places = get('places', '').split(',').filter(Boolean);
  const songs = ['fur-elise', 'ode-to-joy', 'gymnopedie', 'cradles', 'turkish-march', 'canon-in-d'];
  for (let i = 0; i < 18; i += 1) {
    if (places.length) await page.evaluate((id) => { window.cadence.store.look.env = id; }, places[i % places.length]);
    await performFrom(page, songs[i % songs.length], 'hard', 20);
    await wait(1200);
    await page.evaluate(() => {
      const { session, engine } = window.cadence;
      session.transport.start(engine.ctx.currentTime + 0.1, session.end - 0.3);
    });
    await page.waitForFunction(() => window.cadence.screen === 'results', null, { timeout: 20000 });
    if (i % 3 === 2) console.log(`after ${i + 1} performances: ${await held()}`);
  }
}

if (job === 'audio') {
  const takes = [['fur-elise', 'normal', 0.3], ['clair-de-lune', 'normal', 1.35], ['canon-in-d', 'hard', 30.2], ['turkish-march', 'hard', 20],
    ['mountain-king', 'hard', 90], ['entertainer', 'hard', 8], ['nocturne', 'normal', 1],
    ['i-got-rhythm', 'hard', 36], ['mack-the-knife', 'hard', 50], ['stardust', 'normal', 1], ['aint-she-sweet', 'hard', 20], ['carol-of-the-bells', 'hard', 78],
    ['danny-boy', 'normal', 45], ['bella-ciao', 'hard', 40], ['la-cumparsita', 'hard', 96], ['daisy-bell', 'normal', 42], ['greensleeves', 'normal', 1],
    ['korobeiniki', 'hard', 60], ['auld-lang-syne', 'normal', 45], ['amazing-grace', 'normal', 36], ['gymnopedie', 'normal', 8], ['swan-lake', 'hard', 80],
    ['liebestraum', 'normal', 1], ['nocturne-c-sharp-minor', 'normal', 17], ['prelude-in-c', 'hard', 1], ['blue-danube', 'hard', 1], ['lacrimosa', 'hard', 20],
    ['winter', 'hard', 60], ['summer-storm', 'hard', 12], ['moonlight-third', 'hard', 1], ['maple-leaf-rag', 'hard', 1], ['hungarian-rhapsody', 'hard', 30],
    ['rachmaninoff-g-minor', 'hard', 1], ['revolutionary-etude', 'hard', 1], ['fantaisie-impromptu', 'hard', 6], ['la-campanella', 'hard', 8], ['flight-of-the-bumblebee', 'hard', 5]];
  const only = process.argv[3]?.split(',');
  await Promise.all(takes.filter(([song]) => !only || only.includes(song)).map(async ([song, level, from]) => {
    const page = await open(instance, server.url, { query: '?test&auto' });
    await performFrom(page, song, level, from);
    const mix = await record(page, 14);
    const bytes = await page.evaluate(() => {
      const { mono, start, rate } = window.recording;
      let text = '';
      const raw = new Uint8Array(mono.buffer);
      for (let i = 0; i < raw.length; i += 32768) text += String.fromCharCode(...raw.subarray(i, i + 32768));
      return { data: btoa(text), rate, zero: window.cadence.session.transport.origin - start };
    });
    writeFileSync(`test-results/${song}.f32`, Buffer.from(bytes.data, 'base64'));
    writeFileSync(`test-results/${song}.json`, JSON.stringify({ rate: bytes.rate, zero: bytes.zero, level, song }));
    console.log(song, JSON.stringify(mix));
    await page.context().close();
  }));
}

if (job === 'full') {
  const page = await open(instance, server.url, { query: '?test&auto' });
  const heap = async () => {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('HeapProfiler.collectGarbage');
    return (await page.evaluate(() => performance.memory.usedJSHeapSize)) / 1e6;
  };
  await page.evaluate((song) => {
    window.cadence.go('library');
    return window.cadence.play(window.cadence.songs.find((s) => s.id === song), 'hard');
  }, process.argv[3] || 'ode-to-joy');
  await wait(4000);
  const before = await heap();
  await page.waitForFunction(() => window.cadence.screen === 'results', null, { timeout: 200000 });
  const summary = await page.evaluate(() => window.cadence.current.summary);
  await wait(1800);
  await page.screenshot({ path: 'test-results/full.png' });
  console.log(JSON.stringify(summary), `heap ${before.toFixed(1)} -> ${(await heap()).toFixed(1)} MB`, `voices left ${await page.evaluate(() => window.cadence.engine.voices.size)}`, page.problems);
}

await instance.close();
server.stop();
