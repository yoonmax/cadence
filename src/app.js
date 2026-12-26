import { AudioEngine } from './audio/engine.js';
import { Conductor, Metronome, bellRate } from './conductor.js';
import { trackFor } from './audio/listener.js';
import { loadJson } from './audio/loader.js';
import { ACHIEVEMENTS, isUnlocked, settle } from './data/progress.js';
import { Vault } from './data/vault.js';
import { ReplayError, fromLink, scoreKey, simulate, toLink } from './game/replay.js';
import { modeFor } from './game/modes.js';
import { unpackSong } from './game/song.js';
import { recordRun } from './game/runs.js';
import { Session } from './game/session.js';
import { Input } from './input/input.js';
import { Stage } from './render/stage.js';
import { COSMETICS, ENVIRONMENTS, pairedWith } from './look/registry.js';
import { Store } from './store.js';
import { Calibrate } from './ui/calibrate.js';
import { creditsDialog } from './ui/credits.js';
import { duelDialog } from './ui/duel.js';
import { Editor } from './ui/editor.js';
import { ImportView } from './ui/import.js';
import { Journey } from './ui/journey.js';
import { h, keyName, percent } from './ui/dom.js';
import { Hud } from './ui/hud.js';
import { Library } from './ui/library.js';
import { Results } from './ui/results.js';
import { Notices } from './ui/notice.js';
import { Pause } from './ui/pause.js';
import { Practice } from './ui/practice.js';
import { Settings } from './ui/settings.js';
import { Studio } from './ui/studio.js';
import { Teach } from './ui/teach.js';
import { Film, bestMoment, canRecord } from './clip.js';
import { giveTouch } from './ui/touch.js';
import { download, share } from './share.js';

const BASE = import.meta.env.BASE_URL;
const params = new URLSearchParams(location.search);
// Do, re, mi, sol: the menu's keys already make music.
const MENU_PITCHES = [1, 9 / 8, 5 / 4, 3 / 2];
const HOLD_RESTART = 400;    // milliseconds R is held before the piece starts over
const BETWEEN = 2600;        // the breath between two pieces of a run

