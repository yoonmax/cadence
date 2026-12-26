// Renders the pictures and the gameplay loop used by the README, link previews and app icons.
// The loop is drawn frame by frame on a virtual clock, so it is smooth on any machine.
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { browser, open, performFrom, serve } from '../tests/browser/helpers.mjs';

const OUT = 'media';
const FPS = 60;
mkdirSync(OUT, { recursive: true });
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });

// Takes over the clock: from here on, time passes only when `step` is called.
async function freeze(page) {
  await page.evaluate(() => {
    const app = window.cadence;
    window.realFrame = window.requestAnimationFrame;
    window.requestAnimationFrame = () => 0;
    const { clock } = app.engine;
    clock.sample = () => {};
    window.virtual = performance.now();
    window.step = (count, dt) => {
      for (let i = 0; i < count; i += 1) {
        window.virtual += dt;
        app.frame(window.virtual);
        for (const a of document.getAnimations()) {
          a.pause();
          const next = (a.currentTime ?? 0) + dt;
          if (next >= a.effect.getComputedTiming().endTime) a.finish();
          else a.currentTime = next;
        }
      }
      // Stay in this task until the picture is ready to be captured.
      const gl = app.stage.renderer.gl;
      gl.finish();
    };
  });
  await wait(60);
}

async function warm(page, song, level, from, until) {
  await performFrom(page, song, level, from);
  await wait(700);
  await freeze(page);
  await page.evaluate(([seconds, fps]) => window.step(Math.round(seconds * fps), 1000 / fps), [until - from - 0.3, FPS]);
}

const jobs = {
  async loop(instance, url) {
    const page = await open(instance, url, { width: 1280, height: 800, query: '?test&auto' });
    await page.evaluate(() => Object.assign(window.cadence.store.look, { env: 'afterhours', adaptive: false, shuffle: false }));
    await warm(page, 'turkish-march', 'hard', 72, 91.4);
    const encoder = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-', '-an', '-c:v', 'libx264', '-crf', '18', '-preset', 'slow', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', `${OUT}/gameplay.mp4`], { stdio: ['pipe', 'inherit', 'inherit'] });
    for (let i = 0; i < 9 * FPS; i += 1) {
      await page.evaluate((dt) => window.step(1, dt), 1000 / FPS);
      encoder.stdin.write(await page.screenshot({ type: 'jpeg', quality: 96 }));
    }
    encoder.stdin.end();
    await new Promise((r) => { encoder.on('close', r); });
  },
  async stills(instance, url) {
    const wide = { width: 1600, height: 1000, scale: 2, query: '?test&auto' };
    const menu = await open(instance, url, wide);
    await wait(3600);
    await menu.screenshot({ path: `${OUT}/menu.png` });
    await menu.evaluate(() => {
      window.cadence.go('library');
      window.cadence.library.choose(window.cadence.songs.findIndex((s) => s.id === 'moonlight'), false, true);
      window.cadence.library.show();
    });
    await wait(3200);
    await menu.screenshot({ path: `${OUT}/library.png` });
    await menu.context().close();
    const results = await open(instance, url, wide);
    await performFrom(results, 'moonlight', 'normal', 0.2);
    await wait(700);
    await freeze(results);
    await results.evaluate(() => {
      const { session } = window.cadence;
      while (window.cadence.session === session) window.step(1, 1000 / 60);
      window.step(260, 1000 / 60);
      window.requestAnimationFrame = (fn) => window.realFrame.call(window, fn);
      window.cadence.results.countUp(window.cadence.current.summary.score);
    });
    // Autoplay keeps nothing and says so, which is no part of a real result.
    await results.addStyleTag({ content: '.r-note, .r-advice { visibility: hidden }' });
    await wait(2200);
    await results.screenshot({ path: `${OUT}/results.png` });
    await results.context().close();
  },
  async play(instance, url) {
    const shots = [
      ['gameplay', { width: 1600, height: 1000, scale: 2 }, 'turkish-march', 'hard', 72, 95.62],
      ['cover', { width: 1600, height: 1000, scale: 2 }, 'fur-elise', 'hard', 0.3, 27.18],
      ['mobile', { width: 390, height: 844, scale: 3, touch: true }, 'clair-de-lune', 'normal', 1, 19.2],
    ];
    await Promise.all(shots.map(async ([name, options, ...piece]) => {
      const page = await open(instance, url, { ...options, query: '?test&auto' });
      await warm(page, ...piece);
      if (name === 'cover') await page.addStyleTag({ content: '.hud, .words { visibility: hidden }' });
      await page.screenshot({ path: `${OUT}/${name}.png` });
      await page.context().close();
    }));
  },
  // Four places in one picture, each with a performance under way.
  async places(instance, url) {
    const four = [['nebula', 'clair-de-lune', 24], ['afterhours', 'mortals', 40], ['euphoria', 'canon-in-d', 40], ['bloom', 'fur-elise', 27]];
    const files = [];
    for (const [env, song, at] of four) {
      const page = await open(instance, url, { width: 1000, height: 625, scale: 1.6, query: '?test&auto' });
      await page.evaluate((id) => Object.assign(window.cadence.store.look, { env: id, adaptive: false, shuffle: false }), env);
      await warm(page, song, 'normal', at - 8, at);
      const file = `${OUT}/place-${env}.png`;
      await page.screenshot({ path: file });
      files.push(file);
      await page.context().close();
    }
    execFileSync('ffmpeg', ['-v', 'error', '-y', ...files.flatMap((f) => ['-i', f]), '-filter_complex', '[0][1]hstack[a];[2][3]hstack[b];[a][b]vstack', `${OUT}/places.png`]);
    files.forEach((f) => rmSync(f));
  },
  async icons(instance, url) {
    const page = await instance.newPage();
    for (const size of [180, 512]) {
      await page.setViewportSize({ width: size, height: size });
      await page.goto(url);
      await page.setContent(`<style>body{margin:0;background:#101925}img{display:block;width:100vw;height:100vh}</style><img src="${url}icon.svg">`);
      await wait(300);
      await page.screenshot({ path: `public/icon-${size}.png` });
    }
    const card = await open(instance, url, { width: 1200, height: 630, query: '?test&auto' });
    await card.addStyleTag({ content: '.begin, .corner { display: none !important } .title { top: 34% !important }' });
    await wait(3600);
    await card.screenshot({ path: 'public/card.png' });
  },
};

const server = await serve();
const instance = await browser();
const names = process.argv.slice(2);
await Promise.all((names.length ? names : Object.keys(jobs)).map((name) => jobs[name](instance, server.url).then(() => console.log(name, 'done'))));
await instance.close();
server.stop();
