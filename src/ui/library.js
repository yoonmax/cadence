import { clockTime, grouped, h, percent } from './dom.js';
import { scoreKey } from '../game/replay.js';
import { MODES, modeFor } from '../game/modes.js';
import { MARATHONS, bestRun, marathonFor } from '../game/runs.js';
import { LEVELS } from '../game/song.js';
import '../styles/library.css';

export const SHELVES = { ncs: 'ncs releases', popular: 'popular songs', classics: 'piano classics', yours: 'your own music' };

export const FILTERS = [
  ['all', 'all pieces'], ['ncs', SHELVES.ncs], ['popular', SHELVES.popular], ['classics', SHELVES.classics], ['yours', SHELVES.yours],
  ['favourites', 'favourites'], ['recent', 'recently played'], ['unfinished', 'not yet finished'],
];

export const SORTS = [
  ['shelf', 'shelf', 'the order they are kept in'],
  ['title', 'title', 'from a to z'],
  ['difficulty', 'difficulty', 'gentlest first, on the level you have chosen'],
  ['length', 'length', 'shortest first'],
  ['best', 'your best', 'your highest scores first'],
];

const list = (id, name, line, songs) => ({ id, name, line, songs: songs.split(' ') });

export const CURATED = [
  list('gentle', 'a gentle start', 'kind charts to learn the keys on', 'gymnopedie prelude-in-c ode-to-joy canon-in-d greensleeves auld-lang-syne amazing-grace daisy-bell stardust swan-lake'),
  list('evening', 'a quiet evening', 'slow pieces for the small hours', 'clair-de-lune nocturne moonlight raindrop-prelude nocturne-c-sharp-minor arabesque-no-1 liebestraum gymnopedie'),
  list('known', 'tunes you already know', 'melodies that need no introduction', 'ode-to-joy fur-elise danny-boy amazing-grace greensleeves korobeiniki carol-of-the-bells bella-ciao swan-lake can-can'),
  list('dancing', 'dancing', 'waltzes, rags, tangos and drops', 'blue-danube waltz-c-sharp-minor la-cumparsita maple-leaf-rag entertainer i-got-rhythm aint-she-sweet can-can on-and-on stronger'),
  list('fireworks', 'fireworks', 'the fastest hands in the library', 'flight-of-the-bumblebee la-campanella william-tell revolutionary-etude summer-storm moonlight-third hungarian-rhapsody black-keys-etude fantaisie-impromptu'),
];

const RANK_ORDER = 'SABC';
const RANK_FLOORS = [['B', 0.75], ['A', 0.88], ['S', 0.95]];
const BUFFER_TIME = 700;

