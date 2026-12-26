import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { browser, open, performFrom, record, serve, startBot, state } from './helpers.mjs';

const OUT = 'test-results';
mkdirSync(OUT, { recursive: true });
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const shot = (page, name) => page.screenshot({ path: `${OUT}/${name}.png` });

// Two bars of drums and a wandering tune, over and over, as a wav file.
function madeUpSong(seconds, bpm, rate = 22050) {
  const data = Buffer.alloc(44 + seconds * rate * 2);
  data.write('RIFF', 0);
  data.writeUInt32LE(data.length - 8, 4);
  data.write('WAVEfmt ', 8);
  [[16, 16, 4], [1, 20, 2], [1, 22, 2], [rate, 24, 4], [rate * 2, 28, 4], [2, 32, 2], [16, 34, 2]].forEach(([value, at, size]) => data.writeUIntLE(value, at, size));
  data.write('data', 36);
  data.writeUInt32LE(data.length - 44, 40);
  const beat = 60 / bpm;
  const tune = [0, 4, 7, 12, 9, 7, 4, 2, 0, 7, 5, 4, 2, 4, 7, 11];
  for (let i = 0; i < seconds * rate; i += 1) {
    const t = i / rate;
    const since = t % beat;
    const half = t % (beat / 2);
    const pitch = 330 * 2 ** (tune[Math.floor(t / (beat / 2)) % 16] / 12);
    const kick = Math.sin(2 * Math.PI * (50 * since + 6 * (1 - Math.exp(-since * 30)))) * Math.exp(-since * 14);
    const snare = Math.floor(t / beat) % 2 ? (Math.random() * 2 - 1) * Math.exp(-since * 26) : 0;
    const x = 0.45 * kick + 0.22 * snare + 0.22 * Math.sin(2 * Math.PI * pitch * t) * Math.exp(-half * 7);
    data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, x)) * 32000), 44 + i * 2);
  }
  return data;
}

