// What a performance says about the hands that made it. Works from judged events alone, so a
// live run, a loop of practice and a replay read the same way. Times and timing are seconds.

import { WINDOWS } from './judge.js';
import { Score, WORTH } from './score.js';

const PRESS_SHARE = 0.7;
const SLIP_COST = 0.5;
const STEP = 0.01;
const SECTIONS = 12;
const BUCKETS = 40;
const LANE_NAMES = ['the far left key', 'the second key', 'the third key', 'the far right key'];

// One line per note: how it was taken. A stray beside a due note is a slip.
function gather(events) {
  const notes = new Map();
  const slips = [];
  for (const event of events) {
    if (event.type === 'hit') notes.set(event.index, { note: event.note, grade: event.grade, delta: event.delta, held: 1 });
    else if (event.type === 'miss') notes.set(event.index, { note: event.note, grade: 'miss', delta: null, held: 0 });
    else if (event.type === 'holdEnd') {
      const taken = notes.get(event.index);
      if (taken) taken.held = event.held;
    } else if (event.type === 'stray' && event.slip) slips.push({ lane: event.lane, at: event.at ?? null });
  }
  return { rows: [...notes.values()], slips };
}

const worth = ({ note, grade, held }) => WORTH[grade] * (note.duration ? PRESS_SHARE + (1 - PRESS_SHARE) * held : 1);

function measure(rows, slips = 0) {
  let earned = 0;
  let hits = 0;
  let sum = 0;
  let squares = 0;
  for (const row of rows) {
    earned += worth(row);
    if (row.delta === null) continue;
    hits += 1;
    sum += row.delta;
    squares += row.delta * row.delta;
  }
  const played = rows.length + slips * SLIP_COST;
  const bias = hits ? sum / hits : 0;
  return {
    notes: rows.length,
    hits,
    misses: rows.length - hits,
    accuracy: played ? earned / played : null,
    bias,
    spread: hits ? Math.sqrt(Math.max(squares / hits - bias * bias, 0)) : 0,
  };
}

function sectionsOf(rows, slips, song) {
  if (!rows.length) return [];
  let earliest = Infinity;
  let latest = -Infinity;
  for (const { note } of rows) {
    earliest = Math.min(earliest, note.time);
    latest = Math.max(latest, note.time);
  }
  const end = Math.max(song?.duration ?? 0, latest);
  const starts = song?.phrases?.length ? song.phrases : Array.from({ length: 8 }, (_, i) => (end * i) / 8);
  const count = Math.min(SECTIONS, starts.length);
  const bounds = Array.from({ length: count }, (_, i) => starts[Math.floor((i * starts.length) / count)]);
  bounds[0] = Math.min(bounds[0], earliest);
  const indexOf = (time) => {
    let i = count - 1;
    while (i > 0 && time < bounds[i]) i -= 1;
    return i;
  };
  const held = bounds.map(() => ({ rows: [], slips: 0 }));
  for (const row of rows) held[indexOf(row.note.time)].rows.push(row);
  for (const slip of slips) if (slip.at !== null) held[indexOf(slip.at)].slips += 1;
  return held.map((part, i) => {
    const { notes, hits, misses, accuracy, bias } = measure(part.rows, part.slips);
    return { from: bounds[i], to: i + 1 < count ? bounds[i + 1] : end, notes, hits, misses, accuracy, bias };
  });
}

function curveOf(rows) {
  if (!rows.length) return [];
  const first = rows[0].note.time;
  const span = Math.max(rows[rows.length - 1].note.time - first, 1e-6);
  const buckets = Array.from({ length: BUCKETS }, () => []);
  for (const row of rows) buckets[Math.min(BUCKETS - 1, Math.floor(((row.note.time - first) / span) * BUCKETS))].push(row);
  const curve = [];
  buckets.forEach((bucket, i) => {
    if (bucket.length) curve.push({ time: first + ((i + 0.5) / BUCKETS) * span, accuracy: measure(bucket).accuracy });
  });
  return curve;
}

// The combo as it grew and broke: regular points, plus both sides of every break.
function comboOf(events, total) {
  const score = new Score(Math.max(total, 1));
  const points = [];
  let sampled = -Infinity;
  let last = 0;
  let span = 0;
  for (const event of events) span = Math.max(span, event.at ?? event.note?.time ?? 0);
  for (const event of events) {
    const before = score.combo;
    score.apply(event);
    last = Math.max(last, event.at ?? event.note?.time ?? 0);
    if (before > 0 && score.combo === 0) {
      points.push({ time: last, combo: before }, { time: last, combo: 0 });
      sampled = last;
    } else if (last - sampled >= span / BUCKETS) {
      points.push({ time: last, combo: score.combo });
      sampled = last;
    }
  }
  if (events.length) points.push({ time: last, combo: score.combo });
  return { points, max: score.maxCombo };
}