// Lower case, without accents or punctuation, so that what is typed finds what is written.
export const fold = (text) => String(text ?? '')
  .normalize('NFD').replace(/\p{M}/gu, '')
  .toLowerCase()
  .replace(/♯|#/g, ' sharp ').replace(/♭/g, ' flat ')
  .replace(/&/g, ' and ')
  .replace(/[’'`]/g, '')
  .replace(/ø/g, 'o').replace(/ß/g, 'ss').replace(/æ/g, 'ae').replace(/œ/g, 'oe').replace(/ł/g, 'l')
  .replace(/[^\p{L}\p{N}]+/gu, ' ')
  .trim();

export function matchesQuery(song, query) {
  const words = fold(query).split(' ').filter(Boolean);
  if (!words.length) return true;
  const text = fold([song.title, song.composer, song.short, song.work, SHELVES[song.shelf]].join(' '));
  // Without spaces too, so that "onandon" and "furelise" are found.
  const packed = text.replace(/ /g, '');
  return words.every((word) => text.includes(word) || packed.includes(word)) || packed.includes(words.join(''));
}

// What the list shows, as groups of { heading, songs }. Nothing here touches the page.
export function listSongs(songs, {
  query = '', filter = 'all', sort = 'shelf', level = 'normal', favorites = [], recent = [], playlists = [], done = () => false, score = () => null,
} = {}) {
  const own = filter.startsWith('list:') ? [...CURATED, ...playlists].find((p) => `list:${p.id}` === filter) : null;
  const order = own ? own.songs : filter === 'recent' ? recent.map((r) => r.song) : null;
  const byId = new Map(songs.map((s) => [s.id, s]));
  let found;
  if (order) found = order.map((id) => byId.get(id)).filter(Boolean);
  else if (filter === 'favourites') found = songs.filter((s) => favorites.includes(s.id));
  else if (filter === 'unfinished') found = songs.filter((s) => !done(s, level));
  else if (filter in SHELVES) found = songs.filter((s) => s.shelf === filter);
  else found = [...songs];
  if (filter.startsWith('list:') && !own) found = [];
  found = found.filter((s) => matchesQuery(s, query));
  if (!found.length) return [];

  const stars = (song) => song.stars?.[level] ?? 0;
  const byTitle = (a, b) => a.title.localeCompare(b.title, 'en', { sensitivity: 'base' });
  if (sort === 'title') return [{ heading: 'by title', songs: found.sort(byTitle) }];
  if (sort === 'length') return [{ heading: 'shortest first', songs: found.sort((a, b) => a.duration - b.duration || byTitle(a, b)) }];
  if (sort === 'best') {
    const value = (song) => score(song) ?? -1;
    return [{ heading: 'your highest scores first', songs: found.sort((a, b) => value(b) - value(a)) }];
  }
  if (sort === 'difficulty') {
    const groups = [];
    for (const song of found.sort((a, b) => stars(a) - stars(b) || byTitle(a, b))) {
      const heading = `${level}, difficulty ${stars(song)}`;
      if (groups.at(-1)?.heading !== heading) groups.push({ heading, songs: [] });
      groups.at(-1).songs.push(song);
    }
    return groups;
  }
  if (order) return [{ heading: own?.name ?? 'recently played', songs: found }];
  return Object.entries(SHELVES)
    .map(([shelf, heading]) => ({ heading, songs: found.filter((s) => s.shelf === shelf) }))
    .filter((group) => group.songs.length);
}

// One piece to try next, with the reason in plain words. Worked out from this device's results.
export function nextFor(songs, { result = () => null, recent = [] } = {}) {
  const pool = songs.filter((s) => s.shelf !== 'yours');
  if (!pool.length) return null;
  const byId = new Map(pool.map((s) => [s.id, s]));
  const played = [];
  for (const song of pool) {
    for (const level of LEVELS) {
      const had = result(song, level);
      if (had) played.push({ song, level, had });
    }
  }
  if (!played.length) {
    const song = [...pool].sort((a, b) => a.stars.easy - b.stars.easy || a.stars.normal - b.stars.normal || (a.bpm ?? 0) - (b.bpm ?? 0))[0];
    return { song, level: 'easy', reason: 'a gentle place to begin' };
  }
  const lately = recent.map((r) => ({ song: byId.get(r.song), level: r.level })).filter((r) => r.song);
  for (const { song, level } of lately) {
    const had = result(song, level);
    if (!had) continue;
    const next = RANK_FLOORS.find(([, floor]) => had.accuracy < floor);
    if (!next) continue;
    const short = next[1] - had.accuracy;
    if (short <= 0.03) {
      const points = Math.max(0.1, Math.ceil(short * 1000 - 1e-6) / 10);
      return { song, level, reason: `${points.toFixed(1)} points of accuracy from rank ${next[0]}` };
    }
  }
  const order = [...lately, ...played];
  for (const { song, level } of order) {
    const had = result(song, level);
    const up = LEVELS[LEVELS.indexOf(level) + 1];
    if (up && had && RANK_ORDER.indexOf(had.rank) <= 1 && !result(song, up)) {
      return { song, level: up, reason: `you have rank ${had.rank} on ${level}, so ${up} is next` };
    }
  }
  const strong = played.filter((p) => RANK_ORDER.indexOf(p.had.rank) <= 1);
  const basis = strong.length ? strong : played;
  const tally = (level) => basis.filter((p) => p.level === level).length;
  const level = [...LEVELS].sort((a, b) => tally(b) - tally(a))[0];
  const stars = basis.filter((p) => p.level === level).map((p) => p.song.stars[level]).sort((a, b) => a - b);
  const comfort = (stars[Math.floor(stars.length / 2)] ?? 1) + (strong.length ? 1 : 0);
  const known = new Set(played.map((p) => p.song.id));
  const fresh = pool.filter((s) => !known.has(s.id))
    .sort((a, b) => Math.abs(a.stars[level] - comfort) - Math.abs(b.stars[level] - comfort) || a.stars[level] - b.stars[level])[0];
  if (!fresh) return null;
  return { song: fresh, level, reason: strong.length ? 'new to you, a little past what you play well' : 'new to you, and close to what you have played' };
}

const SVG = 'http://www.w3.org/2000/svg';
function heart() {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 16 14');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('heart');
  const path = document.createElementNS(SVG, 'path');
  path.setAttribute('d', 'M8 13 2.2 7.4C.3 5.5.6 2.4 2.9 1.4 4.6.7 6.7 1.2 8 3c1.3-1.8 3.4-2.3 5.1-1.6 2.3 1 2.6 4.1.7 6z');
  svg.append(path);
  return svg;
}

const STACKED = '(max-width: 759px) and (max-aspect-ratio: 6 / 5), (max-height: 520px) and (min-aspect-ratio: 6 / 5)';

// new Library(shell, { onSelect, onPlay, onBack })
export class Library {
  constructor(shell, { onSelect, onPlay, onBack }) {
    Object.assign(this, { shell, onSelect, onPlay, onBack });
    this.store = this.shell.store;
    this.songs = this.shell.songs;
    this.index = Math.max(0, this.songs.findIndex((s) => s.id === this.store.last.song));
    this.level = LEVELS.includes(this.store.last.level) ? this.store.last.level : 'normal';
    this.mode = 'standard';
    this.set = null;
    this.query = '';
    this.filter = 'all';
    this.sort = 'shelf';
    this.shown = [];
    this.typed = '';
    this.typedAt = 0;
    this.build();
    this.setSongs(this.songs);
  }

  build() {
    this.wordmark = h('button.wordmark', { type: 'button', onclick: () => this.onBack?.(), 'aria-label': 'Back to menu' }, 'cadence.');

    this.search = h('input.search-input', {
      type: 'search', placeholder: 'search', 'aria-label': 'Search by title, composer or artist', autocomplete: 'off', spellcheck: false, enterKeyHint: 'go',
      oninput: () => this.find(this.search.value),
    });
    this.filterButton = h('button.view-word', { type: 'button', 'aria-haspopup': 'true', onclick: () => this.openChooser('filter') });
    this.sortButton = h('button.view-word', { type: 'button', 'aria-haspopup': 'true', onclick: () => this.openChooser('sort') });
    this.next = h('button.next', { type: 'button', onclick: () => this.takeNext() });
    this.head = h('div.lib-head',
      h('label.search', this.search, h('kbd', { 'aria-hidden': 'true' }, '/')),
      h('p.view', h('span.view-lead', 'showing '), this.filterButton, h('span', ', by '), this.sortButton),
      this.next);

    this.list = h('nav.songs', { 'aria-label': 'Pieces' });
    this.empty = h('p.empty', { role: 'status' });

    this.work = h('p.work');
    this.extent = h('p.extent');
    this.facts = h('p.facts');
    this.best = h('p.best');
    this.levels = LEVELS.map((level) => h('button.level', {
      type: 'button', role: 'radio', 'aria-checked': 'false', onclick: () => this.setLevel(level),
    }, h('span', level), h('span.weight', { 'aria-hidden': 'true' })));
    this.play = h('button.pill.primary', { type: 'button', onclick: () => this.start() }, h('span.pill-label', 'play'));
    this.modeButton = h('button.tool.tool-mode', { type: 'button', 'aria-haspopup': 'true', onclick: () => this.openChooser('mode') });
    this.favourite = h('button.tool.tool-favourite', { type: 'button', 'aria-label': 'Favourite', 'aria-pressed': 'false', onclick: () => this.favor() },
      heart(), h('span.wide-word', 'favourite'));
    this.collect = h('button.tool.tool-collect', { type: 'button', 'aria-label': 'Add to a playlist', 'aria-haspopup': 'true', onclick: () => this.openChooser('collect') },
      h('span.wide-word', 'add to a playlist'), h('span.short-word', 'playlist'));
    this.panel = h('div.panel',
      h('div.panel-text', this.work, this.extent, this.facts),
      h('div.levels', { role: 'radiogroup', 'aria-label': 'Difficulty' }, this.levels),
      h('div.panel-tools', this.modeButton, this.favourite, this.collect),
      h('div.panel-go', this.play, this.best));

    this.ways = h('div.lib-ways',
      this.shell.open && h('button.quiet', { type: 'button', onclick: () => this.leaveFor('journey') }, 'journey'),
      this.shell.open && h('button.quiet', { type: 'button', onclick: () => this.leaveFor('import') }, h('span.wide-word', 'add your own music'), h('span.short-word', 'add music')));

    this.chooser = h('div.chooser', { role: 'group', hidden: true });

    this.node = h('section.screen.library', { 'aria-label': 'Choose a piece' },
      this.wordmark, this.head, this.list, this.panel, this.ways, this.chooser);
    this.node.addEventListener('keydown', (e) => {
      if (this.keyDown(e)) e.stopPropagation();
    });
    // With nothing focused the keys still belong to the list, so that '/' and type-ahead work.
    window.addEventListener('keydown', (e) => {
      if (e.target !== document.body || !this.node.classList.contains('on') || document.querySelector('dialog[open]')) return;
      if (this.keyDown(e)) e.stopImmediatePropagation();
    }, true);
    // The list on a phone ends where the panel begins, however tall the words make it.
    new ResizeObserver(([entry]) => {
      this.node.style.setProperty('--panel', `${Math.ceil(entry.borderBoxSize[0].blockSize)}px`);
    }).observe(this.panel);
    this.stacked = matchMedia(STACKED);
    this.stacked.addEventListener('change', () => this.placeNext());
  }

  get song() {
    return this.songs[this.index];
  }

  // Imported pieces join after the vault opens: the rows are made again around the same choice.
  setSongs(songs) {
    // Remembered by name, because the same array may already have been rearranged.
    const chosen = this.store.last.song;
    this.songs = songs;
    this.rows = songs.map((song, i) => this.row(song, i));
    const at = songs.findIndex((s) => s.id === chosen);
    this.index = at >= 0 ? at : Math.max(0, Math.min(this.index, songs.length - 1));
    this.rows.forEach((row, k) => row.setAttribute('aria-pressed', String(k === this.index)));
    this.rebuild();
    this.suggest();
    this.paint();
  }

  row(song, i) {
    const marks = LEVELS.map(() => h('i'));
    const row = h('button.song', { type: 'button', 'data-song': song.id, 'aria-pressed': 'false', onclick: () => this.choose(i, true) },
      h('span.song-title', song.title),
      h('span.song-by', heart(), song.year ? `${song.short}, ${song.year}` : song.short),
      h('span.song-end',
        h('span.song-top', h('span.song-marks', { 'aria-hidden': 'true' }, marks), h('span.song-rank')),
        h('span.song-time')),
      h('span.visually-hidden.song-said'));
    row.marks = marks;
    row.rank = row.querySelector('.song-rank');
    row.time = row.querySelector('.song-time');
    row.said = row.querySelector('.song-said');
    return row;
  }

  // Where a chart's results are, across every table that only holds finished runs.
  mark(song, level) {
    const { best, ranks, progress } = this.store;
    const key = scoreKey(song, level);
    let found = 'none';
    for (const table of [best, ranks.precision, ranks.pulse, progress.cleared]) {
      const had = table?.[key]?.[level];
      if (had?.fullCombo) return 'full';
      if (had) found = 'done';
    }
    return found;
  }

  bestScore(song) {
    return this.store.bestFor(scoreKey(song, this.level), this.level)?.score ?? null;
  }

  groups() {
    return listSongs(this.songs, {
      query: this.query, filter: this.filter, sort: this.sort, level: this.level,
      favorites: this.store.favorites, recent: this.store.recent, playlists: this.store.playlists,
      done: (song, level) => this.mark(song, level) !== 'none',
      score: (song) => this.bestScore(song),
    });
  }

  // Puts the rows in the order the filter, sort and search ask for.
  rebuild() {
    const groups = this.groups();
    const rowOf = new Map(this.songs.map((song, i) => [song, i]));
    this.shown = [];
    const nodes = [];
    for (const { heading, songs } of groups) {
      nodes.push(h('h2.shelf', heading));
      for (const song of songs) {
        this.shown.push(rowOf.get(song));
        nodes.push(this.rows[rowOf.get(song)]);
      }
    }
    if (!nodes.length) {
      this.empty.textContent = this.nothing();
      nodes.push(this.empty);
    }
    this.list.replaceChildren(...nodes);
    this.filterButton.textContent = this.filterName(this.filter);
    this.sortButton.textContent = SORTS.find(([id]) => id === this.sort)[1];
    this.filterButton.setAttribute('aria-label', `Showing ${this.filterButton.textContent}. Change`);
    this.sortButton.setAttribute('aria-label', `Ordered by ${this.sortButton.textContent}. Change`);
    this.placeNext();
  }

  nothing() {
    if (this.query) return 'nothing matches that. try a composer, or part of a title.';
    if (this.filter === 'favourites') return 'no favourites yet. press f on a piece, or use the heart.';
    if (this.filter === 'recent') return 'nothing played yet.';
    if (this.filter === 'yours') return 'no music of your own yet. add some below.';
    if (this.filter === 'unfinished') return `you have finished everything on ${this.level}.`;
    return 'this list is empty.';
  }

  filterName(filter) {
    if (filter === 'unfinished') return 'unfinished';
    const found = FILTERS.find(([id]) => id === filter);
    if (found) return found[1];
    return [...CURATED, ...this.store.playlists].find((p) => `list:${p.id}` === filter)?.name ?? 'all pieces';
  }

  placeNext() {
    const plain = this.filter === 'all' && !this.query;
    this.next.hidden = !this.suggested || !plain;
    // Where the list is short it shrinks to one word beside the filters, and gives its reason once taken.
    const home = this.stacked.matches ? this.head.querySelector('.view') : this.head;
    if (this.next.parentNode !== home) home.append(this.next);
  }

  suggest() {
    this.suggested = nextFor(this.songs, {
      result: (song, level) => this.store.bestFor(scoreKey(song, level), level),
      recent: this.store.recent,
    });
    if (!this.suggested) {
      this.next.hidden = true;
      return;
    }
    const { song, level, reason } = this.suggested;
    this.next.replaceChildren(
      h('span.next-what', h('span.next-lead', 'next for you '), h('strong', `${song.title}, ${level}`)),
      h('span.next-why', reason),
      h('span.next-short', { 'aria-hidden': 'true' }, 'next'));
    this.placeNext();
  }

  takeNext() {
    const { song, level } = this.suggested;
    const i = this.songs.indexOf(song);
    if (i < 0) return;
    this.level = level;
    this.taken = this.stacked.matches ? this.suggested : null;
    this.choose(i, true);
    this.reveal(i);
    this.rows[i].focus({ preventScroll: true, focusVisible: false });
  }

  show() {
    this.closeChooser(false);
    // A piece just played may have left the list it was chosen from.
    this.rebuild();
    this.suggest();
    this.choose(this.index, false, true);
    const row = this.shown.includes(this.index) ? this.rows[this.index] : this.rows[this.shown[0]];
    if (!row) return;
    row.focus({ preventScroll: true, focusVisible: false });
    this.list.scrollTop = row.offsetTop - (this.list.clientHeight - row.offsetHeight) / 2;
  }

  hide() {
    this.closeChooser(false);
    this.shell.engine?.stopPreview();
  }

  leaveFor(name) {
    this.hide();
    this.shell.open(name);
  }

  // Brings a row into view without moving anything when it is already there.
  reveal(i) {
    this.rows[i]?.scrollIntoView({ block: 'nearest' });
  }

  choose(i, byHand = false, quiet = false) {
    if (!this.songs[i]) return;
    const same = i === this.index && byHand;
    this.index = i;
    if (this.taken?.song !== this.songs[i]) this.taken = null;
    this.rows.forEach((row, k) => row.setAttribute('aria-pressed', String(k === i)));
    this.refresh();
    this.onSelect?.(this.song, { quiet, same });
  }

  setLevel(level) {
    this.level = level;
    if (this.sort === 'difficulty' || this.sort === 'best' || this.filter === 'unfinished') {
      this.rebuild();
      this.reveal(this.index);
    }
    this.refresh();
    this.onSelect?.(this.song, { quiet: true, tick: true });
  }

  setMode(mode, set = null) {
    this.mode = mode;
    this.set = set;
    this.refresh();
  }

  find(query) {
    this.query = query;
    this.rebuild();
    this.list.scrollTop = 0;
    if (this.shown.length && !this.shown.includes(this.index)) this.choose(this.shown[0], false, true);
  }

  refresh() {
    const { song, level } = this;
    if (!song) return;
    this.store.last = { song: song.id, level };
    this.store.save();
    this.paint();
  }

  // Everything the choice shows: the panel and each row.
  paint() {
    const { song, level } = this;
    if (!song) return;
    const mode = modeFor(this.mode);
    const set = mode.run === 'marathon' ? marathonFor(this.set) : null;
    if (set) {
      const first = this.songs.find((s) => s.id === set.songs[0]);
      this.work.textContent = set.name;
      this.extent.textContent = set.line;
      this.facts.textContent = first ? `it opens with ${first.title}` : '';
    } else {
      this.work.textContent = song.work || song.composer;
      this.extent.textContent = song.extent ?? '';
      const count = song.counts?.[level];
      const pace = count && song.duration ? `${(count / song.duration).toFixed(1)} notes a second, ` : '';
      this.facts.textContent = `${pace}${clockTime(song.duration)}`;
      if (this.taken && this.taken.song === song && this.taken.level === level) this.facts.textContent = `next for you: ${this.taken.reason}`;
    }
    this.levels.forEach((node, i) => {
      const own = LEVELS[i];
      node.setAttribute('aria-checked', String(own === level));
      node.tabIndex = own === level ? 0 : -1;
      node.lastChild.textContent = song.stars[own];
      node.setAttribute('aria-label', `${own}, difficulty ${song.stars[own]} of 10`);
    });
    this.best.textContent = this.standing(mode, set);
    this.modeButton.replaceChildren(mode.name, h('span.wide-word', 'mode'));
    this.modeButton.classList.toggle('changed', mode.id !== 'standard');
    this.modeButton.setAttribute('aria-label', `Mode: ${mode.name}. Change`);
    const favoured = this.store.favorites.includes(song.id);
    this.favourite.setAttribute('aria-pressed', String(favoured));
    this.songs.forEach((s, i) => this.paintRow(s, this.rows[i]));
  }

  paintRow(song, row) {
    const done = [];
    LEVELS.forEach((level, k) => {
      const state = this.mark(song, level);
      row.marks[k].className = state;
      if (state !== 'none') done.push(state === 'full' ? `${level} without a miss` : level);
    });
    const ranks = LEVELS.map((l) => this.store.bestFor(scoreKey(song, l), l)?.rank).filter(Boolean)
      .sort((a, b) => RANK_ORDER.indexOf(a) - RANK_ORDER.indexOf(b));
    row.rank.textContent = ranks[0] || '';
    const stars = `difficulty ${song.stars[this.level]}`;
    const score = this.sort === 'best' ? this.bestScore(song) : null;
    row.time.textContent = this.sort === 'difficulty' ? stars : score !== null ? grouped(score) : clockTime(song.duration);
    const favoured = this.store.favorites.includes(song.id);
    row.classList.toggle('favoured', favoured);
    row.said.textContent = [done.length ? `finished on ${done.join(', ')}` : '', favoured ? 'a favourite' : ''].filter(Boolean).join(', ');
  }

  // The line under the play button: what there is to beat, in the chosen mode.
  standing(mode, set) {
    const { song, level } = this;
    if (mode.run) {
      const run = bestRun(this.store, mode.run, set?.id ?? null, level);
      return run ? `best run ${grouped(run.score)}, ${run.pieces} pieces` : mode.run === 'marathon' ? 'not finished yet' : 'no run kept yet';
    }
    if (!mode.category) return mode.id === 'practice' ? 'practice keeps no score' : 'no score is kept';
    const had = this.store.bestFor(scoreKey(song, level), level, mode.category);
    if (mode.ghost) return had ? `race your best, ${grouped(had.score)}` : 'no ghost yet, play it once';
    const where = mode.category === 'standard' ? '' : ` in ${mode.name}`;
    return had ? `best${where} ${grouped(had.score)}, ${percent(had.accuracy)}` : `not played${where} yet`;
  }

  setLoading(progress) {
    this.play.disabled = progress !== null;
    this.play.style.setProperty('--fill', progress ?? 0);
    this.play.classList.toggle('loading', progress !== null);
    this.play.firstChild.textContent = progress === null ? 'play' : 'loading';
  }

  start() {
    const mode = modeFor(this.mode);
    const how = mode.run === 'marathon' ? { mode: mode.id, set: this.set } : { mode: mode.id };
    this.onPlay(this.song, this.level, how);
  }

  favor() {
    const now = this.store.favor(this.song.id);
    this.shell.sound('tap', { level: 0.35 });
    this.shell.say?.(now ? `${this.song.title} added to favourites` : `${this.song.title} removed from favourites`);
    if (this.filter === 'favourites') {
      this.rebuild();
      if (!now && this.shown.length) this.choose(this.shown[0], false, true);
    }
    this.paint();
  }

  // The one place filters, sorts, modes and playlists open into.
  openChooser(kind) {
    this.opener = document.activeElement;
    this.node.classList.add('choosing');
    this.chooser.hidden = false;
    this.chooser.dataset.kind = kind;
    this.fill(kind);
    this.chooser.scrollTop = 0;
    const current = this.chooser.querySelector('[aria-current="true"]') ?? this.chooser.querySelector('.choice');
    (current ?? this.chooser.querySelector('button'))?.focus({ preventScroll: false });
    this.shell.sound('tap', { level: 0.2 });
  }

  closeChooser(restore = true) {
    if (this.chooser.hidden) return;
    this.chooser.hidden = true;
    this.node.classList.remove('choosing');
    if (restore && this.opener?.isConnected) this.opener.focus({ preventScroll: true, focusVisible: false });
    this.reveal(this.index);
  }

  fill(kind) {
    const option = (name, line, current, pick) => h('button.choice', { type: 'button', 'aria-current': current ? 'true' : undefined, onclick: pick },
      h('span.choice-name', name), line && h('span.choice-line', line));
    const header = (title, back) => h('div.chooser-head',
      h('h2', title),
      h('button.quiet.chooser-close', { type: 'button', onclick: back ?? (() => this.closeChooser()) }, back ? 'back' : 'close'));
    const then = (change) => () => {
      change();
      this.shell.sound('tick', { level: 0.35 });
      this.closeChooser();
    };
    const view = (filter) => then(() => {
      this.filter = filter;
      this.rebuild();
      this.list.scrollTop = 0;
      if (this.shown.length && !this.shown.includes(this.index)) this.choose(this.shown[0], false, true);
      else this.paint();
    });
    const count = (songs) => `${songs.length} ${songs.length === 1 ? 'piece' : 'pieces'}`;
    let parts = [];
    if (kind === 'filter') {
      const lines = {
        all: count(this.songs), favourites: count(this.store.favorites), recent: 'the last you played',
        unfinished: `not yet cleared on ${this.level}`, ncs: 'electronic originals', popular: 'songs that stayed', classics: 'for piano', yours: 'brought in by you',
      };
      parts = [header('show'),
        h('div.choices.two', FILTERS.map(([id, name]) => option(name, lines[id], this.filter === id, view(id)))),
        h('h3', 'playlists'),
        h('div.choices', CURATED.map((p) => option(p.name, p.line, this.filter === `list:${p.id}`, view(`list:${p.id}`)))),
        this.store.playlists.length > 0 && h('h3', 'your playlists'),
        h('div.choices', this.store.playlists.map((p) => option(p.name, count(p.songs), this.filter === `list:${p.id}`, view(`list:${p.id}`)))),
        this.remover()];
    } else if (kind === 'sort') {
      parts = [header('order by'),
        h('div.choices', SORTS.map(([id, name, line]) => option(name, line, this.sort === id, then(() => {
          this.sort = id;
          this.rebuild();
          this.paint();
          this.list.scrollTop = 0;
        }))))];
    } else if (kind === 'mode') {
      parts = [header('how to play'),
        h('div.choices.two', MODES.map((m) => option(m.name, m.line, this.mode === m.id, m.run === 'marathon'
          ? () => {
            this.fill('marathon');
            this.chooser.querySelector('.choice').focus();
          }
          : then(() => this.setMode(m.id)))))];
    } else if (kind === 'marathon') {
      parts = [header('marathon', () => {
        this.fill('mode');
        this.chooser.querySelector('[aria-current="true"]')?.focus();
      }),
      h('div.choices', MARATHONS.map((set) => option(set.name, set.line, this.set === set.id, then(() => this.setMode('marathon', set.id)))))];
    } else parts = this.collecting(header);
    this.chooser.setAttribute('aria-label', { filter: 'Show', sort: 'Order by', mode: 'How to play', marathon: 'Marathon sets', collect: 'Add to a playlist' }[kind]);
    this.chooser.replaceChildren(...parts.filter(Boolean));
  }

  // Only a playlist of your own, and only the one being shown, can be removed. It asks twice.
  remover() {
    const own = this.store.playlists.find((p) => `list:${p.id}` === this.filter);
    if (!own) return null;
    let sure = false;
    const button = h('button.quiet.remover', { type: 'button', onclick: () => {
      if (!sure) {
        sure = true;
        button.textContent = `yes, delete ${own.name}`;
        return;
      }
      this.store.playlists = this.store.playlists.filter((p) => p !== own);
      this.store.save();
      this.filter = 'all';
      this.rebuild();
      this.closeChooser();
    } }, 'delete this playlist');
    return button;
  }

  collecting(header) {
    const { song } = this;
    const toggle = (playlist, button) => {
      const has = playlist.songs.includes(song.id);
      playlist.songs = has ? playlist.songs.filter((id) => id !== song.id) : [...playlist.songs, song.id];
      this.store.save();
      button.setAttribute('aria-pressed', String(!has));
      button.querySelector('.choice-line').textContent = has ? 'not in it' : 'this piece is in it';
      this.shell.sound('tap', { level: 0.3 });
      if (this.filter === `list:${playlist.id}`) this.rebuild();
    };
    const entry = (playlist) => {
      const has = playlist.songs.includes(song.id);
      const button = h('button.choice', { type: 'button', 'aria-pressed': String(has), onclick: () => toggle(playlist, button) },
        h('span.choice-name', playlist.name), h('span.choice-line', has ? 'this piece is in it' : 'not in it'));
      return button;
    };
    const name = h('input.name-input', { type: 'text', placeholder: 'name a new playlist', 'aria-label': 'Name of a new playlist', maxLength: 48 });
    const form = h('form.new-list', { onsubmit: (e) => {
      e.preventDefault();
      const value = name.value.trim();
      if (!value) return;
      this.store.playlists = [...this.store.playlists, { id: `own-${Date.now().toString(36)}`, name: value, songs: [song.id] }];
      this.store.save();
      this.fill('collect');
      this.chooser.querySelector('.choice:last-of-type')?.focus();
    } }, name, h('button.quiet', { type: 'submit' }, 'make it'));
    return [header(song.title), h('p.chooser-line', 'keep it in a playlist of your own'), h('div.choices', this.store.playlists.map(entry)), form];
  }

  // Moves along the visible list by `step`, or to its ends.
  move(to) {
    if (!this.shown.length) return;
    const at = this.shown.indexOf(this.index);
    let next;
    if (to === 'first') next = 0;
    else if (to === 'last') next = this.shown.length - 1;
    else next = at < 0 ? 0 : (at + to + this.shown.length) % this.shown.length;
    const i = this.shown[next];
    this.choose(i, true);
    this.reveal(i);
    if (document.activeElement !== this.search) this.rows[i].focus({ preventScroll: true });
  }

  typeAhead(letter) {
    const now = performance.now();
    if (now - this.typedAt > BUFFER_TIME) this.typed = '';
    this.typedAt = now;
    this.typed += letter.toLowerCase();
    const at = Math.max(this.shown.indexOf(this.index), 0);
    const from = this.typed.length === 1 ? at + 1 : at;
    for (let k = 0; k < this.shown.length; k += 1) {
      const i = this.shown[(from + k) % this.shown.length];
      if (fold(this.songs[i].title).startsWith(fold(this.typed))) {
        if (i !== this.index) {
          this.choose(i, true);
          this.reveal(i);
          this.rows[i].focus({ preventScroll: true });
        }
        return;
      }
    }
  }

  // Returns true when the key was used.
  keyDown(event) {
    if (event.metaKey || event.ctrlKey || event.altKey) return false;
    const { key, target } = event;
    const used = () => {
      event.preventDefault();
      return true;
    };
    if (!this.chooser.hidden) {
      if (key === 'Escape') {
        this.closeChooser();
        return used();
      }
      if (target.tagName === 'INPUT') return false;
      const step = { ArrowDown: 1, ArrowUp: -1, ArrowRight: 1, ArrowLeft: -1 }[key];
      if (!step) return false;
      const buttons = [...this.chooser.querySelectorAll('.choice')];
      const at = buttons.indexOf(target);
      buttons[at < 0 ? 0 : (at + step + buttons.length) % buttons.length]?.focus();
      return used();
    }
    if (target === this.search) {
      if (key === 'Escape') {
        if (this.search.value) {
          this.search.value = '';
          this.find('');
          this.reveal(this.index);
        } else (this.rows[this.index].isConnected ? this.rows[this.index] : this.wordmark).focus();
        return used();
      }
      if (key === 'ArrowDown' || key === 'ArrowUp') {
        this.move(key === 'ArrowDown' ? 1 : -1);
        return used();
      }
      if (key === 'Enter') {
        if (this.shown.includes(this.index) && !this.play.disabled) {
          this.search.blur();
          this.start();
        }
        return used();
      }
      return false;
    }
    if (key === 'Escape') {
      if (!this.query) return false;
      this.search.value = '';
      this.find('');
      this.reveal(this.index);
      return used();
    }
    if (key === '/') {
      this.search.focus();
      this.search.select();
      return used();
    }
    const step = { ArrowDown: 1, ArrowUp: -1, Home: 'first', End: 'last' }[key];
    if (step !== undefined) {
      this.move(step);
      return used();
    }
    const turn = { ArrowRight: 1, ArrowLeft: -1 }[key];
    if (turn) {
      const i = Math.min(2, Math.max(0, LEVELS.indexOf(this.level) + turn));
      this.setLevel(LEVELS[i]);
      if (target.classList?.contains('level')) this.levels[i].focus();
      return used();
    }
    if (key === 'Enter' && target.classList?.contains('song') && target === this.rows[this.index]) {
      if (!this.play.disabled) this.start();
      return used();
    }
    const typing = this.typed && performance.now() - this.typedAt <= BUFFER_TIME;
    if ((key === 'f' || key === 'F') && !typing) {
      if (!event.repeat) this.favor();
      return used();
    }
    if (key.length === 1 && (key !== ' ' || typing)) {
      this.typeAhead(key);
      return used();
    }
    return false;
  }
}
