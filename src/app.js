import { AudioEngine } from './audio/engine.js';
import { trackFor } from './audio/listener.js';
import { loadJson } from './audio/loader.js';
import { Session } from './game/session.js';
import { Input } from './input/input.js';
import { Stage } from './render/stage.js';
import { pairedWith } from './look/registry.js';
import { Store } from './store.js';
import { Calibrate } from './ui/calibrate.js';
import { creditsDialog } from './ui/credits.js';
import { dialog, h, keyName } from './ui/dom.js';
import { exportImage } from './ui/export.js';
import { Hud } from './ui/hud.js';
import { Library } from './ui/library.js';
import { Results } from './ui/results.js';
import { Notices } from './ui/notice.js';
import { Settings } from './ui/settings.js';
import { download, share } from './share.js';

const BASE = import.meta.env.BASE_URL;
const params = new URLSearchParams(location.search);
// Do, re, mi, sol: the menu's keys already make music.
const MENU_PITCHES = [1, 9 / 8, 5 / 4, 3 / 2];

export class App {
  static async start(canvas, root) {
    const [library] = await Promise.all([
      loadJson(`${BASE}audio/library.json`, { cache: 'no-cache' }),
      document.fonts.load('600 58px "Outfit Variable"').catch(() => {}),
    ]);
    return new App(canvas, root, library);
  }

  constructor(canvas, root, { songs, piano }) {
    this.songs = songs;
    this.store = new Store();
    this.engine = new AudioEngine(this.store.settings, Object.fromEntries([['piano', piano], ...songs.map((s) => [s.id, s.v])]));
    this.stage = new Stage(canvas, this.store.settings, this.store.look);
    this.input = new Input(canvas, this.store.settings);
    this.announcer = document.getElementById('announce');
    this.screen = 'menu';
    this.token = 0;
    this.buildScreens(root);
    this.bind();
    this.syncKeys();
    this.dress(songs[this.library.index], true);
    this.stage.portrait.setContour(songs[this.library.index].contour, true);
    this.stage.setPalette(songs[this.library.index].palette);
    this.go('menu');
    this.last = performance.now();
    this.interval = 1000 / 60;
    requestAnimationFrame((t) => this.frame(t));
    if (params.has('song')) this.jump();
    if (params.has('test')) window.cadence = this;
  }

  // What every screen may ask of the rest of the game.
  makeShell() {
    const { store, engine, stage } = this;
    this.notices = new Notices({ sound: (name) => engine.effect(name, { level: 0.5 }), say: (text) => this.say(text) });
    return {
      store, engine, stage, download, share,
      songs: this.songs,
      entry: (id) => this.songs.find((s) => s.id === id) ?? null,
      open: (name, given) => this.show(name, given),
      back: () => this.stepBack(),
      play: (entry, level, how) => this.play(entry, level, how),
      say: (text) => this.say(text),
      notice: (item) => this.notices.add(item),
      sound: (name, options) => engine.effect(name, options),
      dress: (...given) => this.dress(...given),
      changed: () => {
        store.save();
        this.settingsChanged();
        this.dress();
      },
    };
  }

  // Opens a screen of the new kind: { node, show, hide, place, keyDown }.
  show(name, given = {}) {
    const next = this.views[name];
    if (this.view && this.view !== next) this.view.hide?.();
    if (this.screen !== name) this.trail.push(this.screen);
    this.view = next;
    this.go(name);
    next.show(given);
    next.place?.(this.stage);
  }

  stepBack() {
    const to = this.trail.pop() ?? 'menu';
    this.engine.effect('back', { level: 0.4 });
    this.view?.hide?.();
    this.view = null;
    if (this.views[to]) {
      this.view = this.views[to];
      this.go(to);
      this.view.show({});
      this.view.place?.(this.stage);
    } else if (to === 'library') this.toLibrary();
    else this.go('menu');
  }

