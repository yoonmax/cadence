// Every cosmetic choice in the game: what it is called and, for a few, what earns it.
// Nothing here affects judging. Anything can be tried in the studio before it is earned.

const item = (id, name, line, earn = null) => ({ id, name, line, earn });

export const ENVIRONMENTS = [
  item('original', 'original', 'midnight, and two slow fields of light'),
  item('reverie', 'reverie', 'ribbons of silk turning in soft light'),
  item('nebula', 'nebula', 'clouds of starlight, slowly falling inward'),
  item('undercurrent', 'undercurrent', 'light through deep water'),
  item('aurora', 'aurora', 'curtains of colour over a cold horizon'),
  item('euphoria', 'euphoria', 'sunlight above the clouds'),
  item('bloom', 'bloom', 'petals on a quiet wind'),
  item('afterhours', 'afterhours', 'a city in the rain'),
  item('monochrome', 'monochrome', 'ink, paper and mathematics'),
  item('mercury', 'mercury', 'metal that has not decided its shape'),
  item('hyperspace', 'hyperspace', 'a corridor without an end', { kind: 'songs', count: 3 }),
  item('prism', 'prism', 'glass that takes light apart', { kind: 'combo', count: 100 }),
  item('singularity', 'singularity', 'ten thousand points finding a form', { kind: 'rank', rank: 'A', count: 3 }),
  item('event-horizon', 'event horizon', 'the last light before the dark', { kind: 'full', count: 1 }),
];

export const KEYS = [
  item('frosted', 'frosted glass', 'the original'),
  item('crystal', 'crystal', 'clear, cut and bright at the edges'),
  item('liquid', 'liquid glass', 'bends whatever lies behind it'),
  item('porcelain', 'porcelain', 'glazed white over a warm body'),
  item('matte', 'soft matte', 'quiet, without a highlight'),
  item('outline', 'outline', 'one thin line'),
  item('obsidian', 'obsidian', 'black volcanic glass'),
  item('chrome', 'chrome', 'reflects the world around it', { kind: 'songs', count: 5 }),
  item('holographic', 'holographic', 'colour that depends on where you stand', { kind: 'combo', count: 200 }),
  item('neon', 'neon', 'a bent glass tube, lit', { kind: 'rank', rank: 'S', count: 1 }),
];

export const NOTES = [
  item('rings', 'light rings', 'the original'),
  item('orbs', 'glass orbs', 'small round lenses'),
  item('comets', 'comets', 'a bright head and a long tail'),
  item('diamonds', 'diamonds', 'cut stones'),
  item('crystals', 'crystals', 'tall faceted shards'),
  item('capsules', 'capsules', 'plain and wide'),
  item('embers', 'embers', 'soft glowing particles'),
  item('outlines', 'outlines', 'thin and illuminated'),
];

export const HITS = [
  item('light', 'light', 'the original'),
  item('ripples', 'liquid ripples', 'a drop on still water'),
  item('rings', 'expanding rings', 'clean circles of light'),
  item('dust', 'fine dust', 'a breath of particles'),
  item('resonance', 'resonance', 'a standing wave on the string'),
  item('absorb', 'absorption', 'light drawn into the key'),
  item('gravity', 'gravity pulse', 'space gives way for a moment'),
  item('deform', 'deformation', 'the surface swells and settles'),
  item('shatter', 'crystalline', 'a clean break', { kind: 'combo', count: 50 }),
  item('comet', 'comet trails', 'sparks that leave a line', { kind: 'songs', count: 2 }),
  item('chroma', 'chromatic burst', 'white light, separated', { kind: 'rank', rank: 'A', count: 1 }),
];

export const LANES = [
  item('strings', 'strings', 'the original'),
  item('beams', 'beams', 'soft columns of light'),
  item('rails', 'rails', 'two fine edges to each lane'),
  item('dots', 'points', 'a row of small lights'),
  item('bare', 'bare', 'only the targets'),
];

export const TRAILS = [
  item('ribbon', 'ribbon', 'the original'),
  item('beam', 'beam', 'a solid bar of light'),
  item('thread', 'thread', 'one line between two points'),
  item('silk', 'silk', 'many strands moving together'),
];

export const PALETTES = [
  { id: 'song', name: 'from the song', colors: null },
  { id: 'frost', name: 'frost', colors: ['#B8D4F5', '#C8B8EF'] },
  { id: 'dusk', name: 'dusk', colors: ['#F2B8A0', '#A79BE0'] },
  { id: 'lagoon', name: 'lagoon', colors: ['#8FDCD0', '#86B4F0'] },
  { id: 'rose', name: 'rose', colors: ['#F3B4C6', '#E8CFA8'] },
  { id: 'moss', name: 'moss', colors: ['#BFD9A0', '#8FC4B4'] },
  { id: 'ember', name: 'ember', colors: ['#F4A87C', '#D982A0'] },
  { id: 'ink', name: 'ink', colors: ['#DDE3EC', '#98A3B5'] },
];

