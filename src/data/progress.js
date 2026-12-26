// What a player has done and what that has earned. Everything is worked out on this device from
// the scores already kept, so an existing player's bests count from the first moment. Only
// `store.progress` is written here.
//
// Practice, zen, flow, anything that played itself and replays never count toward a goal.
// Imported pieces count for time played and mastery only: a one-note chart would earn the rest.

import { modeFor } from '../game/modes.js';
import { scoreKey } from '../game/replay.js';
import { seeded } from '../game/runs.js';
import { LEVELS } from '../game/song.js';
import { COSMETICS } from '../look/registry.js';

const HISTORY = 10;          // attempts kept per chart
const CHALLENGES = 60;       // met challenges remembered per kind
const EXACT = 0.999999;      // every note perfect, allowing for the arithmetic
const RANK = { C: 0, B: 1, A: 2, S: 3 };
const DAY = 86400000;

const imported = (key, entry) => entry?.shelf === 'yours' || key.startsWith('my-');
const atLeast = (rank, floor) => RANK[rank] >= RANK[floor];

const pad = (value) => String(value).padStart(2, '0');

function dayOf(date) {
  const d = new Date(date);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// A calendar day as a count, free of clock changes.
const ordinal = (day) => Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8))) / DAY;

function merge(into, key, level, result, stars) {
  const id = `${key}|${level}`;
  const had = into.get(id);
  const rank = had && RANK[had.rank] > RANK[result.rank] ? had.rank : result.rank;
  into.set(id, {
    key,
    level,
    rank,
    accuracy: Math.max(had?.accuracy ?? 0, result.accuracy ?? 0),
    fullCombo: Boolean(had?.fullCombo || result.fullCombo),
    flawless: Boolean(had?.flawless || result.flawless || result.accuracy >= EXACT),
    maxCombo: Math.max(had?.maxCombo ?? 0, result.maxCombo ?? 0),
    stars: stars ?? had?.stars ?? result.stars,
  });
}

function each(table, fn) {
  for (const [key, levels] of Object.entries(table ?? {})) {
    for (const [level, result] of Object.entries(levels ?? {})) if (result) fn(key, level, result);
  }
}

// Every finished chart, from the tables that only ever hold finished runs. The survival table
// may hold runs that fell part way, so only its combos are read; finished ones are in `cleared`.
function finished(store, songs, except) {
  const charts = new Map();
  const starsOf = songs ? new Map(songs.map((s) => [s.id, s.stars])) : null;
  for (const table of [store.best, store.ranks?.precision, store.ranks?.pulse, store.progress.cleared]) {
    each(table, (key, level, result) => {
      if (`${key}|${level}` !== except) merge(charts, key, level, result, starsOf?.get(key)?.[level]);
    });
  }
  return charts;
}

// The figures goals are measured against. Imported pieces are left out.
function facts(store, { songs, except } = {}) {
  const charts = [...finished(store, songs, except).values()].filter((c) => !imported(c.key));
  let maxCombo = store.progress.maxCombo ?? 0;
  for (const chart of charts) maxCombo = Math.max(maxCombo, chart.maxCombo);
  each(store.ranks?.survival, (key, level, result) => {
    if (!imported(key) && `${key}|${level}` !== except) maxCombo = Math.max(maxCombo, result.maxCombo ?? 0);
  });
  const levels = new Map();
  for (const chart of charts) levels.set(chart.key, (levels.get(chart.key) ?? 0) + 1);
  return { store, charts, maxCombo, songs: levels.size, levels, full: charts.filter((c) => c.fullCombo).length };
}

function haveOf(earn, f) {
  if (earn.kind === 'songs') return f.songs;
  if (earn.kind === 'combo') return f.maxCombo;
  if (earn.kind === 'full') return f.full;
  if (earn.kind === 'rank') return f.charts.filter((c) => atLeast(c.rank, earn.rank)).length;
  return 0;
}

const needOf = (earn) => earn.count ?? 1;

// How near a cosmetic is, for the studio: null when it was free all along.
export function unlockProgress(store, kind, id) {
  const earn = COSMETICS[kind]?.find((x) => x.id === id)?.earn;
  if (!earn) return null;
  const need = needOf(earn);
  return { ...earn, need, have: store.progress.unlocked?.[`${kind}:${id}`] ? need : Math.min(haveOf(earn, facts(store)), need) };
}