function advise({ whole, hands, sections, hardest, stamina, lanes, slips }, windows) {
  const advice = [];
  const ms = (seconds) => Math.round(Math.abs(seconds) * 1000);
  const side = (seconds) => (seconds < 0 ? 'early' : 'late');
  // A lean counts when it is large enough to matter and too large to be chance.
  const leans = (part, least) => part.hits >= least && Math.abs(part.bias) >= 0.012 && Math.abs(part.bias) > (3 * part.spread) / Math.sqrt(part.hits);
  const { left, right } = hands;
  const one = [['left', left, right], ['right', right, left]].find(([, hand, other]) => other.hits >= 25 && leans(hand, 25)
    && Math.abs(other.bias) < 0.008 && Math.abs(hand.bias - other.bias) >= 0.012);
  if (one) {
    const [name, hand] = one;
    advice.push({ kind: 'timing', ms: Math.round(hand.bias * 1000), text: `you play about ${ms(hand.bias)} ms ${side(hand.bias)} in the ${name} hand` });
  } else if (leans(whole, 30)) {
    advice.push({ kind: 'timing', ms: Math.round(whole.bias * 1000), text: `you play about ${ms(whole.bias)} ms ${side(whole.bias)}` });
  }
  const worst = hardest === null ? null : sections[hardest];
  if (worst && worst.misses >= 3 && worst.accuracy <= whole.accuracy - 0.08) {
    advice.push({ kind: 'section', section: hardest, text: `part ${hardest + 1} of ${sections.length} is where it slips most` });
  }
  if (stamina && stamina.first - stamina.last >= 0.06) {
    advice.push({ kind: 'stamina', text: `your accuracy drops about ${Math.round((stamina.first - stamina.last) * 100)} points by the last third` });
  }
  let weak = -1;
  lanes.forEach((lane, i) => {
    if (lane.notes >= 20 && lane.misses >= 3 && lane.accuracy <= whole.accuracy - 0.08 && (weak < 0 || lane.accuracy < lanes[weak].accuracy)) weak = i;
  });
  if (weak >= 0) advice.push({ kind: 'lane', lane: weak, text: `${LANE_NAMES[weak]} is your weakest, at ${Math.round(lanes[weak].accuracy * 100)}%` });
  if (slips >= 5 && slips >= whole.notes * 0.03) advice.push({ kind: 'slips', text: `${slips} presses went to the wrong key while a note was due` });
  if (whole.hits >= 40 && whole.spread >= windows.perfect * 1.2) {
    advice.push({ kind: 'spread', ms: ms(whole.spread), text: `your timing varies by about ${ms(whole.spread)} ms from note to note` });
  }
  if (whole.hits >= 40 && !whole.misses && !slips && whole.spread <= windows.perfect * 0.6) {
    advice.push({ kind: 'steady', ms: ms(whole.spread), text: `every note taken, and your timing varied by only ${ms(whole.spread)} ms` });
  }
  return advice.slice(0, 3);
}

export function analyse(events, notes, song, { windows = WINDOWS } = {}) {
  const { rows, slips } = gather(events);
  rows.sort((a, b) => a.note.time - b.note.time);
  const whole = measure(rows, slips.length);
  const group = (test) => measure(rows.filter((r) => test(r.note.lane)), slips.filter((s) => test(s.lane)).length);
  const lanes = [0, 1, 2, 3].map((i) => group((lane) => lane === i));
  const hands = { left: group((lane) => lane < 2), right: group((lane) => lane >= 2) };

  const reach = Math.ceil(windows.good / STEP - 1e-9);
  const bins = new Array(reach * 2).fill(0);
  let early = 0;
  let late = 0;
  for (const { delta } of rows) {
    if (delta === null) continue;
    bins[Math.min(Math.max(Math.floor(delta / STEP) + reach, 0), reach * 2 - 1)] += 1;
    if (delta < 0) early += 1;
    else if (delta > 0) late += 1;
  }

  const sections = sectionsOf(rows, slips, song);
  let hardest = null;
  sections.forEach((section, i) => {
    if (section.notes >= 12 && (hardest === null || section.accuracy < sections[hardest].accuracy)) hardest = i;
  });

  let stamina = null;
  if (rows.length >= 60) {
    const first = rows[0].note.time;
    const third = (rows[rows.length - 1].note.time - first) / 3;
    const opening = rows.filter((r) => r.note.time <= first + third);
    const closing = rows.filter((r) => r.note.time >= first + third * 2);
    if (opening.length >= 20 && closing.length >= 20) stamina = { first: measure(opening).accuracy, last: measure(closing).accuracy };
  }

  const combo = comboOf(events, notes.length);
  const result = {
    ...whole,
    slips: slips.length,
    maxCombo: combo.max,
    early,
    late,
    histogram: { step: STEP, from: -reach * STEP, bins },
    lanes,
    hands,
    sections,
    hardest,
    stamina,
    curve: curveOf(rows),
    combo: combo.points,
  };
  result.advice = advise({ whole, hands, sections, hardest, stamina, lanes, slips: slips.length }, windows);
  return result;
}

const change = (a, b) => (a === null || b === null ? null : a - b);

// What moved from performance `b` to performance `a`: each figure is a minus b.
export function compare(a, b) {
  const alike = a.sections.length === b.sections.length && a.sections.every((s, i) => Math.abs(s.from - b.sections[i].from) < 0.5);
  const sections = alike ? a.sections.map((s, i) => change(s.accuracy, b.sections[i].accuracy)) : [];
  let better = null;
  let worse = null;
  sections.forEach((value, i) => {
    if (value > 0 && (better === null || value > sections[better])) better = i;
    if (value < 0 && (worse === null || value < sections[worse])) worse = i;
  });
  return {
    accuracy: change(a.accuracy, b.accuracy),
    bias: a.bias - b.bias,
    spread: a.spread - b.spread,
    misses: a.misses - b.misses,
    slips: a.slips - b.slips,
    maxCombo: a.maxCombo - b.maxCombo,
    lanes: a.lanes.map((lane, i) => change(lane.accuracy, b.lanes[i].accuracy)),
    sections,
    better,
    worse,
  };
}