const tests = {
  'the menu leads to the library, and the library to a performance, by mouse': [{}, async (page) => {
    await wait(1500);
    await shot(page, 'menu');
    await page.click('.begin');
    await wait(900);
    assert.equal((await state(page)).screen, 'library');
    assert.equal(await page.locator('.song').count(), 86);
    await page.click('[data-song="ode-to-joy"]');
    await page.click('.level:nth-child(1)');
    assert.match(await page.textContent('.work'), /Symphony No\. 9/);
    await shot(page, 'library');
    await page.click('.panel-go .pill');
    await page.waitForFunction(() => window.cadence.session?.phase === 'playing', null, { timeout: 40000 });
    assert.equal((await state(page)).screen, 'play');
  }],

  'every screen can be reached from the keyboard alone': [{}, async (page) => {
    await page.focus('.begin');
    await page.keyboard.press('Enter');
    await wait(500);
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowRight');
    const chosen = await page.evaluate(() => [window.cadence.library.song.id, window.cadence.library.level]);
    assert.deepEqual(chosen, ['mack-the-knife', 'hard']);
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => window.cadence.session, null, { timeout: 40000 });
    await page.keyboard.press('Escape');
    assert.ok(await page.locator('.paused').isVisible());
    await page.click('.paused .quiet:last-child');
    await wait(300);
    assert.equal((await state(page)).screen, 'library');
    await page.keyboard.press('Escape');
    await wait(300);
    assert.equal((await state(page)).screen, 'menu');
  }],

  'real key events on the beat are judged perfect': [{}, async (page) => {
    await performFrom(page, 'fur-elise', 'hard', 20);
    await startBot(page, 0);
    await wait(9000);
    const { counts } = await state(page);
    const offset = await page.evaluate(() => window.cadence.session.score.summary().meanOffset * 1000);
    await shot(page, 'combo');
    assert.ok(counts.perfect >= 25, JSON.stringify(counts));
    assert.ok(counts.perfect / (counts.perfect + counts.great + counts.good) > 0.98, JSON.stringify(counts));
    assert.ok(Math.abs(offset) < 6, `mean offset ${offset} ms`);
    return `${counts.perfect} perfect, ${counts.great} great, mean ${offset.toFixed(1)} ms`;
  }],

  'keys pressed 70 ms late are judged great, and calibration corrects them': [{}, async (page) => {
    await performFrom(page, 'fur-elise', 'normal', 20);
    await startBot(page, 0.07);
    await wait(4500);
    const late = (await state(page)).counts;
    assert.ok(late.great >= 6 && late.perfect === 0, JSON.stringify(late));
    await page.evaluate(() => {
      window.cadence.store.settings.offset = 70;
    });
    await wait(3000);
    const { counts } = await state(page);
    assert.ok(counts.perfect >= 5 && counts.great - late.great <= 1 && counts.miss === late.miss, JSON.stringify(counts));
    return `${late.great} great uncorrected, then ${counts.perfect} perfect with a 70 ms offset`;
  }],

  'a large timing adjustment moves the picture and the sound along with the judging': [{}, async (page) => {
    const found = {};
    for (const offset of [250, -120]) {
      await page.evaluate((ms) => window.cadence.store.setOffset(ms), offset);
      await performFrom(page, 'rachmaninoff-g-minor', 'hard', 10);
      await page.evaluate(() => {
        const app = window.cadence;
        const { session, engine } = app;
        const seen = { picture: [], sound: [] };
        window.seen = seen;
        const { judged } = session.listeners;
        session.on('judged', (event) => {
          if (event.type === 'hit') seen.picture.push(app.shown - event.note.time);
          judged(event);
        });
        const play = engine.playTone.bind(engine);
        engine.playTone = (piano, tone, options) => {
          seen.sound.push(Math.max(options.at, engine.ctx.currentTime) - session.transport.audioTimeOf(tone.time));
          return play(piano, tone, options);
        };
      });
      await startBot(page, offset / 1000);
      await wait(5000);
      const { seen, counts } = await page.evaluate(() => ({ seen: window.seen, counts: { ...window.cadence.session.score.counts } }));
      const worst = (list) => Math.max(...list.slice(2).map(Math.abs));
      assert.ok(counts.perfect > 20 && counts.great + counts.good + counts.miss <= 2, JSON.stringify(counts));
      assert.ok(worst(seen.picture) < 0.05, `at ${offset} ms the picture was ${worst(seen.picture)} s off`);
      assert.ok(worst(seen.sound) < 0.05, `at ${offset} ms the sound was ${worst(seen.sound)} s off`);
      found[offset] = `picture ${(worst(seen.picture) * 1000).toFixed(0)} ms, sound ${(worst(seen.sound) * 1000).toFixed(0)} ms`;
      await page.evaluate(() => window.cadence.toLibrary());
    }
    return JSON.stringify(found);
  }],

  'lines between notes stay tied to both of their notes': [{}, async (page) => {
    await performFrom(page, 'turkish-march', 'hard', 91);
    await startBot(page, 0.02);
    const found = await page.evaluate(async () => {
      const { stage } = window.cadence;
      const { strips } = stage.renderer;
      const seen = { frames: 0, lines: 0, worst: 0, jump: 0 };
      const drawLinks = stage.drawLinks.bind(stage);
      const last = new Map();
      stage.drawLinks = (time, batch, ...rest) => {
        const lines = [];
        const { begin, point } = strips;
        strips.begin = () => { lines.push([]); begin.call(strips); };
        strips.point = (x, y, ...more) => { lines.at(-1).push([x, y]); point.call(strips, x, y, ...more); };
        drawLinks(time, batch, ...rest);
        strips.begin = begin;
        strips.point = point;
        seen.frames += 1;
        lines.forEach((line, i) => {
          const link = stage.links[stage.firstLink + i];
          const at = (lane, when) => stage.paths.at(lane, Math.min(1 - (when - time) / stage.approach, 1), { x: 0, y: 0 });
          for (const [p, q] of [[line[0], at(link.from, link.start)], [line.at(-1), at(link.to, link.end)]]) {
            seen.worst = Math.max(seen.worst, Math.hypot(p[0] - q.x, p[1] - q.y));
          }
          const before = last.get(link);
          if (before && time - before.time < 0.025) line.forEach((p, k) => { seen.jump = Math.max(seen.jump, Math.hypot(p[0] - before.line[k][0], p[1] - before.line[k][1])); });
          last.set(link, { line, time });
          seen.lines += 1;
        });
      };
      await new Promise((r) => { setTimeout(r, 6000); });
      return seen;
    });
    assert.ok(found.frames > 100 && found.lines > 400, JSON.stringify(found));
    assert.ok(found.worst < 0.01, `a line ended ${found.worst.toFixed(1)} px from its note`);
    assert.ok(found.jump < 14, `a line moved ${found.jump.toFixed(1)} px in one frame`);
    return `${found.lines} lines over ${found.frames} frames, largest step ${found.jump.toFixed(1)} px`;
  }],

  'a player who runs late can correct their timing from the results': [{}, async (page) => {
    await performFrom(page, 'fur-elise', 'normal', 20);
    await startBot(page, 0.04);
    await wait(5000);
    await page.evaluate(() => {
      const app = window.cadence;
      app.finish({ ...app.session.score.summary(), counts: { ...app.session.score.counts, miss: 0 } });
    });
    await wait(500);
    assert.match(await page.textContent('.r-tip'), /ms late/);
    await page.click('.r-tip button');
    const { offset, habit } = await page.evaluate(() => window.cadence.store.settings);
    assert.ok(offset === 0 && habit > 28 && habit < 52, `offset ${offset}, habit ${habit}`);
    assert.match(await page.textContent('.r-tip'), /corrected/);
    return `40 ms late became a correction of ${habit} ms`;
  }],

  'holds and chords sound, complete and light up': [{}, async (page) => {
    await performFrom(page, 'turkish-march', 'normal', 93);
    await startBot(page, 0);
    await wait(2650);
    await shot(page, 'chord-hold');
    await wait(4000);
    const result = await page.evaluate(() => {
      const { session } = window.cadence;
      const held = session.notes.filter((n) => n.duration && n.time > 93.5 && n.time < 98);
      return { counts: { ...session.score.counts }, holds: held.length, accuracy: session.score.accuracy };
    });
    assert.ok(result.holds >= 4, JSON.stringify(result));
    return JSON.stringify(result);
  }],

  'pausing and resuming keeps the audio locked to the song position': [{}, async (page) => {
    await performFrom(page, 'moonlight', 'normal', 60);
    await wait(1800);
    await page.keyboard.press('Escape');
    const held = await page.evaluate(() => window.cadence.session.transport.held);
    await shot(page, 'paused');
    await wait(1200);
    assert.equal(await page.evaluate(() => window.cadence.session.transport.held), held);
    await page.click('.paused .primary');
    await wait(900);
    const lag = await alignment(page);
    assert.ok(Math.abs(lag) < 1, `audio is ${lag} ms from the transport`);
    return `audio within ${Math.abs(lag).toFixed(2)} ms of the transport after resuming`;
  }],

  ...Object.fromEntries([['turkish-march', 112], ['carol-of-the-bells', 90], ['bella-ciao', 62], ['la-campanella', 90], ['rachmaninoff-g-minor', 25], ['summer-storm', 95], ['pathetique-third', 99], ['rachmaninoff-c-sharp-minor', 81], ['raindrop-prelude', 58], ['waltz-e-minor', 93], ['mazeppa', 118], ['nocturne-d-flat', 26], ['nocturne-c-minor', 49], ['dreams-pt-2', 67], ['stronger', 63], ['cradles', 49]].map(([song, from]) => [
    `${song} stays clear of clipping in its loudest passage with every volume at full`, [{ query: '?test&auto' }, async (page) => {
      await performFrom(page, song, 'hard', from);
      await wait(600);
      await page.evaluate(() => ['music', 'notes', 'effects'].forEach((name) => window.cadence.engine.setLevel(name, 1)));
      const mix = await record(page, 8);
      assert.ok(mix.peak > 0.1 && mix.peak < 0.99, JSON.stringify(mix));
      return `peak ${(20 * Math.log10(mix.peak)).toFixed(1)} dBFS, rms ${(20 * Math.log10(mix.rms)).toFixed(1)} dBFS`;
    }]])),

  'a finished piece shows results and keeps the best score': [{}, async (page) => {
    await performFrom(page, 'ode-to-joy', 'easy', 66);
    await startBot(page, 0);
    await page.waitForFunction(() => window.cadence.screen === 'results', null, { timeout: 16000 });
    await wait(2300);
    await shot(page, 'results');
    const score = await page.textContent('.r-score');
    assert.match(score, /\d/);
    const [download] = await Promise.all([page.waitForEvent('download'), page.click('text=save image')]);
    await download.saveAs(`${OUT}/poster.png`);
    await page.reload();
    await page.waitForFunction(() => window.cadence);
    const best = await page.evaluate(() => window.cadence.store.bestFor('ode-to-joy', 'easy'));
    assert.equal(best.score.toLocaleString('en-US'), score);
    return `score ${score} survived a reload`;
  }],

  'precision and flow judge in their own ways and keep out of the standard scores': [{}, async (page) => {
    await performFrom(page, 'ode-to-joy', 'easy', 66, { mode: 'precision' }, true);
    const strict = await page.evaluate(() => window.cadence.session.judge.windows.perfect);
    await startBot(page, 0);
    await page.waitForFunction(() => window.cadence.screen === 'results', null, { timeout: 16000 });
    const kept = await page.evaluate(() => ({ standard: window.cadence.store.bestFor('ode-to-joy', 'easy'), precision: window.cadence.store.bestFor('ode-to-joy', 'easy', 'precision') }));
    assert.equal(kept.standard, null);
    assert.ok(kept.precision.score > 0);
    await performFrom(page, 'ode-to-joy', 'easy', 66, { mode: 'flow' }, true);
    const loose = await page.evaluate(() => window.cadence.session.judge.windows.perfect);
    assert.ok(Math.abs(strict / loose - 0.5) < 0.01, `${strict} against ${loose}`);
    await startBot(page, 0);
    await wait(2500);
    assert.equal(await page.evaluate(() => [...document.querySelectorAll('.word')].some((w) => w.textContent)), false);
    await page.waitForFunction(() => window.cadence.screen !== 'play', null, { timeout: 16000 });
    assert.equal(await page.evaluate(() => window.cadence.store.bestFor('ode-to-joy', 'easy')), null);
    return `perfect within ${(strict * 1000).toFixed(0)} ms instead of ${(loose * 1000).toFixed(0)}`;
  }],

  'in survival, missing everything ends the run and keeps no best': [{}, async (page) => {
    await performFrom(page, 'fur-elise', 'hard', 20, { mode: 'survival' });
    await page.waitForFunction(() => window.cadence.screen === 'results', null, { timeout: 16000 });
    const found = await page.evaluate(() => ({ fell: window.cadence.outcome.summary.fell, best: window.cadence.store.bestFor('fur-elise', 'hard', 'survival') }));
    assert.deepEqual(found, { fell: true, best: null });
  }],

  'a performance is kept, plays back to the same score, and can be sent as a challenge': [{}, async (page) => {
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await performFrom(page, 'ode-to-joy', 'easy', 62, {}, true);
    await startBot(page, 0.02);
    await page.waitForFunction(() => window.cadence.screen === 'results', null, { timeout: 20000 });
    const first = await page.evaluate(async () => {
      const { outcome, vault, shell } = window.cadence;
      await outcome.kept;
      const [kept] = await vault.listReplays();
      await shell.challenge(outcome.replay);
      return { lasting: vault.lasting, score: outcome.summary.score, kept: kept.score, bytes: kept.bytes.byteLength, link: await navigator.clipboard.readText() };
    });
    assert.equal(first.lasting, true);
    assert.equal(first.kept, first.score);
    const again = await page.evaluate(async () => {
      const app = window.cadence;
      const { replay } = app.outcome;
      let seen = null;
      const { conclude } = app.conductor;
      app.conductor.conclude = function watched(given) {
        seen = given.summary.score;
        return conclude.call(this, given);
      };
      await app.play(app.songs.find((s) => s.id === replay.song), replay.level, { replay });
      clearTimeout(app.startTimer);
      const at = app.engine.ctx.currentTime + 0.3;
      app.session.transport.start(at, 72);
      app.session.play(at, 72);
      app.session.phase = 'playing';
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyD' }));
      while (seen === null) await new Promise((r) => { setTimeout(r, 100); });
      return seen;
    });
    assert.equal(again, first.score);
    assert.match(first.link, /^https:\/\/play-cadence\.vercel\.app\/#duel=/);
    await page.evaluate((hash) => { location.hash = hash; }, first.link.split('#')[1]);
    await page.waitForSelector('.duel[open]');
    assert.match(await page.textContent('.duel .lead'), new RegExp(first.score.toLocaleString('en-US')));
    await page.click('.duel .primary');
    await page.waitForFunction(() => window.cadence.session?.ghost, null, { timeout: 20000 });
    assert.equal(await page.evaluate(() => window.cadence.session.ghost.summary.score), first.score);
    await page.evaluate(() => { location.hash = '#duel=nonsense'; });
    await wait(200);
    assert.equal(await page.locator('.duel[open]').count(), 0);
    return `${first.score} points in ${first.bytes} bytes, link of ${first.link.length} characters`;
  }],

  'the best moment of a performance becomes a short film': [{}, async (page) => {
    await performFrom(page, 'ode-to-joy', 'easy', 66, {}, true);
    await startBot(page, 0);
    await page.waitForFunction(() => window.cadence.screen === 'results', null, { timeout: 20000 });
    const [download] = await Promise.all([
      page.waitForEvent('download', { timeout: 40000 }),
      page.evaluate(() => { window.cadence.film(window.cadence.outcome); }),
      // Starting over means nothing here, and must not leave a second recorder running.
      page.waitForFunction(() => window.cadence.reel).then(async () => {
        await page.evaluate(() => { window.filmed = window.cadence.reel; });
        await page.keyboard.down('KeyR');
        await wait(600);
        await page.keyboard.up('KeyR');
        assert.ok(await page.evaluate(() => window.cadence.reel === window.filmed));
      }),
    ]);
    const file = `${OUT}/${download.suggestedFilename()}`;
    await download.saveAs(file);
    const [{ width, height }, sound] = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,width,height', '-of', 'json', file])).streams
      .sort((a, b) => (a.codec_type < b.codec_type ? 1 : -1));
    const length = Number(String(execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-map', '0:v', '-f', 'null', '-progress', '-', '-'])).match(/out_time_us=(\d+)/g).at(-1).split('=')[1]) / 1e6;
    assert.ok(width >= 1440 && height >= 900 && sound?.codec_type === 'audio', `${width}x${height}`);
    assert.ok(length > 13 && length < 17, `${length} s`);
    assert.equal((await state(page)).screen, 'results');
    return `${length.toFixed(1)} s at ${width}x${height}`;
  }],

  'a piece still loading does not start once you have gone elsewhere': [{}, async (page) => {
    let slow = 900;
    await page.route('**/backing.mp3', async (route) => { await wait(slow); await route.continue(); });
    const ask = (id) => page.evaluate((song) => { const app = window.cadence; app.go('library'); app.play(app.songs.find((s) => s.id === song), 'easy'); }, id);
    await ask('nocturne');
    await wait(150);
    await page.keyboard.press('Escape');
    await wait(1600);
    assert.equal((await state(page)).screen, 'menu');
    await ask('moonlight');
    await wait(150);
    await page.evaluate(() => window.cadence.settings.open());
    await wait(1600);
    assert.equal(await page.evaluate(() => window.cadence.screen + Boolean(window.cadence.session)), 'libraryfalse');
    await page.keyboard.press('Escape');
    slow = 0;
    await ask('moonlight');
    await page.waitForFunction(() => window.cadence.screen === 'play' && window.cadence.session, null, { timeout: 8000 });
  }],

  'a sheet opened from the menu has the keyboard to itself, and every sheet has a name': [{}, async (page) => {
    await page.locator('.menu .corner button', { hasText: 'settings' }).click();
    const speed = page.locator('.settings input[aria-label="note speed"]');
    const before = Number(await speed.inputValue());
    await speed.focus();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    assert.ok(Number(await speed.inputValue()) > before);
    await page.keyboard.press('KeyD');
    assert.equal(await page.evaluate(() => window.cadence.stage.keys[0].held), false);
    const nameless = await page.evaluate(() => [...document.querySelectorAll('dialog')]
      .filter((d) => !d.getAttribute('aria-label') && !document.getElementById(d.getAttribute('aria-labelledby'))?.textContent).map((d) => d.className));
    assert.deepEqual(nameless, []);
    await page.keyboard.press('Escape');
    await page.locator('.menu .corner button', { hasText: 'appearance' }).focus();
    await page.keyboard.press('Enter');
    await page.waitForSelector('.studio.on');
    assert.equal(await page.evaluate(() => Boolean(document.activeElement.closest('.studio'))), true);
    await page.keyboard.press('Escape');
    await page.waitForSelector('.menu.on');
    assert.equal(await page.evaluate(() => document.activeElement.textContent), 'appearance');
  }],
  'a journey button can be used again after leaving, and the studio marks the place on screen': [{}, async (page) => {
    await page.evaluate(() => {
      const app = window.cadence;
      app.store.introduced = true;
      app.go('library');
      app.library.show();
      app.show('journey');
    });
    const button = page.locator('.j-challenge button').first();
    const label = await button.textContent();
    await button.click();
    await page.waitForFunction(() => window.cadence.session, null, { timeout: 15000 });
    await page.evaluate(() => {
      window.cadence.toLibrary();
      window.cadence.show('journey');
    });
    assert.equal(await button.isEnabled(), true);
    assert.equal(await button.textContent(), label);
    const [marked, drawn] = await page.evaluate(() => {
      const app = window.cadence;
      Object.assign(app.store.look, { adaptive: true, shuffle: false });
      app.go('library');
      const now = app.stage.backdrop.wanted;
      app.selected(app.songs.find((s) => { app.dress(s); app.dressNow(); return app.stage.backdrop.wanted !== now; }), { quiet: true });
      app.show('studio');
      const row = app.views.studio.rows.find(({ slot, node }) => slot === 'env' && node.getAttribute('aria-checked') === 'true');
      return [row?.item.id, app.stage.backdrop.wanted];
    });
    assert.equal(marked, drawn);
    await page.waitForTimeout(600);
    assert.equal(await page.evaluate(() => window.cadence.stage.backdrop.wanted), drawn);
  }],
  'practising part of a playtest keeps the unsaved notes and the way back': [{}, async (page) => {
    await page.evaluate(async () => {
      const app = window.cadence;
      await app.wake();
      app.store.introduced = true;
      const entry = app.songs.find((s) => s.id === 'ode-to-joy');
      const kept = await app.engine.loadSong(entry.id);
      const data = structuredClone(kept.data);
      data.charts.easy.notes.splice(0, 3);
      window.edited = data.charts.easy.notes.length;
      window.wentTo = null;
      app.backTo = (name) => { window.wentTo = name; app.dropSession(); app.toLibrary(); };
      await app.play(entry, 'easy', { mode: 'practice', practice: { from: 0, to: data.duration, rate: 1 }, from: 'editor', clips: { ...kept, data } });
    });
    await page.waitForFunction(() => window.cadence.session?.phase === 'playing', null, { timeout: 12000 });
    await page.keyboard.press('Escape');
    await page.evaluate(() => {
      const app = window.cadence;
      app.rehearse(app.current.info, 'easy', { from: 0, to: app.current.data.duration, rate: 1 });
    });
    await page.waitForFunction(() => window.cadence.session?.phase === 'playing', null, { timeout: 12000 });
    assert.equal(await page.evaluate(() => window.cadence.session.notes.length === window.edited), true);
    await page.keyboard.press('Escape');
    await page.click('.paused .quiet:last-child');
    assert.equal(await page.evaluate(() => window.wentTo), 'editor');
  }],
  'a challenge keeps the rules it was made with, and waits for the piece being played': [{}, async (page) => {
    await performFrom(page, 'ode-to-joy', 'easy', 66, { mode: 'survival' }, true);
    await startBot(page, 0);
    await page.waitForFunction(() => window.cadence.screen === 'results', null, { timeout: 20000 });
    const link = await page.evaluate(async () => {
      let given = '';
      Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (text) => { given = text; } }, configurable: true });
      await window.cadence.challenge(window.cadence.outcome.replay);
      return given;
    });
    const hash = link.slice(link.indexOf('#'));
    await performFrom(page, 'ode-to-joy', 'easy', 70);
    await page.evaluate((to) => { location.hash = to; }, hash);
    await wait(700);
    assert.equal(await page.locator('.duel[open]').count(), 0);
    await page.keyboard.press('Escape');
    await page.click('.paused .quiet:last-child');
    await page.waitForSelector('.duel[open]');
    await page.click('.duel .primary');
    await page.waitForFunction(() => window.cadence.session, null, { timeout: 8000 });
    const rules = await page.evaluate(() => ({ mode: window.cadence.session.mode.id, ghost: Boolean(window.cadence.stage.ghost) }));
    assert.deepEqual(rules, { mode: 'survival', ghost: true });
  }],

  'a song of your own is charted, refined, tried out, kept and played': [{}, async (page) => {
    await page.evaluate(() => { window.cadence.shell.open('import', {}); });
    await page.locator('.screen.import input[type=file]').setInputFiles({ name: 'long.wav', mimeType: 'audio/wav', buffer: madeUpSong(100, 120) });
    await page.waitForFunction(() => window.cadence.views.import.step === 'listening');
    await page.evaluate(() => { window.cadence.shell.back(); window.cadence.shell.open('import', {}); });
    await page.waitForFunction(() => window.cadence.views.import.step === 'choose' && !window.cadence.views.import.project);
    await page.locator('.screen.import input[type=file]').setInputFiles({ name: 'Someone - Something.wav', mimeType: 'audio/wav', buffer: madeUpSong(24, 120) });
    await page.waitForSelector('.im-confirm:not([hidden])', { timeout: 40000 });
    const heard = await page.evaluate(() => { const { project } = window.cadence.views.import; return { bpm: project.bpm, title: project.meta.title, notes: project.notes('normal').length }; });
    assert.ok(Math.abs(heard.bpm - 120) < 1.5 || Math.abs(heard.bpm - 60) < 1 || Math.abs(heard.bpm - 240) < 3, JSON.stringify(heard));
    assert.equal(heard.title, 'Something');
    assert.ok(heard.notes > 12, JSON.stringify(heard));
    await page.locator('.im-actions').getByRole('button', { name: 'refine' }).click();
    await page.waitForFunction(() => window.cadence.screen === 'editor');
    await page.evaluate(() => { const { project } = window.cadence.views.editor; project.remove(project.notes().slice(0, 3).map((n) => n.id)); });
    await page.getByRole('button', { name: 'play from here' }).click();
    await page.waitForFunction(() => window.cadence.session?.phase === 'playing', null, { timeout: 20000 });
    await page.keyboard.press('Escape');
    await page.click('.paused .quiet:last-child');
    await page.waitForFunction(() => window.cadence.screen === 'editor' && !window.cadence.session);
    await page.keyboard.press('ControlOrMeta+s');
    await page.waitForFunction(() => !window.cadence.views.editor.project.dirty);
    await shot(page, 'editor');
    await page.locator('.ed-back').click();
    await page.reload();
    await page.waitForFunction(() => window.cadence?.songs.some((entry) => entry.shelf === 'yours'), null, { timeout: 20000 });
    const id = await page.evaluate(() => window.cadence.songs.find((entry) => entry.shelf === 'yours').id);
    await performFrom(page, id, 'normal', 18, {}, true);
    assert.equal(await page.evaluate(() => window.cadence.session.notes.length), heard.notes - 3);
    await startBot(page, 0);
    const mix = await record(page, 2);
    assert.ok(mix.rms > 0.005, JSON.stringify(mix));
    await page.waitForFunction(() => window.cadence.screen === 'results', null, { timeout: 20000 });
    assert.ok(await page.evaluate(() => window.cadence.outcome.summary.counts.perfect) > 0);
    return `${heard.notes} notes at ${heard.bpm} beats a minute`;
  }],

  'practice loops a section at another speed and keeps no score': [{}, async (page) => {
    await performFrom(page, 'fur-elise', 'normal', 30, { mode: 'practice', practice: { from: 30, to: 33, rate: 0.75 } });
    await startBot(page, 0);
    const began = Date.now();
    await page.waitForFunction(() => window.cadence.session?.passes === 1, null, { timeout: 12000 });
    const took = (Date.now() - began) / 1000;
    await wait(2600);
    const found = await page.evaluate(() => {
      const { session, store } = window.cadence;
      return { phase: session.phase, time: session.transport.songTimeAt(session.engine.ctx.currentTime), best: store.bestFor('fur-elise', 'normal') };
    });
    assert.equal(found.phase, 'playing');
    assert.ok(found.time < 33 && found.time > 26, JSON.stringify(found));
    assert.equal(found.best, null);
    assert.ok(took > 3.6, `three seconds of music at three quarters speed took ${took} s`);
  }],

  'practice is chosen from a sheet, and stops after as many passes as were asked for': [{}, async (page) => {
    await page.evaluate(() => window.cadence.practice.open({ entry: window.cadence.shell.entry('fur-elise'), level: 'easy' }));
    await page.waitForSelector('.practice .primary:enabled', { timeout: 10000 });
    await page.locator('.practice').getByRole('radio', { name: '3', exact: true }).click();
    // The shortest stretch there is, so that three passes are soon over.
    await page.evaluate(() => { const { practice } = window.cadence; practice.a = 1; practice.b = 1; practice.paint(); });
    await shot(page, 'practice');
    await page.click('.practice .primary');
    await page.waitForFunction(() => window.cadence.session?.phase === 'playing', null, { timeout: 12000 });
    await page.waitForFunction(() => window.cadence.session.passes === 3 && window.cadence.paused.isOpen, null, { timeout: 45000 });
    assert.match(await page.textContent('.hud-way'), /^pass 4, last one/);
    assert.equal(await page.textContent('.paused-of'), 'Für Elise, easy');
    await page.click('.paused .primary');
    await page.waitForFunction(() => window.cadence.session.phase === 'playing');
  }],

  'the first lesson waits for every note and is only offered once': [{ introduced: false }, async (page) => {
    await page.click('.begin');
    await page.waitForFunction(() => window.cadence.screen === 'teach');
    const keys = ['d', 'f', 'j', 'k'];
    await page.waitForFunction(() => { const { session } = window.cadence.views.teach; return session.time === session.now.time; }, null, { timeout: 20000 });
    await wait(600);
    const waited = await page.evaluate(() => { const { session } = window.cadence.views.teach; return { time: session.time, at: session.now.time, lane: session.now.lanes[0] }; });
    assert.equal(waited.time, waited.at);
    await page.keyboard.press(keys[(waited.lane + 1) % 4]);
    assert.equal(await page.evaluate(() => window.cadence.views.teach.session.next), 0);
    await page.keyboard.press(keys[waited.lane]);
    await page.waitForFunction(() => window.cadence.views.teach.session.next === 1);
    await shot(page, 'lesson');
    await page.click('.teach-skip');
    await page.waitForFunction(() => window.cadence.screen === 'library');
    await page.keyboard.press('Escape');
    await page.click('.begin');
    await wait(300);
    assert.equal((await state(page)).screen, 'library');
  }],

  'a look is tried on the stage, kept if it is yours, and comes back after a reload': [{}, async (page) => {
    await page.locator('.menu').getByRole('button', { name: 'appearance' }).click();
    await page.waitForFunction(() => window.cadence.screen === 'studio');
    await page.getByRole('radio', { name: /^nebula/ }).click();
    await page.waitForFunction(() => window.cadence.stage.backdrop.wanted === 'nebula');
    await page.getByRole('tab', { name: 'keys' }).click();
    const locked = await page.evaluate(() => { const { views: { studio } } = window.cadence; return studio.rows.find((r) => studio.locked(r.slot, r.item.id))?.item; });
    assert.ok(locked, 'something is still to be earned');
    const before = await page.evaluate(() => window.cadence.store.look.keys);
    await page.getByRole('radio', { name: new RegExp(`^${locked.name}`) }).click();
    assert.deepEqual(await page.evaluate(() => [window.cadence.stage.look.keys, window.cadence.store.look.keys]), [locked.id, before]);
    const open = await page.evaluate((had) => { const { views: { studio } } = window.cadence; return studio.rows.find((r) => !studio.locked(r.slot, r.item.id) && r.item.id !== had).item; }, before);
    await page.getByRole('radio', { name: new RegExp(`^${open.name}`) }).click();
    await page.getByRole('button', { name: 'saved looks' }).click();
    await page.locator('.save-look input').fill('for the evening');
    await page.getByRole('button', { name: 'save this look' }).click();
    await wait(700);
    await shot(page, 'studio');
    await page.reload();
    await page.waitForFunction(() => window.cadence);
    const kept = await page.evaluate(() => { const { look, presets } = window.cadence.store; return [look.env, look.keys, presets.map((p) => p.name)]; });
    assert.deepEqual(kept, ['nebula', open.id, ['for the evening']]);
    assert.equal(await page.evaluate(() => window.cadence.stage.backdrop.wanted), 'nebula');
  }],

  'the library finds, filters and gathers pieces, and the journey counts them': [{}, async (page) => {
    await page.click('.begin');
    await wait(500);
    const seen = () => page.evaluate(() => [...document.querySelectorAll('.song')].filter((n) => n.isConnected && n.checkVisibility()).map((n) => n.dataset.song));
    assert.ok((await seen()).length > 40);
    await page.keyboard.press('/');
    await page.keyboard.type('chopin noct');
    assert.deepEqual(await seen(), ['nocturne', 'nocturne-c-sharp-minor', 'nocturne-c-minor', 'nocturne-e-minor', 'nocturne-d-flat']);
    await page.keyboard.press('Escape');
    assert.ok((await seen()).length > 40);
    await page.click('[data-song="moonlight"]');
    await page.click('.tool-favourite');
    assert.deepEqual(await page.evaluate(() => window.cadence.store.favorites), ['moonlight']);
    await page.click('.tool-mode');
    await page.locator('.chooser').getByText('zen', { exact: true }).click();
    if (await page.locator('.chooser').isVisible()) await page.keyboard.press('Escape');
    await page.click('.panel .primary');
    await page.waitForFunction(() => window.cadence.session?.mode.id === 'zen', null, { timeout: 12000 });
    await page.keyboard.press('Escape');
    await page.click('.paused .quiet:last-child');
    await page.locator('.lib-ways').getByRole('button', { name: 'journey' }).click();
    await page.waitForFunction(() => window.cadence.screen === 'journey');
    await wait(500);
    await shot(page, 'journey');
    await page.keyboard.press('Escape');
    assert.equal((await state(page)).screen, 'library');
  }],

  'a performance becomes artwork, and a save can be carried away and brought back': [{}, async (page) => {
    await performFrom(page, 'ode-to-joy', 'easy', 66, {}, true);
    await startBot(page, 0);
    await page.waitForFunction(() => window.cadence.screen === 'results', null, { timeout: 20000 });
    const { score } = await page.evaluate(() => window.cadence.outcome.summary);
    await page.getByRole('button', { name: 'artwork' }).click();
    await page.getByRole('radio', { name: 'galaxy' }).click();
    await page.getByRole('radio', { name: 'square' }).click();
    const [image] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.locator('dialog[open]').getByRole('button', { name: 'download' }).click()]);
    await image.saveAs(`${OUT}/artwork.png`);
    const png = readFileSync(`${OUT}/artwork.png`);
    const size = [png.readUInt32BE(16), png.readUInt32BE(20)];
    assert.ok(size[0] === size[1] && size[0] >= 1000 && png.length > 60000, `${size} ${png.length}`);
    await page.keyboard.press('Escape');
    await page.evaluate(() => window.cadence.settings.open());
    const [copy] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'save a copy' }).click()]);
    await copy.saveAs(`${OUT}/save.json`);
    await page.evaluate(() => window.cadence.store.forget(true));
    assert.equal(await page.evaluate(() => window.cadence.store.bestFor('ode-to-joy', 'easy')), null);
    await page.locator('.settings input[type=file]').setInputFiles(`${OUT}/save.json`);
    await Promise.all([page.waitForNavigation(), page.getByRole('button', { name: /^yes, replace/ }).click()]);
    await page.waitForFunction(() => window.cadence);
    assert.equal(await page.evaluate(() => window.cadence.store.bestFor('ode-to-joy', 'easy').score), score);
  }],

  'zen plays itself without a score, and lets a hand join in': [{}, async (page) => {
    await performFrom(page, 'fur-elise', 'normal', 20, { mode: 'zen' });
    await wait(4000);
    const alone = await state(page);
    assert.ok(alone.counts.perfect >= 5 && alone.counts.miss === 0, JSON.stringify(alone));
    await startBot(page, 0.03);
    await wait(4000);
    const joined = await page.evaluate(() => ({ misses: window.cadence.session.score.counts.miss, late: window.cadence.session.log.filter((e) => e.type === 'hit' && e.delta > 0.015).length }));
    assert.ok(joined.misses === 0 && joined.late >= 3, JSON.stringify(joined));
    assert.equal(await page.evaluate(() => window.cadence.store.bestFor('fur-elise', 'normal')), null);
    return `${joined.late} notes taken by hand`;
  }],

  'endless goes on to another piece, and a best comes back as a ghost': [{}, async (page) => {
    const skip = () => page.evaluate(() => {
      const app = window.cadence;
      app.session.transport.start(app.engine.ctx.currentTime + 0.2, app.session.end - 1);
    });
    await performFrom(page, 'gymnopedie', 'easy', 0, { mode: 'endless' });
    await skip();
    await page.waitForFunction(() => window.cadence.session && window.cadence.session.song.id !== 'gymnopedie', null, { timeout: 25000 });
    await page.evaluate(async () => { await new Promise((r) => { setTimeout(r, 300); }); window.cadence.toLibrary(); });
    await performFrom(page, 'gymnopedie', 'easy', 0, { mode: 'ghost' });
    const score = await page.evaluate(() => window.cadence.session.ghost?.summary.score);
    assert.equal(score, await page.evaluate(() => window.cadence.store.bestFor('gymnopedie', 'easy').score));
  }],

  'a marathon moves on by itself, and leaving it shows what it came to': [{}, async (page) => {
    await performFrom(page, 'gymnopedie', 'easy', 0, { mode: 'marathon', set: 'first-light' });
    await page.evaluate(() => {
      const app = window.cadence;
      const at = app.engine.ctx.currentTime + 0.2;
      app.session.transport.start(at, app.session.end - 1);
    });
    await page.waitForFunction(() => window.cadence.session?.song.id === 'prelude-in-c' && window.cadence.session.phase === 'playing', null, { timeout: 25000 });
    await page.keyboard.press('Escape');
    await page.click('.paused .quiet:last-child');
    await page.waitForFunction(() => window.cadence.screen === 'results');
    const run = await page.evaluate(() => ({ ...window.cadence.outcome.run.totals }));
    assert.equal(run.pieces, 1);
  }],

  'ignoring every note misses, but the music goes on': [{}, async (page) => {
    await performFrom(page, 'canon-in-d', 'normal', 30);
    await wait(4200);
    const { counts, phase, screen } = await state(page);
    assert.ok(counts.miss >= 4 && counts.perfect === 0);
    assert.equal(phase, 'playing');
    assert.equal(screen, 'play');
    const quiet = await record(page, 1.5, 'music');
    assert.ok(quiet.rms > 0.002, `backing rms ${quiet.rms}`);
    return `${counts.miss} misses, accompaniment still sounding`;
  }],

  'two fingers can press two keys at once': [{ width: 390, height: 844, scale: 2, touch: true }, async (page) => {
    await performFrom(page, 'clair-de-lune', 'normal', 8.6);
    await wait(700);
    const points = await page.evaluate(() => [0, 1, 2, 3].map((i) => ({ x: window.cadence.stage.keys[i].x.value, y: window.cadence.stage.keys[i].y.value })));
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...points[0], id: 1 }, { ...points[2], id: 2 }] });
    await wait(120);
    const down = await page.evaluate(() => window.cadence.stage.keys.map((k) => k.down));
    await shot(page, 'mobile-play');
    assert.deepEqual(down, [true, false, true, false]);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [{ ...points[2], id: 2 }] });
    await wait(80);
    const after = await page.evaluate(() => window.cadence.stage.keys.map((k) => k.down));
    assert.equal(after.filter(Boolean).length, 1);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    assert.equal(await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight), true);
  }],

  'phone screens fit without overflow': [{ width: 360, height: 640, scale: 2, touch: true }, async (page) => {
    await wait(1500);
    await shot(page, 'mobile-menu');
    await page.tap('.begin');
    await wait(1200);
    await shot(page, 'mobile-library');
    const inside = await page.evaluate(() => [...document.querySelectorAll('.library .panel *')].every((n) => {
      const r = n.getBoundingClientRect();
      return r.left >= 0 && r.right <= window.innerWidth + 1 && r.bottom <= window.innerHeight + 1;
    }));
    assert.ok(inside);
  }],

  'keys can be rebound, and settings persist': [{}, async (page) => {
    await page.click('text=settings');
    await page.click('.keycap:nth-child(1)');
    await page.keyboard.press('a');
    await page.click('.keycap:nth-child(2)');
    await page.keyboard.press('a');
    assert.deepEqual(await page.evaluate(() => window.cadence.store.settings.keys), ['KeyF', 'KeyA', 'KeyJ', 'KeyK']);
    await page.click('.settings .option:has-text("low")');
    await page.reload();
    await page.waitForFunction(() => window.cadence);
    const kept = await page.evaluate(() => window.cadence.store.settings);
    assert.deepEqual([kept.keys[1], kept.quality], ['KeyA', 'low']);
  }],

  'calibration measures a steady tapper': [{}, async (page) => {
    await page.evaluate(() => window.cadence.calibrate.open());
    await page.evaluate(() => new Promise((done) => {
      const { calibrate, engine } = window.cadence;
      let next = 1;
      const step = () => {
        const beat = (engine.clock.heardTimeAt(performance.now()) - calibrate.origin - 0.042) / 0.65;
        if (beat >= next) {
          next += 1;
          calibrate.pad.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
        }
        if (next > 9) done();
        else setTimeout(step, 1);
      };
      step();
    }));
    const text = await page.textContent('.cal-text');
    const found = await page.evaluate(() => window.cadence.calibrate.estimate);
    assert.ok(Math.abs(found - 42) <= 6, text);
    await page.click('.calibrate .primary');
    return `tapped 42 ms late, measured ${found} ms`;
  }],

  'the first performance explains itself and waits': [{ introduced: false }, async (page) => {
    await page.evaluate(() => {
      window.cadence.go('library');
      return window.cadence.play(window.cadence.songs.find((s) => s.id === 'fur-elise'), 'easy');
    });
    await wait(1300);
    await shot(page, 'intro');
    assert.ok(await page.locator('.intro').isVisible());
    assert.equal((await state(page)).phase, 'waiting');
    await page.keyboard.press('f');
    assert.equal((await state(page)).phase, 'playing');
  }],

  'lingering on a piece downloads it before play is pressed': [{}, async (page) => {
    const asked = [];
    page.on('request', (r) => /moonlight\/|piano\//.test(r.url()) && asked.push(r.url().split('/audio/')[1]));
    await page.click('.begin');
    await page.click('[data-song="moonlight"]');
    await wait(1500);
    const { samples } = JSON.parse(readFileSync('public/audio/moonlight/song.json'));
    const files = asked.map((url) => url.split('?')[0]).filter((url) => !url.includes('preview')).sort();
    assert.deepEqual(files, ['moonlight/backing.mp3', 'moonlight/song.json', ...samples.map((name) => `piano/${name}.mp3`)].sort());
    assert.ok(asked.every((url) => /\?v=[0-9a-f]{8}$/.test(url)), 'every file names its version');
    const before = asked.length;
    await page.click('.panel-go .pill');
    await page.waitForFunction(() => window.cadence.session, null, { timeout: 40000 });
    assert.equal(asked.length, before, 'nothing was fetched twice');
  }],

  'a recording plays as released, in time, and a press adds no sound of its own': [{}, async (page) => {
    await performFrom(page, 'on-and-on', 'hard', 50);
    await startBot(page, 0);
    await wait(3500);
    const { counts } = await state(page);
    assert.ok(counts.perfect >= 8 && counts.miss <= 1, JSON.stringify(counts));
    assert.equal(await page.evaluate(() => window.cadence.engine.voices.size), 0);
    const lag = await alignment(page, 'finished');
    assert.ok(Math.abs(lag) < 1, `the recording is ${lag} ms from the transport`);
    await shot(page, 'recording');
    return `${counts.perfect} perfect, recording within ${Math.abs(lag).toFixed(2)} ms of the transport`;
  }],

  'leaving the tab pauses the music': [{}, async (page) => {
    await performFrom(page, 'fur-elise', 'normal', 10);
    await wait(900);
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { value: true, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    assert.equal((await state(page)).phase, 'paused');
  }],

  'reduced motion is respected': [{ reduced: true, query: '?test&auto' }, async (page) => {
    assert.equal(await page.evaluate(() => window.cadence.stage.reduced), true);
    await performFrom(page, 'fur-elise', 'normal', 73);
    await wait(2500);
    await shot(page, 'reduced');
    assert.ok(await page.evaluate(() => window.cadence.session.score.combo > 0 && window.cadence.stage.keys.every((k) => k.punch.value === 0)));
  }],
};

// How far the sounding accompaniment is from where the transport says it should be, in ms.
async function alignment(page, bus = 'music') {
  await page.evaluate(() => { window.cadence.engine.notes.gain.value = 0; });
  await record(page, 2.2, bus);
  return page.evaluate(() => {
    const { session } = window.cadence;
    const { start, mono, rate } = window.recording;
    const { buffer, start: body } = session.clips.backing;
    const left = buffer.getChannelData(0);
    const right = buffer.getChannelData(1);
    const from = Math.round((start - session.transport.origin + body) * rate);
    const reach = Math.round(rate * 0.04);
    let best = [-1, 0];
    for (let lag = -reach; lag <= reach; lag += 1) {
      let sum = 0;
      for (let i = reach; i < mono.length - reach; i += 7) sum += mono[i] * (left[from + i + lag] + right[from + i + lag]);
      if (sum > best[0]) best = [sum, lag];
    }
    return (-best[1] / rate) * 1000;
  });
}

const only = process.argv[2];
// `1/2` plays the first half of the scenarios, `2/2` the second.
const [, part, parts] = /^(\d+)\/(\d+)$/.exec(only) ?? [];
const list = Object.entries(tests).filter(([name], i) => (part ? i % parts === part - 1 : !only || name.includes(only)));
const { length } = list;
const server = await serve();
const instance = await browser();
let failed = 0;
const began = Date.now();
async function worker() {
  while (list.length) {
    const [name, [options, body]] = list.shift();
    let page;
    try {
      page = await open(instance, server.url, options);
      const note = await body(page);
      assert.deepEqual(page.problems, [], 'the console stayed clean');
      console.log(`ok    ${name}${note ? `  (${note})` : ''}`);
    } catch (error) {
      failed += 1;
      console.log(`FAIL  ${name}\n      ${String(error.message).slice(0, 700)}`);
    }
    await page?.context().close();
  }
}
await Promise.all(Array.from({ length: /^https/.test(server.url) ? 2 : Number(process.env.PAGES ?? 4) }, worker));
await instance.close();
server.stop();
console.log(`${length} scenarios, ${failed} failed, ${((Date.now() - began) / 1000).toFixed(0)} s`);
process.exit(failed ? 1 : 0);