// A challenge is taken up under the rules it was made with.
const duelMode = ({ mode }) => (modeFor(mode).category === 'standard' ? 'standard' : modeFor(mode).id);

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
    this.vault = new Vault();
    this.engine.local = (id) => (id.startsWith('my-') ? this.ownSong(id) : null);
    this.conductor = new Conductor({ store: this.store, engine: this.engine, vault: this.vault, songs });
    this.metronome = new Metronome(this.engine);
    settle(this.store, { songs });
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
    giveTouch(root, this.engine);
    this.gatherOwn();
    window.addEventListener('hashchange', () => this.readLink());
    this.readLink();
  }

  // What every screen may ask of the rest of the game.
  makeShell() {
    const { store, engine, stage } = this;
    this.notices = new Notices({ sound: (name) => engine.effect(name, { level: 0.5 }), say: (text) => this.say(text) });
    return {
      store, engine, stage, vault: this.vault, download, share,
      songs: this.songs,
      entry: (id) => this.songs.find((s) => s.id === id) ?? null,
      open: (name, given) => this.show(name, given),
      back: () => this.stepBack(),
      play: (entry, level, how) => this.play(entry, level, how),
      watch: (replay) => this.watch(replay),
      challenge: (replay) => this.challenge(replay),
      clip: canRecord() ? (outcome) => this.film(outcome) : null,
      gatherOwn: () => this.gatherOwn(),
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
    if (this.screen === 'menu') this.opener = document.activeElement;
    this.dressNow();
    if (this.view && this.view !== next) this.view.hide?.();
    if (this.screen !== name) this.trail.push(this.screen);
    this.view = next;
    this.go(name);
    this.enter(given);
  }

  // A screen with no first thing to press still takes the keyboard from the one before.
  enter(given) {
    const { view } = this;
    view.show(given);
    view.place?.(this.stage);
    if (this.view === view && !view.node.contains(document.activeElement)) view.node.focus({ preventScroll: true });
  }

  stepBack() {
    const to = this.trail.pop() ?? 'menu';
    this.engine.effect('back', { level: 0.4 });
    this.view?.hide?.();
    this.view = null;
    if (this.views[to]) {
      this.view = this.views[to];
      this.go(to);
      this.enter({});
    } else if (to === 'library') this.toLibrary();
    else {
      this.go('menu');
      (this.menu.contains(this.opener) ? this.opener : this.beginButton).focus({ focusVisible: false });
    }
  }

  buildScreens(root) {
    this.trail = [];
    this.views = {};
    this.view = null;
    this.shell = this.makeShell();
    this.settings = new Settings({
      store: this.store, engine: this.engine, onChange: () => this.settingsChanged(),
      onCalibrate: () => {
        this.settings.node.close();
        this.calibrate.open();
      },
      onLesson: () => {
        this.engine.stopPreview();
        this.show('teach');
      },
      onStudio: () => this.show('studio'),
    });
    this.calibrate = new Calibrate({ engine: this.engine, store: this.store, onSaved: (ms) => this.say(`Timing set to ${ms} milliseconds`) });
    this.credits = creditsDialog(this.songs);
    this.library = new Library(this.shell, {
      onSelect: (song, how) => this.selected(song, how), onPlay: (song, level, how) => this.start(song, level, how), onBack: () => this.back(),
    });
    this.hud = new Hud({ onPause: () => (this.betweenRun() ? this.endRun() : this.pause()) });
    this.results = new Results(this.shell, {
      onAgain: () => this.again(),
      onLibrary: () => this.toLibrary(),
      onMenu: () => this.toMenu(),
      onCorrect: (ms) => this.correct(ms),
    });
    this.beginButton = h('button.pill.primary.begin', { type: 'button', onclick: () => this.begin() }, h('span.pill-label', 'begin'));
    this.menu = h('section.screen.menu', { 'aria-label': 'cadence' },
      h('div.title', h('h1', { 'aria-label': 'cadence.' }, [...'cadence.'].map((c, i) => h('span', { 'aria-hidden': 'true', style: `--i:${i}` }, c))),
        h('p.tagline', 'every note, in motion.'), this.beginButton),
      h('footer.corner', h('button.quiet', { type: 'button', onclick: () => this.show('studio') }, 'appearance'), h('button.quiet', { type: 'button', onclick: () => this.settings.open() }, 'settings'),
        h('button.quiet', { type: 'button', onclick: () => this.credits.showModal() }, 'credits')));
    this.practice = new Practice(this.shell, { onStart: (practice, { entry, level }) => this.rehearse(entry, level, practice) });
    this.paused = new Pause(this.shell, {
      onResume: () => this.resume(), onRestart: () => this.restart(), onLeave: () => this.leave(), onHud: () => this.hud.refresh(), practice: this.practice,
    });
    this.library.node.append(h('footer.corner', h('button.quiet', { type: 'button', onclick: () => this.show('studio') }, 'appearance'), h('button.quiet', { type: 'button', onclick: () => this.settings.open() }, 'settings')));
    this.screens = { menu: this.menu, library: this.library.node, play: this.hud.node, results: this.results.node };
    this.views = {
      import: new ImportView(this.shell), editor: new Editor(this.shell), journey: new Journey(this.shell),
      studio: new Studio(this.shell, { onSettings: () => this.settings.open() }), teach: new Teach(this.shell),
    };
    for (const [name, view] of Object.entries(this.views)) {
      this.screens[name] = view.node;
      view.node.tabIndex = -1;
    }
    root.append(...Object.values(this.screens), this.settings.node, this.calibrate.node, this.credits, this.paused.node, this.practice.node, this.notices.node);
  }

  bind() {
    const { input, stage } = this;
    input.laneAt = (x, y) => stage.laneAt(x, y);
    input.covered = () => Boolean(document.querySelector('dialog[open]'));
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
    window.addEventListener('keyup', (e) => e.code === 'KeyR' && clearTimeout(this.holding));
    window.addEventListener('keydown', (e) => {
      if (document.querySelector('dialog[open]')) return;
      if (e.code === 'KeyR' && !e.repeat && this.screen === 'play' && this.session && !this.store.settings.keys.includes('KeyR')) {
        this.holding = setTimeout(() => this.screen === 'play' && this.session && this.restart(), HOLD_RESTART);
      }
      if (this.view?.keyDown?.(e)) return;
      if (e.code !== 'Escape') return;
      // Otherwise the same key press goes on to dismiss the sheet it just opened.
      e.preventDefault();
      if (this.betweenRun()) this.endRun();
      else if (this.screen === 'play') this.pause();
      else if (this.view) this.stepBack();
      else if (this.screen === 'library') this.back();
      else if (this.screen === 'results') this.toLibrary();
    });
  }

  // The breath between two pieces of a marathon or endless run, or the next one loading.
  betweenRun() {
    return this.screen === 'play' && !this.session && Boolean(this.current?.how.run);
  }

  resized() {
    this.stage.resize();
    this.hud.place(this.stage);
    this.results.place(this.stage);
    this.view?.place?.(this.stage);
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
    this.forgetLoad();
    if (this.view && !this.views[name]) {
      this.view.hide?.();
      this.view = null;
    }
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
    if (name !== 'play') this.offer();
  }

  // Going anywhere else while a piece is loading means it is no longer wanted.
  forgetLoad() {
    if (!this.loading) return;
    this.loading = false;
    this.token += 1;
    this.library.setLoading(null);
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
    // Someone new meets the keys before the pieces.
    if (!this.store.introduced && !this.store.taught.includes('lesson')) this.show('teach');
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
    this.previewTimer = setTimeout(() => this.screen === 'library' && this.engine.startPreview(song.id, song.shelf === 'yours'), 260);
  }

  // From the library. Practice asks which part first.
  start(info, level, how = {}) {
    if (how.mode === 'practice' && !how.practice) this.practice.open({ entry: info, level });
    else this.play(info, level, how);
  }

  // A stretch chosen in the practice sheet, which opens over the library or a paused piece.
  rehearse(info, level, practice) {
    this.paused.close();
    const how = { mode: 'practice', practice };
    // From a paused piece, the same notes again: a playtest's are not saved anywhere yet.
    if (this.session) {
      Object.assign(how, { from: this.current.how.from, clips: this.current.clips });
      this.dropSession();
    }
    this.play(info, level, how);
  }

  // how: { mode, practice, replay, duel, set, run, order, from, clips }. See Conductor.
  async play(info, level, how = {}) {
    const token = ++this.token;
    this.loading = true;
    how = { mode: 'standard', ...how };
    clearTimeout(this.previewTimer);
    clearTimeout(this.prefetchTimer);
    await this.wake();
    if (!how.run) this.engine.effect('choose', { level: 0.5 });
    if (modeFor(how.mode).run && !how.run) info = this.conductor.startRun(info, level, how);
    this.library.setLoading(0);
    try {
      const [clips] = await Promise.all([
        how.clips ?? this.engine.loadSong(info.id, (p) => token === this.token && this.library.setLoading(p)),
        this.engine.shared,
      ]);
      const ready = await this.conductor.prepare(info, level, clips, how);
      if (token !== this.token) return;
      // Settings or another sheet opened meanwhile: the piece must not start beneath it.
      if (document.querySelector('dialog[open]')) {
        this.forgetLoad();
        if (this.screen === 'play') this.toLibrary();
        return;
      }
      this.loading = false;
      this.library.setLoading(null);
      this.engine.stopPreview(0.6);
      this.current = { info, level, data: clips.data, clips, how, ready };
      this.open();
    } catch (error) {
      if (token !== this.token) return;
      this.loading = false;
      this.library.setLoading(null);
      if (error instanceof ReplayError) this.notices.add({ title: 'this cannot be played back', line: error.message });
      else {
        console.error(error);
        this.notices.add({ title: 'could not load this piece', line: 'check your connection and try again' });
      }
      if (how.run?.pieces.length) this.endRun();
      else if (this.screen === 'play') this.toLibrary();
    }
  }

  open() {
    const { data, clips, level, info, ready, how } = this.current;
    const auto = params.has('auto');
    const session = new Session({
      engine: this.engine, song: data, level, clips, settings: this.store.settings, auto, mode: ready.mode, replay: ready.replay, practice: ready.practice,
    });
    session.ghost = ready.ghost;
    this.session = session;
    this.bell = bellRate(data);
    this.metronome.rewind(session);
    session
      .on('judged', (event) => this.judged(event))
      .on('count', (left) => {
        this.hud.beat(left);
        this.stage.countPulse(left);
      })
      .on('milestone', (count) => this.milestone(count))
      .on('broken', () => {
        this.stage.broken?.();
        this.engine.effect('lost', { level: 0.22 });
      })
      .on('health', (value) => {
        this.stage.setHealth?.(value);
        this.hud.setHealth?.(value);
      })
      .on('fell', (summary) => this.fell(summary))
      .on('loop', (pass) => this.looped(pass))
      .on('finished', (summary) => this.finish(summary));
    session.performed = { press: (lane) => this.stage.pressKey(lane), release: (lane) => this.stage.releaseKey(lane) };
    this.engine.effect('swell', { level: 0.2 });
    this.stage.setPalette(info.palette);
    this.stage.feel.setTrack(null);
    trackFor(info.id, clips).then((track) => {
      if (track && this.current?.clips === clips) this.stage.feel.setTrack(track, data.duration);
    });
    this.stage.beginSong(session);
    this.stage.setHealth?.(1);
    this.stage.setGhost?.(ready.ghost);
    this.hud.open(data, { session, ready, how, best: this.store.bestFor(scoreKey(info, level), level) });
    this.go('play');
    this.dress(info);
    this.hud.place(this.stage);
    this.say(`${data.title}, ${level}. ${session.notes.length} notes.`);
    if (ready.alone) this.notices.add({ title: 'no ghost yet', line: 'play this once and your best will come back to race you' }, true);
    document.activeElement?.blur();
    this.waiting = !this.store.introduced && !session.auto && !ready.replay;
    if (this.waiting) {
      this.hud.showIntro(this.store.settings.keys.map(keyName), matchMedia('(pointer: coarse)').matches);
    } else this.beginSoon();
  }

  // Plays a recording back through the same judge, with whatever look is chosen now.
  watch(replay) {
    const info = this.songs.find((s) => s.id === replay.song);
    if (!info) return;
    this.play(info, replay.level, { replay });
  }

  // Films the best moment of a performance. NCS recordings and the player's own music stay
  // out of the clip: only the piano pieces are ours to pass on with their sound.
  film(outcome) {
    const { info, level, replay, events, song } = outcome;
    this.outcome = outcome;
    this.play(info, level, { replay, clip: bestMoment(events, song.duration) });
  }

  roll() {
    const { info, how: { clip } } = this.current;
    const heard = !info.recording && info.shelf !== 'yours';
    this.reel = new Film(this.stage.renderer.canvas, this.engine.ctx, heard ? this.engine.limiter : null);
    this.reel.heard = heard;
    this.session.join(clip.from);
    this.reel.start();
  }

  async cut() {
    const { info, how: { clip } } = this.current;
    const { reel } = this;
    const whole = this.session && this.session.transport.songTimeAt(this.engine.ctx.currentTime) >= clip.from + clip.seconds - 0.5;
    this.reel = null;
    const film = reel.stop();
    if (!whole) return;
    this.dropSession();
    this.showResults(this.outcome, true);
    try {
      const file = new File([await film], `cadence-${info.id}.${reel.suffix}`, { type: reel.type.split(';')[0] });
      const what = await share({ files: [file], title: 'cadence.', text: info.title });
      if (what === 'saved') this.notices.add({ title: 'clip saved', line: reel.heard ? 'fifteen seconds of your best moment' : 'without sound, because this recording is not ours to share' });
    } catch (error) {
      console.error(error);
      this.notices.add({ title: 'the clip could not be made', line: 'your performance is untouched' });
    }
  }

  async challenge(replay) {
    try {
      const url = toLink(replay);
      const info = this.songs.find((s) => s.id === replay.song);
      const how = await share({ title: 'cadence.', text: `can you beat this? ${info.title}, ${replay.level}`, url });
      if (how === 'copied') this.notices.add({ title: 'challenge link copied', line: 'whoever opens it plays beside your performance' });
      if (how === 'failed') this.notices.add({ title: 'the link could not be copied' });
    } catch (error) {
      this.notices.add({ title: 'this cannot be shared', line: error.message });
    }
  }

  // An address ending in #duel= carries someone's performance. Nothing in it is trusted.
  async readLink() {
    if (!location.hash.startsWith('#duel=')) return;
    const { hash } = location;
    window.history.replaceState(null, '', location.pathname + location.search);
    try {
      const replay = fromLink(hash, { songs: this.songs });
      const entry = this.songs.find((s) => s.id === replay.song);
      const song = unpackSong(await loadJson(this.engine.url(`${entry.id}/song.json`)));
      const { summary } = simulate(replay, song.charts[replay.level].notes);
      const node = duelDialog({ entry, replay: { ...replay, summary }, onAccept: () => this.play(entry, replay.level, { mode: duelMode(replay), duel: replay }) });
      this.offered = node;
      if (this.screen !== 'play') this.offer();
      else this.notices.add({ title: 'someone left you a challenge', line: 'it will open when you finish here' }, true);
    } catch (error) {
      if (!(error instanceof ReplayError)) console.error(error);
      this.notices.add({ title: 'this challenge could not be opened', line: error instanceof ReplayError ? error.message : 'check your connection and try the link again' });
    }
  }

  // Opens a challenge that arrived by link, which waits while something is being played.
  offer() {
    const node = this.offered;
    if (!node) return;
    this.offered = null;
    this.forgetLoad();
    document.getElementById('ui').append(node);
    node.showModal();
  }

  async ownSong(id) {
    const kept = await this.vault.getSong(id);
    if (!kept) throw new Error('This piece is no longer on this device');
    return { chart: kept.chart, audio: await kept.audio.arrayBuffer() };
  }

  // Pieces the player brought themselves join the library once the vault has opened.
  async gatherOwn() {
    try {
      const own = (await this.vault.listSongs()).map((kept) => kept.entry);
      const shipped = this.songs.filter((s) => s.shelf !== 'yours');
      if (!own.length && shipped.length === this.songs.length) return;
      this.songs.splice(0, this.songs.length, ...shipped, ...own);
      this.library.setSongs?.(this.songs);
    } catch (error) {
      console.error(error);
    }
  }

  beginSoon() {
    clearTimeout(this.startTimer);
    const { session } = this;
    this.startTimer = setTimeout(() => {
      if (this.session !== session || session.phase !== 'waiting' || this.paused.isOpen) return;
      if (document.hidden || !this.engine.ready) this.pause();
      else if (this.current.how.clip) this.roll();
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
    if (this.session.playback) {
      this.stage.releaseKey(lane);
      return;
    }
    if (this.waiting) {
      this.waiting = false;
      this.store.introduced = true;
      this.store.save();
      this.hud.hideIntro();
      this.session.begin();
      return;
    }
    if (how === 'touch' && this.store.settings.haptics && navigator.vibrate && this.session.phase === 'playing') navigator.vibrate(6);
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
    if (event.type === 'hit' && event.grade === 'perfect') this.sparkle();
    if (this.session?.mode.calm) return;
    if (event.type === 'hit') this.hud.say(event.note.lane, event.grade, event.delta);
    else if (event.type === 'miss') this.hud.say(event.note.lane, 'miss');
  }

  // Barely there, and never a rattle: quick notes share one.
  sparkle() {
    const now = performance.now();
    if (now - (this.sparkled ?? 0) < 90) return;
    this.sparkled = now;
    this.turn = !this.turn;
    this.engine.effect(this.turn ? 'spark' : 'spark2', { level: 0.13, rate: 0.96 + Math.random() * 0.08 });
  }

  milestone(count) {
    this.stage.milestone?.(count);
    if (this.session?.mode.calm) return;
    this.hud.milestone?.(count);
    this.engine.effect('lift', { level: count >= 100 ? 0.34 : 0.22 });
    this.engine.effect('bell', { level: count >= 100 ? 0.3 : 0.2, rate: this.bell });
  }

  looped(pass) {
    const { how, info, level } = this.current;
    this.stage.rewind?.(this.session);
    this.shownFor = null;
    this.metronome.rewind(this.session);
    const { climb, rate = 1, loops, passed = 0 } = how.practice;
    how.practice.passed = passed + 1;
    const enough = loops && passed + 1 >= loops;
    // Going on after as many passes as were asked for goes on for as long as wanted.
    if (enough) Object.assign(how.practice, { loops: 0, asked: loops });
    this.hud.looped(pass);
    if (enough) {
      this.notices.add({ title: `${loops} passes done`, line: `the last at ${percent(pass.summary.accuracy)}` }, true);
      this.pause();
      return;
    }
    if (!climb || rate >= 1 || pass.summary.accuracy < 0.95) return;
    this.dropSession();
    this.play(info, level, { ...how, clips: this.current.clips, practice: { ...how.practice, rate: Math.min(1, Math.round((rate + 0.05) * 100) / 100) } });
  }

  // The light has gone out. A moment to feel it before the results.
  fell(summary) {
    this.engine.effect('fall', { level: 0.6 });
    const { session } = this;
    setTimeout(() => this.session === session && this.finish(summary), 1500);
  }

  pause() {
    if (this.screen !== 'play' || !this.session || this.paused.isOpen) return;
    if (this.reel) {
      this.dropSession();
      this.showResults(this.outcome, true);
      return;
    }
    if (this.session.phase === 'playing') this.session.pause();
    else if (this.session.phase !== 'waiting') return;
    this.input.enabled = false;
    this.input.releaseAll();
    this.stage.hush.to(1);
    this.engine.effect('pedal', { level: 0.35 });
    this.paused.open({ current: this.current, session: this.session });
  }

  async resume() {
    await this.wake();
    if (!this.engine.ready || !this.session) return;
    this.metronome.rewind(this.session);
    this.paused.close();
    this.stage.hush.to(0);
    this.input.enabled = true;
    if (this.session.phase === 'paused') this.session.resume();
    else if (!this.waiting) this.beginSoon();
  }

  restart() {
    if (this.reel) return;
    const { practice } = this.current.how;
    if (practice) Object.assign(practice, { passed: 0, loops: practice.asked ?? practice.loops });
    this.paused.close();
    this.session.stop();
    this.stage.endSong();
    this.open();
  }

  leave() {
    this.paused.close();
    const { how } = this.current;
    if (how.from) this.backTo(how.from);
    else if (how.run?.pieces.length) this.endRun();
    else if (how.replay && this.outcome) {
      this.dropSession();
      this.showResults(this.outcome, true);
    } else this.toLibrary();
  }

  // A playtest goes back to the screen it was started from, as it was left.
  backTo(name) {
    this.dropSession();
    this.screen = name;
    this.show(name);
  }

  finish(summary) {
    const { info, level, data, clips, how } = this.current;
    const { session } = this;
    if (how.from) {
      this.backTo(how.from);
      return;
    }
    if (!summary.fell) {
      const close = this.engine.ctx.currentTime;
      for (const [delay, midi, sample, gain] of data.ending) {
        this.engine.playTone(clips.piano, { midi, sample, gain }, { at: close + delay, until: close + delay + 4, level: 0.75 });
      }
      this.engine.stopBacking(1.6);
    }
    const auto = params.has('auto');
    const outcome = this.conductor.conclude({ session, info, level, how, summary, auto });
    this.current.summary = summary;
    this.stage.endSong();
    this.session = null;
    if (how.replay && this.outcome) {
      this.showResults(this.outcome, true);
      return;
    }
    if (how.run) {
      how.run.add(info, summary, data.duration);
      this.finishedPiece = { info, level, how, summary, song: data };
      const next = this.conductor.nextPiece(how);
      if (next) {
        this.betweenPieces(next, level, how, summary);
        return;
      }
      outcome.runBest = recordRun(this.store, how.run);
    }
    this.showResults(outcome);
  }

  betweenPieces(next, level, how, summary) {
    this.notices.add({ title: `${summary.score.toLocaleString('en-US')} points`, line: `next, ${next.title}` }, true);
    this.engine.prefetch(next.id);
    const token = ++this.token;
    this.startTimer = setTimeout(() => token === this.token && this.play(next, level, how), BETWEEN);
  }

  // Leaving a run early still shows what it came to.
  endRun() {
    const last = this.finishedPiece;
    this.dropSession();
    this.showResults({ ...this.conductor.empty(last), runBest: recordRun(this.store, last.how.run) });
  }

  showResults(outcome, again = false) {
    const { summary, info, level, gains } = outcome;
    this.outcome = outcome;
    this.results.show(outcome, again);
    this.go('results');
    this.results.place(this.stage);
    this.results.again.focus({ focusVisible: false });
    this.say(`Finished. Score ${summary.score}, accuracy ${Math.round(summary.accuracy * 100)} percent, rank ${summary.rank}.`);
    if (again) return;
    if (summary.fullCombo) {
      if (summary.counts.perfect === summary.total) this.stage.flawless?.();
      else this.stage.fullCombo?.();
      this.engine.effect('finale', { level: 0.5 });
    } else this.engine.effect('reveal', { level: outcome.best ? 0.42 : 0.3 });
    this.announce(gains);
    if (!this.store.kept) this.notices.add({ title: 'this score was not saved', line: 'this browser has no room, or does not let cadence keep anything' });
    outcome.kept?.then((id) => {
      if (!id) this.notices.add({ title: 'the replay was not kept', line: 'this device has no room for it, but your score is safe' });
    });
    this.library.refresh();
    document.body.dataset.level = level;
    document.body.dataset.song = info.id;
  }

  // What this performance earned, one quiet line at a time.
  announce(gains) {
    if (!gains) return;
    for (const { goal, kind } of gains.challenges) this.notices.add({ title: kind === 'daily' ? "today's challenge, done" : "this week's challenge, done", line: goal.text ?? '', sound: 'unlock' });
    for (const id of gains.achievements) {
      const item = ACHIEVEMENTS.find((a) => a.id === id);
      if (item) this.notices.add({ title: item.name, line: item.line, sound: 'unlock' });
    }
    for (const { kind, id } of gains.unlocked) {
      const item = COSMETICS[kind].find((x) => x.id === id);
      if (item) this.notices.add({ title: `${item.name} is yours`, line: 'find it in appearance' });
    }
  }

  again() {
    const { info, level, mode, duel, run } = this.outcome;
    if (run?.kind === 'marathon') this.play(info, level, { mode: 'marathon', set: run.id });
    else this.play(info, level, { mode: mode.id, duel });
  }

  // Shift judging by how early or late the last performance ran.
  correct(ms) {
    this.store.correct(ms);
    this.store.save();
    this.engine.effect('tick', { level: 0.5 });
    this.say('Timing corrected');
  }

  dropSession() {
    if (this.reel) this.cut();
    if (this.session?.practice && this.session.passes) this.conductor.practised({ session: this.session, info: this.current.info, level: this.current.level });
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
    this.dressing = setTimeout(() => this.dressNow(), 420);
    this.change = () => this.stage.setEnvironment(look.shuffle ? this.surprise(song) : look.adaptive ? pairedWith(song) : look.env, instant);
    // Moving quickly through the library should not build every environment on the way.
    if (instant || this.screen === 'play') this.dressNow();
  }

  dressNow() {
    clearTimeout(this.dressing);
    this.change?.();
    this.change = null;
  }

  // A different place for every piece, but the same one for as long as that piece is open.
  surprise(song) {
    if (this.surprised?.song !== song) {
      const open = ENVIRONMENTS.filter((e) => e.id !== this.surprised?.env && isUnlocked(this.store, 'env', e.id));
      this.surprised = { song, env: open[Math.floor(Math.random() * open.length)].id };
    }
    return this.surprised.env;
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
      if (this.session) {
        this.hud.update(this.session.score, time / this.session.song.duration);
        this.hud.follow?.(this.session, time);
        if (this.session.practice && this.store.settings.metronome && this.session.phase === 'playing') this.metronome.update(this.session);
      }
    }
    if (this.reel && this.session && time >= this.current.how.clip.from + this.current.how.clip.seconds) this.cut();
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
