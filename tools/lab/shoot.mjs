// Photographs environments in the lab and reports the cost of a frame.
//   node tools/lab/shoot.mjs reverie,nebula --out <dir> [--port 5301] [--states calm,full,drop] [--at 12] [--size 1440x900] [--scale 1] [--tier high] [--play] [--hits] [--a '#..' --b '#..'] [--reduced]
import { mkdirSync } from 'node:fs';
import { spawn, execFileSync } from 'node:child_process';
import { browser } from '../../tests/browser/helpers.mjs';

const args = process.argv.slice(2);
const get = (name, fallback) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : fallback);
const has = (name) => args.includes(`--${name}`);
const out = get('out', 'test-results/lab');
const port = get('port', '5301');
const [width, height] = get('size', '1440x900').split('x').map(Number);
mkdirSync(out, { recursive: true });
const url = `http://localhost:${port}/lab.html`;
let child = null;
if (!await fetch(url).then((r) => r.ok, () => false)) {
  child = spawn('npx', ['vite', '--port', port, '--strictPort', '--bypass-lock'], { stdio: 'ignore', detached: true });
  for (let i = 0; i < 80 && !await fetch(url).then((r) => r.ok, () => false); i += 1) await new Promise((r) => { setTimeout(r, 100); });
}
const instance = await browser();
for (const env of args[0].split(',')) {
  const files = [];
  for (const state of get('states', 'calm,full,drop').split(',')) {
    const page = await instance.newPage({ viewport: { width, height }, deviceScaleFactor: Number(get('scale', '1')) });
    page.on('console', (m) => (['error', 'warning'].includes(m.type()) || m.text().includes('cannot be drawn')) && console.log(env, m.text().slice(0, 1200)));
    page.on('pageerror', (e) => console.log(env, String(e.message).slice(0, 2000)));
    const q = new URLSearchParams({ env, state, at: get('at', '12'), tier: get('tier', 'high'), a: get('a', '#B8D4F5'), b: get('b', '#C8B8EF') });
    for (const flag of ['play', 'hits', 'reduced']) if (has(flag)) q.set(flag, '');
    await page.goto(`${url}?${q}`);
    try {
      await page.waitForFunction(() => window.done, null, { timeout: 30000 });
      const file = `${out}/${env}-${state}${has('play') ? '-play' : ''}.png`;
      await page.screenshot({ path: file });
      files.push(file);
      console.log(env, state, `${(await page.evaluate(() => window.cost)).toFixed(2)} ms a frame`, file);
    } catch (error) {
      console.log(env, state, 'did not finish:', error.message.split('\n')[0]);
    }
    await page.close();
  }
  if (files.length > 1) execFileSync('ffmpeg', ['-v', 'error', '-y', ...files.flatMap((f) => ['-i', f]), '-filter_complex', `${files.map((_, i) => `[${i}]scale=720:-1[s${i}]`).join(';')};${files.map((_, i) => `[s${i}]`).join('')}hstack=${files.length}`, `${out}/${env}-sheet.png`]);
}
await instance.close();
if (child) process.kill(-child.pid);