  buildScreens(root) {
    this.trail = [];
    this.views = {};
    this.view = null;
    this.shell = this.makeShell();
    this.settings = new Settings({
      store: this.store, engine: this.engine, onChange: () => this.settingsChanged(), onCalibrate: () => {
        this.settings.node.close();
        this.calibrate.open();
      },
    });
    this.calibrate = new Calibrate({ engine: this.engine, store: this.store, onSaved: (ms) => this.say(`Timing set to ${ms} milliseconds`) });
    this.credits = creditsDialog(this.songs);
    this.library = new Library({
      songs: this.songs, store: this.store, onSelect: (song, how) => this.selected(song, how), onPlay: (song, level) => this.play(song, level), onBack: () => this.back(),
    });
    this.hud = new Hud({ onPause: () => this.pause() });
    this.results = new Results({
      onAgain: () => this.play(this.current.info, this.current.level),
      onLibrary: () => this.toLibrary(),
      onMenu: () => this.toMenu(),
      onImage: () => exportImage(this.stage, this.current),
      onCorrect: (ms) => this.correct(ms),
    });
    this.beginButton = h('button.pill.primary.begin', { type: 'button', onclick: () => this.begin() }, h('span.pill-label', 'begin'));
    this.menu = h('section.screen.menu', { 'aria-label': 'cadence' },
      h('div.title', h('h1', { 'aria-label': 'cadence.' }, [...'cadence.'].map((c, i) => h('span', { 'aria-hidden': 'true', style: `--i:${i}` }, c))),
        h('p.tagline', 'every note, in motion.'), this.beginButton),
      h('footer.corner', h('button.quiet', { type: 'button', onclick: () => this.settings.open() }, 'settings'),
        h('button.quiet', { type: 'button', onclick: () => this.credits.showModal() }, 'credits')));
    this.paused = dialog('paused',
      h('h2', 'paused'),
      h('button.pill.primary', { type: 'button', onclick: () => this.resume() }, h('span.pill-label', 'resume')),
      h('button.quiet', { type: 'button', onclick: () => this.restart() }, 'start over'),
      h('button.quiet', { type: 'button', onclick: () => this.leave() }, 'choose another'));
    this.paused.addEventListener('cancel', (e) => {
      e.preventDefault();
      this.resume();
    });
    this.paused.addEventListener('pointerdown', (e) => e.target === this.paused && e.stopImmediatePropagation(), true);
    this.library.node.append(h('footer.corner', h('button.quiet', { type: 'button', onclick: () => this.settings.open() }, 'settings')));
    this.screens = { menu: this.menu, library: this.library.node, play: this.hud.node, results: this.results.node };
    root.append(...Object.values(this.screens), this.settings.node, this.calibrate.node, this.credits, this.paused, this.notices.node);
  }

