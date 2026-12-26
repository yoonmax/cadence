// What each way of playing changes. A mode that alters difficulty or judging keeps its own
// scores; practice and anything that plays by itself never produce one.
//
// category: where a result is kept, or null for nowhere
// windows: multiplies the judging windows    health: mistakes can end the run
// layout: 'lanes' or 'circle'                calm: no verdicts, no combo, no numbers

const mode = (id, name, line, rules = {}) => ({
  id, name, line, category: null, windows: 1, health: false, layout: 'lanes', calm: false, auto: false, ghost: false, run: null, ...rules,
});

export const MODES = [
  mode('standard', 'standard', 'play the piece for a score', { category: 'standard' }),
  mode('flow', 'flow', 'no score, no ranks, only the music', { calm: true }),
  mode('precision', 'precision', 'half the room for error', { category: 'precision', windows: 0.5 }),
  mode('practice', 'practice', 'loop a section, as slowly as you like'),
  mode('ghost', 'ghost', 'race your own best performance', { category: 'standard', ghost: true }),
  mode('survival', 'survival', 'mistakes drain the light', { category: 'survival', health: true }),
  mode('marathon', 'marathon', 'a set of pieces without a break', { run: 'marathon' }),
  mode('zen', 'zen', 'it plays itself. join in when you like', { calm: true, auto: true }),
  mode('endless', 'endless', 'one piece after another until you stop', { run: 'endless' }),
  mode('pulse', 'pulse', 'notes leave the centre for a circle of targets', { category: 'pulse', layout: 'circle' }),
];

export const modeFor = (id) => MODES.find((m) => m.id === id) ?? MODES[0];

// Bumped whenever judging or scoring changes, so old replays are never quietly misread.
export const RULES = 1;