export function isUnlocked(store, kind, id) {
  const item = COSMETICS[kind]?.find((x) => x.id === id);
  if (!item) return false;
  // Once earned it stays earned, whatever later happens to the scores.
  return !item.earn || Boolean(store.progress.unlocked?.[`${kind}:${id}`]) || haveOf(item.earn, facts(store)) >= needOf(item.earn);
}

const goal = (id, name, line, test) => ({ id, name, line, test });
// Whether this performance, or any best kept from that mode, passes.
const inMode = (mode, f, performance, test) => {
  let found = performance?.mode === mode && test(performance.summary);
  each(f.store.ranks?.[mode], (key, level, result) => { found ||= !imported(key) && test(result); });
  return found;
};

// `test(facts, performance)`: performance is null when only what is already kept is looked at.
export const ACHIEVEMENTS = [
  goal('first-light', 'first light', 'finish a piece.', (f) => f.songs >= 1),
  goal('in-the-flow', 'in the flow', 'finish a piece without missing a note.', (f) => f.full >= 1),
  goal('precisionist', 'precisionist', 'reach 99% accuracy on a piece.', (f) => f.charts.some((c) => c.accuracy >= 0.99)),
  goal('flawless', 'flawless', 'finish a piece with every note perfect.', (f) => f.charts.some((c) => c.flawless)),
  goal('clear-as-glass', 'clear as glass', 'earn your first rank S.', (f) => f.charts.some((c) => c.rank === 'S')),
  goal('hard-won', 'hard won', 'earn rank A on a hard chart.', (f) => f.charts.some((c) => c.level === 'hard' && atLeast(c.rank, 'A'))),
  goal('unbroken', 'unbroken', 'reach a combo of 250.', (f) => f.maxCombo >= 250),
  goal('long-line', 'the long line', 'reach a combo of 500.', (f) => f.maxCombo >= 500),
  goal('virtuoso', 'virtuoso', 'earn rank A or better on five charts of seven stars or more.',
    (f) => f.charts.filter((c) => c.stars >= 7 && atLeast(c.rank, 'A')).length >= 5),
  goal('three-voices', 'three voices', 'finish one piece on easy, normal and hard.', (f) => [...f.levels.values()].some((n) => n >= LEVELS.length)),
  goal('repertoire', 'a repertoire', 'finish ten different pieces.', (f) => f.songs >= 10),
  goal('well-read', 'well read', 'finish thirty different pieces.', (f) => f.songs >= 30),
  goal('exacting', 'exacting', 'earn rank A in precision.', (f, p) => inMode('precision', f, p, (r) => atLeast(r.rank, 'A'))),
  goal('narrow-path', 'the narrow path', 'miss nothing in precision.', (f, p) => inMode('precision', f, p, (r) => r.fullCombo)),
  goal('full-circle', 'full circle', 'earn rank A in pulse.', (f, p) => inMode('pulse', f, p, (r) => atLeast(r.rank, 'A'))),
  goal('still-lit', 'still lit', 'finish a survival run.', (f, p) => p?.mode === 'survival'),
  goal('steady-flame', 'steady flame', 'finish survival without missing a note.', (f, p) => p?.mode === 'survival' && !p.summary.counts.miss),
  goal('ahead', 'ahead of yourself', 'beat your own best while racing it.',
    (f, p) => p?.mode === 'ghost' && p.previous !== null && p.summary.score > p.previous.score),
  goal('better', 'a little better', 'raise your accuracy on a chart by five points.',
    (f, p) => Boolean(p?.previous) && p.summary.accuracy - p.previous.accuracy >= 0.05),
  goal('on-the-beat', 'on the beat', 'average within 5 ms of the beat over a whole piece.',
    (f, p) => Boolean(p) && p.hits >= 100 && Math.abs(p.summary.meanOffset) <= 0.005),
  goal('steady-hands', 'steady hands', 'vary your timing by less than 20 ms over a whole piece.',
    (f, p) => Boolean(p?.insight) && p.hits >= 100 && p.insight.spread < 0.02),
  goal('long-evening', 'the long evening', 'finish a marathon.', (f) => Object.keys(f.store.runs?.marathon ?? {}).length > 0),
  goal('onward', 'onward', 'play five pieces in one endless run.', (f) => Object.values(f.store.runs?.endless ?? {}).some((r) => r.pieces >= 5)),
  goal('todays-piece', "today's piece", 'meet a daily challenge.', (f) => (f.store.progress.dailies ?? 0) >= 1),
  goal('weeks-work', "the week's work", 'meet a weekly challenge.', (f) => (f.store.progress.weeklies ?? 0) >= 1),
  goal('seven-evenings', 'seven evenings', 'play on seven different days.', (f) => (f.store.progress.days ?? 0) >= 7),
  goal('an-hour', 'an hour of music', 'spend an hour playing.', (f) => (f.store.progress.seconds ?? 0) >= 3600),
];