  bind() {
    const { input, stage } = this;
    input.laneAt = (x, y) => stage.laneAt(x, y);
    input.canSlide = (lane, at) => this.session?.canSlide(lane, at) ?? false;
    input.onPress = (lane, at, how) => this.press(lane, at, how);
    input.onRelease = (lane, at) => {
      stage.releaseKey(lane);
      this.session?.release(lane, at);
    };
    window.addEventListener('resize', () => this.resized());
    window.visualViewport?.addEventListener('resize', () => this.resized());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.pause();
        this.engine.stopPreview(0.1);
      }
    });
    window.addEventListener('keydown', (e) => {
      if (e.code !== 'Escape' || document.querySelector('dialog[open]')) return;
      // Otherwise the same key press goes on to dismiss the sheet it just opened.
      e.preventDefault();
      if (this.screen === 'play') this.pause();
      else if (this.view) this.stepBack();
      else if (this.screen === 'library') this.back();
      else if (this.screen === 'results') this.toLibrary();
    });
  }

  resized() {
    this.stage.resize();
    this.hud.place(this.stage);
    this.results.place(this.stage);
  }

  settingsChanged() {
    this.syncKeys();
    this.stage.recolor();
    this.stage.resize();
  }

  syncKeys() {
    this.stage.renderer.drawLetters(this.store.settings.keys.map((code) => keyName(code)));
  }

  say(text) {
    this.announcer.textContent = text;
  }

  go(name) {
    this.screen = name;
    this.notices.hold(name === 'play');
    for (const [key, node] of Object.entries(this.screens)) {
      node.classList.toggle('on', key === name);
      node.inert = key !== name;
    }
    this.stage.setMode(name);
    this.input.enabled = name === 'play' || name === 'menu';
    this.input.releaseAll();
    document.body.dataset.screen = name;
  }

  async wake() {
    try {
      await this.engine.wake();
      if (!this.watching) {
        this.watching = true;
        // Phone calls, headphones and system sounds can stop the audio clock mid-song.
        this.engine.ctx.addEventListener('statechange', () => {
          if (this.engine.ctx.state !== 'running') this.pause();
        });
      }
    } catch (error) {
      console.error(error);
    }
  }

  async begin() {
    const waking = this.wake();
    this.library.setLoading(null);
    this.go('library');
    this.library.show();
    await waking;
    await Promise.race([this.engine.shared, new Promise((done) => { setTimeout(done, 300); })]).catch(() => {});
    this.engine.effect('begin', { level: 0.55 });
    this.engine.effect('swell', { level: 0.22 });
  }

  back() {
    this.engine.stopPreview();
    this.engine.effect('back', { level: 0.4 });
    this.go('menu');
    this.beginButton.focus({ focusVisible: false });
  }

  selected(song, { quiet, same, tick }) {
    this.dress(song);
    this.stage.setPalette(song.palette);
    this.stage.portrait.setContour(song.contour);
    clearTimeout(this.previewTimer);
    clearTimeout(this.prefetchTimer);
    this.prefetchTimer = setTimeout(() => this.screen === 'library' && !this.session && this.engine.prefetch(song.id), 700);
    if (tick) this.engine.effect('tick', { level: 0.4 });
    if (quiet) return;
    this.stage.portrait.swell.velocity += 3;
    this.engine.effect('tick', { level: 0.5 });
    if (same && this.engine.preview) {
      this.engine.stopPreview();
      return;
    }
    this.engine.stopPreview();
    this.previewTimer = setTimeout(() => this.screen === 'library' && this.engine.startPreview(song.id), 260);
  }

  async play(info, level) {
    const token = ++this.token;
    clearTimeout(this.previewTimer);
    clearTimeout(this.prefetchTimer);
    await this.wake();
    this.engine.effect('choose', { level: 0.5 });
    this.library.setLoading(0);
    try {
      const [clips] = await Promise.all([
        this.engine.loadSong(info.id, (p) => token === this.token && this.library.setLoading(p)),
        this.engine.shared,
      ]);
      if (token !== this.token) return;
      this.library.setLoading(null);
      this.engine.stopPreview(0.6);
      this.current = { info, level, data: clips.data, clips };
      this.open();
    } catch (error) {
      console.error(error);
      if (token !== this.token) return;
      this.library.setLoading(null);
      this.library.best.textContent = 'could not load this piece. check your connection and try again.';
    }
  }

  open() {
    const { data, clips, level } = this.current;
    const auto = params.has('auto');
    this.session = new Session({ engine: this.engine, song: data, level, clips, settings: this.store.settings, auto });
    this.session
      .on('judged', (event) => this.judged(event))
      .on('count', (left) => {
        this.hud.beat(left);
        this.stage.countPulse(left);
      })
      .on('finished', (summary) => this.finish(summary));
    this.session.performed = { press: (lane) => this.stage.pressKey(lane), release: (lane) => this.stage.releaseKey(lane) };
    this.engine.effect('swell', { level: 0.2 });
    this.stage.setPalette(this.current.info.palette);
    this.stage.feel.setTrack(null);
    trackFor(this.current.info.id, clips).then((track) => {
      if (track && this.current?.clips === clips) this.stage.feel.setTrack(track, data.duration);
    });
    this.stage.beginSong(this.session);
    this.hud.open(data);
    this.go('play');
    this.dress(this.current.info);
    this.hud.place(this.stage);
    this.say(`${data.title}, ${level}. ${this.session.notes.length} notes.`);
    document.activeElement?.blur();
    this.waiting = !this.store.introduced && !auto;
    if (this.waiting) {
      this.hud.showIntro(this.store.settings.keys.map(keyName), matchMedia('(pointer: coarse)').matches);
    } else this.beginSoon();
  }

  beginSoon() {
    clearTimeout(this.startTimer);
    const { session } = this;
    this.startTimer = setTimeout(() => {
      if (this.session !== session || session.phase !== 'waiting' || this.paused.open) return;
      if (document.hidden || !this.engine.ready) this.pause();
      else session.begin();
    }, 900);
  }

  press(lane, at, how) {
    if (this.screen === 'menu') {
      this.stage.pressKey(lane, 0.8);
      this.ring(lane);
      return;
    }
    this.stage.pressKey(lane);
    if (!this.session) return;
    if (this.waiting) {
      this.waiting = false;
      this.store.introduced = true;
      this.store.save();
      this.hud.hideIntro();
      this.session.begin();
      return;
    }
    if (how === 'touch' && navigator.vibrate && this.session.phase === 'playing') navigator.vibrate(6);
    this.session.press(lane, at);
  }

  // Playing the menu's keys rings the opening bell at four pitches.
  async ring(lane) {
    await this.wake();
    const rate = MENU_PITCHES[lane];
    this.engine.effect('choose', { level: 0.6, rate });
    const p = this.stage.keys[lane];
    const color = this.stage.lanes[lane];
    this.stage.effects.ripple(p.x.value, p.y.value - 6, { from: 40, to: 150, life: 1.2, alpha: 0.4, color });
    this.stage.effects.burst(p.x.value, p.y.value - this.stage.board.height * 0.5, 8, color, { speed: 70, up: 70, life: 1.4 });
  }

  judged(event) {
    this.stage.judged(event);
    if (event.type === 'hit') this.hud.say(event.note.lane, event.grade, event.delta);
    else if (event.type === 'miss') this.hud.say(event.note.lane, 'miss');
  }

  pause() {
    if (this.screen !== 'play' || !this.session || this.paused.open) return;
    if (this.session.phase === 'playing') this.session.pause();
    else if (this.session.phase !== 'waiting') return;
    this.input.enabled = false;
    this.input.releaseAll();
    this.stage.hush.to(1);
    this.engine.effect('pedal', { level: 0.35 });
    this.paused.showModal();
  }

  async resume() {
    await this.wake();
    if (!this.engine.ready) return;
    this.paused.close();
    this.stage.hush.to(0);
    this.input.enabled = true;
    if (this.session.phase === 'paused') this.session.resume();
    else if (!this.waiting) this.beginSoon();
  }

  restart() {
    this.paused.close();
    this.session.stop();
    this.stage.endSong();
    this.open();
  }

  leave() {
    this.paused.close();
    this.toLibrary();
  }

  finish(summary) {
    const { info, level, data, clips } = this.current;
    const had = Boolean(this.store.bestFor(info.id, level));
    const best = params.has('auto') ? false : this.store.record(info.id, level, summary);
    this.current.summary = summary;
    const close = this.engine.ctx.currentTime;
    for (const [delay, midi, sample, gain] of data.ending) {
      this.engine.playTone(clips.piano, { midi, sample, gain }, { at: close + delay, until: close + delay + 4, level: 0.75 });
    }
    this.engine.stopBacking(1.6);
    this.stage.endSong();
    this.session = null;
    this.results.show(info, level, summary, best, had);
    this.go('results');
    this.results.place(this.stage);
    this.results.again.focus({ focusVisible: false });
    this.say(`Finished. Score ${summary.score}, accuracy ${Math.round(summary.accuracy * 100)} percent, rank ${summary.rank}.`);
  }

  // Shift judging by how early or late the last performance ran.
  correct(ms) {
    this.store.correct(ms);
    this.store.save();
    this.engine.effect('tick', { level: 0.5 });
    this.say('Timing corrected');
  }

  dropSession() {
    clearTimeout(this.startTimer);
    this.token += 1;
    this.session?.stop();
    this.session = null;
    this.waiting = false;
    this.hud.hideIntro();
    this.stage.endSong();
  }

  toLibrary() {
    this.dropSession();
    this.engine.effect('back', { level: 0.4 });
    this.go('library');
    this.library.setLoading(null);
    this.library.show();
  }

  toMenu() {
    this.dropSession();
    this.engine.effect('back', { level: 0.4 });
    this.go('menu');
  }

  // Puts up the environment this piece should be seen in.
  dress(song = this.song, instant = false) {
    const { look } = this.store;
    this.song = song;
    clearTimeout(this.dressing);
    const change = () => this.stage.setEnvironment(look.adaptive ? pairedWith(song) : look.env, instant);
    // Moving quickly through the library should not build every environment on the way.
    if (instant || this.screen === 'play') change();
    else this.dressing = setTimeout(change, 420);
  }

  // Direct links such as ?song=moonlight&level=easy open on that piece.
  jump() {
    const i = this.songs.findIndex((s) => s.id === params.get('song'));
    if (i < 0) return;
    this.library.index = i;
    if (['easy', 'normal', 'hard'].includes(params.get('level'))) this.library.level = params.get('level');
    this.library.refresh();
    this.dress(this.songs[i], true);
    this.stage.setPalette(this.songs[i].palette);
    this.stage.portrait.setContour(this.songs[i].contour, true);
  }

  frame(now) {
    requestAnimationFrame((t) => this.frame(t));
    const gap = now - this.last;
    this.last = now;
    if (gap <= 0) return;
    this.stage.quality.frame(gap);
    this.interval += (Math.min(gap, 34) - this.interval) * 0.05;
    if (this.engine.ctx && this.engine.ready) this.engine.clock.sample();
    let time = 0;
    if (this.session) {
      time = this.session.phase === 'waiting' ? -3.5 : this.session.update(now, Math.min(this.interval * 1.5, 30) / 1000);
      if (this.session) this.hud.update(this.session.score, time / this.session.song.duration);
    }
    // After a pause the music steps back a moment; ease the picture there instead of jumping.
    if (this.session) {
      const leap = time - (this.shown ?? time);
      if (Math.abs(leap) > 0.12 && this.session.phase === 'playing' && this.easing !== false && this.shownFor === this.session) {
        this.shown += leap * (1 - Math.exp((-gap / 1000) * 9)) + gap / 1000;
        if (Math.abs(time - this.shown) < 0.012) this.shown = time;
      } else this.shown = time;
      this.shownFor = this.session;
    }
    this.stage.frame(Math.min(gap / 1000, 0.05), this.session ? this.shown : 0);
  }
}
