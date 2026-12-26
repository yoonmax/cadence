// A save may come from a file, so nothing in it is believed until it has the right shape. What
// does not fit is left out, and everything else is kept as it was.

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const QUALITIES = ['auto', 'high', 'balanced', 'low'];
const RANGES = { music: [0, 1], notes: [0, 1], effects: [0, 1], feedback: [0, 1], dim: [0, 1], offset: [-300, 300], habit: [-60, 60], speed: [0.5, 2] };

export const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
export const object = (value) => (isObject(value) ? value : {});
export const names = (value) => (Array.isArray(value) ? value.filter((x) => typeof x === 'string') : []);

const only = (table, fits) => Object.fromEntries(Object.entries(object(table)).filter(([, value]) => fits(value)));
const nested = (table, clean) => only(Object.fromEntries(Object.entries(object(table)).map(([key, value]) => [key, clean(value)])), (value) => Object.keys(value).length > 0);
const isResult = (value) => isObject(value) && Number.isFinite(value.score) && Number.isFinite(value.accuracy ?? 0);

// { song: { level: result } }
export const results = (table) => nested(table, (levels) => only(levels, isResult));

export function cleanSettings(saved, defaults, colors) {
  const settings = { ...defaults };
  for (const [name, [low, high]] of Object.entries(RANGES)) if (Number.isFinite(saved[name])) settings[name] = Math.min(high, Math.max(low, saved[name]));
  for (const name of ['still', 'haptics', 'metronome']) if (typeof saved[name] === 'boolean') settings[name] = saved[name];
  if (QUALITIES.includes(saved.quality)) settings.quality = saved.quality;
  if (typeof saved.reduced === 'boolean') settings.reduced = saved.reduced;
  if (typeof saved.colors === 'string' && Object.hasOwn(colors, saved.colors)) settings.colors = saved.colors;
  const keys = names(saved.keys).filter((code) => code.length > 0 && code.length < 24);
  settings.keys = keys.length === 4 && new Set(keys).size === 4 ? keys : [...defaults.keys];
  settings.hud = { ...defaults.hud };
  for (const name of Object.keys(defaults.hud)) if (typeof object(saved.hud)[name] === 'boolean') settings.hud[name] = saved.hud[name];
  return settings;
}

export function cleanProgress(saved) {
  const progress = {};
  for (const name of ['plays', 'seconds', 'days', 'streak', 'longest', 'hits', 'perfects', 'maxCombo', 'dailies', 'weeklies']) {
    if (Number.isFinite(saved[name]) && saved[name] >= 0) progress[name] = saved[name];
  }
  if (DAY.test(saved.lastDay)) progress.lastDay = saved.lastDay;
  // Its presence means these were settled before, so an empty one still counts.
  if (isObject(saved.unlocked)) progress.unlocked = only(saved.unlocked, isMark);
  if (isObject(saved.achievements)) progress.achievements = only(saved.achievements, isMark);
  if (isObject(saved.mastery)) progress.mastery = only(saved.mastery, Number.isFinite);
  if (isObject(saved.challenges)) progress.challenges = nested(saved.challenges, (done) => only(done, isMark));
  if (isObject(saved.top)) progress.top = only(saved.top, isResult);
  if (isObject(saved.cleared)) progress.cleared = nested(saved.cleared, (levels) => only(levels, (r) => isObject(r) && Number.isFinite(r.accuracy)));
  if (isObject(saved.history)) {
    progress.history = nested(saved.history, (levels) => only(
      Object.fromEntries(Object.entries(object(levels)).map(([level, list]) => [level, Array.isArray(list) ? list.filter(isResult) : []])),
      (list) => list.length > 0,
    ));
  }
  return progress;
}

const isMark = (value) => value === true || typeof value === 'string' || Number.isFinite(value);

export function cleanRuns(saved) {
  const runs = {};
  if (isObject(saved.marathon)) runs.marathon = results(saved.marathon);
  if (isObject(saved.endless)) runs.endless = only(saved.endless, isResult);
  return runs;
}