// Marks whatever is now due and returns what was not already marked.
function award(store, options, performance, at) {
  const { progress } = store;
  const f = facts(store, options);
  const unlocked = [];
  for (const [kind, items] of Object.entries(COSMETICS)) {
    for (const item of items) {
      const mark = `${kind}:${item.id}`;
      if (!item.earn || progress.unlocked[mark] || haveOf(item.earn, f) < needOf(item.earn)) continue;
      progress.unlocked[mark] = at;
      unlocked.push({ kind, id: item.id });
    }
  }
  const achievements = [];
  for (const { id, test } of ACHIEVEMENTS) {
    if (progress.achievements[id] || !test(f, performance)) continue;
    progress.achievements[id] = at;
    achievements.push(id);
  }
  return { unlocked, achievements };
}

// Takes note, without announcing it, of everything already earned. Call once at startup; a
// first recorded performance does it by itself.
export function settle(store, { songs, except, date = Date.now() } = {}) {
  const { progress } = store;
  if (progress.unlocked && progress.achievements) return;
  progress.unlocked ||= {};
  progress.achievements ||= {};
  award(store, { songs, except }, null, date);
  store.save();
}

// 0 to 5. `next` says what reaches the following step.
export const MASTERY = [
  { name: 'new', next: 'finish it on any level' },
  { name: 'heard', next: 'earn rank B on any level' },
  { name: 'learned', next: 'earn rank A on normal or hard' },
  { name: 'fluent', next: 'earn rank S on normal, or A on hard' },
  { name: 'polished', next: 'earn rank S on hard' },
  { name: 'mastered', next: '' },
];

function masteryFrom(charts, entry, except) {
  const rank = {};
  for (const level of LEVELS) {
    const key = scoreKey(entry, level);
    if (`${key}|${level}` !== except) rank[level] = charts.get(`${key}|${level}`)?.rank;
  }
  const { easy, normal, hard } = rank;
  if (hard === 'S') return 5;
  if (hard === 'A' || normal === 'S') return 4;
  if (atLeast(normal, 'A') || atLeast(hard, 'A')) return 3;
  if ([easy, normal, hard].some((r) => atLeast(r, 'B'))) return 2;
  return easy || normal || hard ? 1 : 0;
}

export const mastery = (store, entry) => masteryFrom(finished(store), entry);

export function completion(store, entry) {
  const charts = finished(store);
  return Object.fromEntries(LEVELS.map((level) => [level, charts.has(`${scoreKey(entry, level)}|${level}`)]));
}

// Earlier attempts at one chart, oldest first.
export const history = (store, entry, level) => store.progress.history?.[scoreKey(entry, level)]?.[level] ?? [];

function hash(text) {
  let value = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) value = Math.imul(value ^ text.charCodeAt(i), 0x01000193);
  return value >>> 0;
}

// Targets follow how many notes a chart has, where the library says.
const notesIn = (song, level) => song.counts?.[level] ?? { easy: 90, normal: 220, hard: 320 }[level];
const tidy = (value, low, high) => Math.min(Math.max(Math.round(value / 10) * 10, low), high);
const percent = (value) => `${Math.round(value * 100)}%`;

const accuracyGoal = (value) => ({ kind: 'accuracy', value, text: `reach ${percent(value)} accuracy` });
const comboGoal = (value) => ({ kind: 'combo', value, text: `hold a combo of ${value}` });
const rankGoal = (value) => ({ kind: 'rank', value, text: `earn rank ${value}` });
const survive = () => ({ kind: 'survive', value: 1, mode: 'survival', text: 'finish it in survival' });
const precise = (value) => ({ kind: 'accuracy', value, mode: 'precision', text: `reach ${percent(value)} accuracy in precision` });
const fullGoal = () => ({ kind: 'full', value: 1, text: 'finish without missing a note' });

