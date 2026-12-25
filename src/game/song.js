// Unpacks the compact song files written by tools/build.py.

export const LEVELS = ['easy', 'normal', 'hard'];

export function unpackSong(data) {
  const melody = data.melody.map(([time, ring, midi, velocity, sample, gain]) => ({ time, ring, midi, velocity, sample, gain }));
  const charts = {};
  for (const [level, chart] of Object.entries(data.charts)) {
    charts[level] = {
      stars: chart.stars,
      notes: chart.notes.map(([time, lane, , duration, tones, chord, glide], index) => ({
        index, time, lane, duration, tones, chord, glide, partner: -1,
      })),
    };
    linkChords(charts[level].notes);
  }
  return { ...data, melody, charts };
}

function linkChords(notes) {
  const seen = new Map();
  for (const note of notes) {
    if (!note.chord) continue;
    const other = seen.get(note.chord);
    if (other !== undefined) {
      note.partner = other;
      notes[other].partner = note.index;
    }
    seen.set(note.chord, note.index);
  }
}