// Lane colors carry meaning, so they belong to gameplay settings rather than to the look.
export const LANE_COLORS = {
  cadence: { name: 'cadence', colors: ['#8FB6FF', '#7FDCC0', '#F6CC86', '#F49DBD'] },
  contrast: { name: 'high contrast', colors: ['#4FA3FF', '#F7F7F7', '#FFD23F', '#FF7A3D'] },
  redgreen: { name: 'red-green safe', colors: ['#5AA9FF', '#C9E4FF', '#FFE08A', '#F28E2B'] },
  blueyellow: { name: 'blue-yellow safe', colors: ['#45D0C1', '#D8F3EF', '#FF9DB0', '#E0455E'] },
};

export const COSMETICS = { env: ENVIRONMENTS, keys: KEYS, notes: NOTES, hits: HITS, lanes: LANES, trail: TRAILS };

export const DEFAULT_LOOK = {
  env: 'reverie',
  adaptive: true,      // each piece brings the environment paired with it
  shuffle: false,
  cinematic: true,
  intensity: 1,
  brightness: 1,
  motion: 1,
  react: 1,
  density: 1,
  palette: 'song',
  lanes: 'strings',
  notes: 'rings',
  keys: 'frosted',
  hits: 'light',
  trail: 'ribbon',
};

// cadence. exactly as it first looked.
export const ORIGINAL_LOOK = { ...DEFAULT_LOOK, env: 'original', adaptive: false, cinematic: false };

const PAIRS = {
  reverie: 'liebestraum nocturne fantaisie-impromptu arabesque-no-1 waltz-c-sharp-minor stardust canon-in-d',
  nebula: 'dreams-pt-2 clair-de-lune nocturne-c-sharp-minor ballade-no-1 moonlight',
  undercurrent: 'raindrop-prelude blue-danube swan-lake feel-good',
  aurora: 'winter carol-of-the-bells fearless-pt-2 amazing-grace pathetique-third',
  euphoria: 'ode-to-joy invincible danny-boy prelude-in-c auld-lang-syne',
  bloom: 'fur-elise greensleeves daisy-bell gymnopedie eine-kleine-nachtmusik firefly',
  afterhours: 'cradles mack-the-knife i-got-rhythm aint-she-sweet la-cumparsita entertainer maple-leaf-rag',
  monochrome: 'toccata-in-d-minor black-keys-etude turkish-march beethoven-fifth',
  mercury: 'stronger rachmaninoff-c-sharp-minor mountain-king',
  hyperspace: 'on-and-on william-tell flight-of-the-bumblebee can-can korobeiniki',
  prism: 'everything la-campanella hungarian-rhapsody heroic-polonaise',
  singularity: 'revolutionary-etude summer-storm danse-macabre bella-ciao',
  'event-horizon': 'mortals moonlight-third lacrimosa rachmaninoff-g-minor',
};
const PAIRED = Object.fromEntries(Object.entries(PAIRS).flatMap(([env, songs]) => songs.split(' ').map((id) => [id, env])));

// The environment a piece brings with it. Imported music gets one from its own character.
export function pairedWith(song) {
  if (PAIRED[song.id]) return PAIRED[song.id];
  const quick = (song.bpm ?? 100) > 120;
  const order = quick ? ['hyperspace', 'prism', 'singularity', 'afterhours'] : ['reverie', 'nebula', 'aurora', 'undercurrent'];
  let sum = 0;
  for (const c of song.id) sum = (sum * 31 + c.charCodeAt(0)) >>> 0;
  return order[sum % order.length];
}

export const find = (kind, id) => COSMETICS[kind].find((x) => x.id === id) ?? COSMETICS[kind][0];

// Repairs a saved look: unknown names fall back, numbers stay in range.
export function cleanLook(saved = {}) {
  const look = { ...DEFAULT_LOOK };
  for (const kind of Object.keys(COSMETICS)) if (COSMETICS[kind].some((x) => x.id === saved[kind])) look[kind] = saved[kind];
  if (PALETTES.some((p) => p.id === saved.palette)) look.palette = saved.palette;
  for (const name of ['adaptive', 'shuffle', 'cinematic']) if (typeof saved[name] === 'boolean') look[name] = saved[name];
  const ranges = { intensity: [0, 1], brightness: [0.4, 1.4], motion: [0, 1.6], react: [0, 1], density: [0, 1.5] };
  for (const [name, [low, high]] of Object.entries(ranges)) if (Number.isFinite(saved[name])) look[name] = Math.min(high, Math.max(low, saved[name]));
  return look;
}