const DAILY = [
  (song, level) => accuracyGoal({ easy: 0.95, normal: 0.92, hard: 0.88 }[level]),
  (song, level) => comboGoal(tidy(notesIn(song, level) * 0.3, 20, 150)),
  (song, level) => {
    const value = Math.max(2, Math.round(notesIn(song, level) * 0.03));
    return { kind: 'misses', value, text: `miss no more than ${value} notes` };
  },
  (song, level) => {
    const value = { easy: 0.65, normal: 0.6, hard: 0.55 }[level];
    return { kind: 'perfects', value, text: `make ${percent(value)} of the notes perfect` };
  },
  () => survive(),
  (song, level) => precise({ easy: 0.86, normal: 0.82, hard: 0.78 }[level]),
];

const WEEKLY = [
  (song, level) => (level === 'hard' ? rankGoal('A') : fullGoal()),
  (song, level) => rankGoal(level === 'hard' ? 'A' : 'S'),
  (song, level) => comboGoal(tidy(notesIn(song, level) * 0.6, 40, 300)),
  (song, level) => precise(level === 'hard' ? 0.86 : 0.9),
  () => survive(),
];

function challenge(kind, when, songs, levels, goals) {
  // Recordings may be absent from a build and imported pieces are the player's own.
  const pool = songs.filter((s) => !s.recording && s.shelf !== 'yours').sort((a, b) => (a.id < b.id ? -1 : 1));
  if (!pool.length) return null;
  const random = seeded(hash(`${kind} ${when}`));
  const pick = (list) => list[Math.floor(random() * list.length)];
  const song = pick(pool);
  const level = pick(levels);
  const target = pick(goals)(song, level);
  return { kind, id: `${kind}-${when}`, date: when, song: song.id, level, mode: target.mode ?? 'standard', goal: target, text: target.text };
}

export const daily = (date, songs) => challenge('daily', dayOf(date), songs, ['easy', 'normal', 'normal', 'hard'], DAILY);

// ISO weeks, which begin on Monday.
function weekOf(date) {
  const day = ordinal(dayOf(date));
  const thursday = new Date((day + 3 - ((day + 3) % 7)) * DAY);
  const year = thursday.getUTCFullYear();
  return `${year}-W${pad(1 + Math.floor((thursday.getTime() - Date.UTC(year, 0, 1)) / (7 * DAY)))}`;
}

export const weekly = (date, songs) => challenge('weekly', weekOf(date), songs, ['normal', 'hard'], WEEKLY);

export const challengeDone = (store, { kind, id }) => Boolean(store.progress.challenges?.[kind]?.[id]);

function meets({ kind, value }, summary) {
  if (kind === 'accuracy') return summary.accuracy >= value;
  if (kind === 'combo') return summary.maxCombo >= value;
  if (kind === 'misses') return summary.counts.miss <= value;
  if (kind === 'perfects') return summary.counts.perfect >= value * summary.total;
  if (kind === 'rank') return atLeast(summary.rank, value);
  if (kind === 'full') return summary.fullCombo;
  return !summary.fell;
}

function playedOn(progress, date) {
  const today = dayOf(date);
  if (progress.lastDay === today) return;
  const gap = progress.lastDay ? ordinal(today) - ordinal(progress.lastDay) : null;
  // A clock set backwards changes nothing.
  if (gap !== null && gap < 0) return;
  progress.streak = gap === 1 ? (progress.streak ?? 0) + 1 : 1;
  progress.longest = Math.max(progress.longest ?? 0, progress.streak);
  progress.days = (progress.days ?? 0) + 1;
  progress.lastDay = today;
}

// Takes in one performance. `mode` is a row from modes or its id. Pass `songs` (library
// entries) for challenges to be judged, `auto` when it played itself and `replay` when it was
// only watched. Safe to call before or after `store.record`.
export function recordPerformance(store, {
  entry, level, mode = 'standard', summary, insight = null, seconds = 0, date = Date.now(), songs, auto = false, replay = false,
}) {
  const nothing = { unlocked: [], achievements: [], mastery: null, challenges: [] };
  if (replay) return nothing;
  const way = typeof mode === 'string' ? modeFor(mode) : mode;
  const { progress } = store;
  const key = scoreKey(entry, level);
  const chart = `${key}|${level}`;
  const own = imported(key, entry);
  settle(store, { songs, except: chart, date });

  playedOn(progress, date);
  progress.plays = (progress.plays ?? 0) + 1;
  progress.seconds = (progress.seconds ?? 0) + (seconds > 0 && Number.isFinite(seconds) ? seconds : 0);

  const counts = !auto && !way.auto && (way.category !== null || way.run !== null);
  if (!counts) {
    const { unlocked, achievements } = award(store, { songs }, null, date);
    store.save();
    return { ...nothing, unlocked, achievements };
  }

  progress.history ||= {};
  progress.history[key] ||= {};
  const past = progress.history[key][level] ?? [];
  const category = way.category ?? 'standard';
  const { score, accuracy, rank, maxCombo, fullCombo } = summary;
  // The best earlier result judged the same way, for "did you improve". The store's table
  // serves older saves, unless it already holds this very performance.
  progress.top ||= {};
  const top = progress.top[`${chart}|${category}`];
  const table = category === 'standard' ? store.best : store.ranks?.[category];
  const older = table?.[key]?.[level];
  let previous = top ?? null;
  if (older && older.score !== score) {
    previous = { score: Math.max(top?.score ?? 0, older.score), accuracy: Math.max(top?.accuracy ?? 0, older.accuracy) };
  }
  if (!summary.fell) {
    progress.top[`${chart}|${category}`] = { score: Math.max(previous?.score ?? 0, score), accuracy: Math.max(previous?.accuracy ?? 0, accuracy) };
  }
  progress.history[key][level] = [...past, {
    at: date, mode: way.id, category, score, accuracy, rank, maxCombo, fullCombo, fell: Boolean(summary.fell),
    bias: insight?.bias ?? summary.meanOffset, spread: insight?.spread ?? null,
  }].slice(-HISTORY);

  const hits = summary.counts.perfect + summary.counts.great + summary.counts.good;
  if (!own) {
    progress.hits = (progress.hits ?? 0) + hits;
    progress.perfects = (progress.perfects ?? 0) + summary.counts.perfect;
    progress.maxCombo = Math.max(progress.maxCombo ?? 0, maxCombo);
  }

  const complete = !summary.fell;
  progress.mastery ||= {};
  const from = progress.mastery[key] ?? masteryFrom(finished(store), entry, chart);
  if (complete) {
    progress.cleared ||= {};
    const kept = new Map();
    const had = progress.cleared[key]?.[level];
    if (had) merge(kept, key, level, had);
    merge(kept, key, level, { rank, accuracy, fullCombo, maxCombo }, entry.stars?.[level]);
    const { key: ignored, level: also, ...result } = kept.get(chart);
    progress.cleared[key] = { ...progress.cleared[key], [level]: result };
  }
  const to = Math.max(from, masteryFrom(finished(store), entry));
  progress.mastery[key] = to;

  const met = [];
  if (complete && !own && songs) {
    for (const item of [daily(date, songs), weekly(date, songs)]) {
      if (!item || item.song !== entry.id || item.level !== level || challengeDone(store, item)) continue;
      if ((item.goal.mode && item.goal.mode !== way.id) || !meets(item.goal, summary)) continue;
      progress.challenges ||= {};
      const done = Object.entries({ ...progress.challenges[item.kind], [item.id]: date }).slice(-CHALLENGES);
      progress.challenges[item.kind] = Object.fromEntries(done);
      const tallied = item.kind === 'daily' ? 'dailies' : 'weeklies';
      progress[tallied] = (progress[tallied] ?? 0) + 1;
      met.push(item);
    }
  }

  const performance = complete && !own ? { mode: way.id, summary, insight, hits, previous } : null;
  const { unlocked, achievements } = award(store, { songs }, performance, date);
  store.save();
  return { unlocked, achievements, mastery: { from, to }, challenges: met };
}

export function stats(store, date = Date.now()) {
  const { progress } = store;
  const f = facts(store);
  const gap = progress.lastDay ? ordinal(dayOf(date)) - ordinal(progress.lastDay) : Infinity;
  return {
    plays: progress.plays ?? 0,
    seconds: progress.seconds ?? 0,
    days: progress.days ?? 0,
    streak: { current: gap <= 1 ? progress.streak ?? 0 : 0, longest: progress.longest ?? 0 },
    songs: f.songs,
    charts: f.charts.length,
    completion: Object.fromEntries(LEVELS.map((level) => [level, f.charts.filter((c) => c.level === level).length])),
    fullCombos: f.full,
    sRanks: f.charts.filter((c) => c.rank === 'S').length,
    maxCombo: f.maxCombo,
    hits: progress.hits ?? 0,
    perfectShare: progress.hits ? (progress.perfects ?? 0) / progress.hits : null,
    dailies: progress.dailies ?? 0,
    weeklies: progress.weeklies ?? 0,
    achievements: { earned: ACHIEVEMENTS.filter((a) => progress.achievements?.[a.id]).length, total: ACHIEVEMENTS.length },
  };
}
