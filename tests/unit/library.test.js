import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CURATED, fold, listSongs, matchesQuery, nextFor } from '../../src/ui/library.js';

const { songs } = JSON.parse(readFileSync('public/audio/library.json'));
const byId = (id) => songs.find((s) => s.id === id);
const ids = (groups) => groups.flatMap((g) => g.songs.map((s) => s.id));

describe('search', () => {
  it('forgives accents, case and punctuation', () => {
    expect(fold('Für Élise, C♯ & more')).toBe('fur elise c sharp and more');
    expect(matchesQuery(byId('fur-elise'), 'FUR elise')).toBe(true);
    expect(matchesQuery(byId('fur-elise'), 'furelise')).toBe(true);
    expect(matchesQuery(byId('gymnopedie'), 'gymnopedie satie')).toBe(true);
    expect(matchesQuery(byId('on-and-on'), 'on & on')).toBe(true);
    expect(matchesQuery(byId('nocturne-c-sharp-minor'), 'c sharp')).toBe(true);
  });

  it('looks at composer, artist and work', () => {
    expect(ids(listSongs(songs, { query: 'beethoven' }))).toContain('moonlight');
    expect(ids(listSongs(songs, { query: 'daniel levi' }))).toContain('on-and-on');
    expect(ids(listSongs(songs, { query: 'symphony no 9' }))).toContain('ode-to-joy');
    expect(listSongs(songs, { query: 'zzzz' })).toEqual([]);
  });
});

describe('the list', () => {
  it('keeps every piece on its shelf by default', () => {
    const groups = listSongs(songs);
    expect(groups.map((g) => g.heading)).toEqual(['ncs releases', 'popular songs', 'piano classics']);
    expect(ids(groups)).toHaveLength(songs.length);
  });

  it('sorts by title, difficulty, length and best', () => {
    const title = ids(listSongs(songs, { sort: 'title' })).map((id) => byId(id).title);
    expect(title).toEqual([...title].sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' })));
    const stars = ids(listSongs(songs, { sort: 'difficulty', level: 'hard' })).map((id) => byId(id).stars.hard);
    expect(stars).toEqual([...stars].sort((a, b) => a - b));
    const long = ids(listSongs(songs, { sort: 'length' })).map((id) => byId(id).duration);
    expect(long).toEqual([...long].sort((a, b) => a - b));
    const best = listSongs(songs, { sort: 'best', score: (s) => ({ winter: 9, moonlight: 12 })[s.id] ?? null });
    expect(ids(best).slice(0, 2)).toEqual(['moonlight', 'winter']);
  });

  it('filters by favourite, recent, unfinished and playlist', () => {
    expect(ids(listSongs(songs, { filter: 'favourites', favorites: ['winter'] }))).toEqual(['winter']);
    expect(ids(listSongs(songs, { filter: 'recent', recent: [{ song: 'winter' }, { song: 'gone' }, { song: 'cradles' }] }))).toEqual(['winter', 'cradles']);
    expect(ids(listSongs(songs, { filter: 'unfinished', done: (s) => s.id !== 'winter' }))).toEqual(['winter']);
    const own = [{ id: 'own-1', name: 'cold', songs: ['winter', 'moonlight'] }];
    expect(ids(listSongs(songs, { filter: 'list:own-1', playlists: own }))).toEqual(['winter', 'moonlight']);
    expect(listSongs(songs, { filter: 'list:missing' })).toEqual([]);
    expect(listSongs(songs, { filter: 'yours' })).toEqual([]);
  });

  it('has curated playlists made only of real pieces', () => {
    for (const playlist of CURATED) for (const id of playlist.songs) expect(byId(id), `${playlist.id}: ${id}`).toBeTruthy();
  });
});

describe('next for you', () => {
  const from = (results) => (song, level) => results[`${song.id} ${level}`] ?? null;

  it('starts gently when nothing has been played', () => {
    const next = nextFor(songs);
    expect(next.level).toBe('easy');
    expect(next.song.stars.easy).toBe(Math.min(...songs.map((s) => s.stars.easy)));
  });

  it('points at a rank that is within reach', () => {
    const next = nextFor(songs, { result: from({ 'winter normal': { rank: 'B', accuracy: 0.866 } }), recent: [{ song: 'winter', level: 'normal' }] });
    expect([next.song.id, next.level]).toEqual(['winter', 'normal']);
    expect(next.reason).toBe('1.4 points of accuracy from rank A');
  });

  it('moves up a level once a piece is played well', () => {
    const next = nextFor(songs, { result: from({ 'winter easy': { rank: 'S', accuracy: 0.99 } }), recent: [{ song: 'winter', level: 'easy' }] });
    expect([next.song.id, next.level]).toEqual(['winter', 'normal']);
  });

  it('otherwise offers something new at a comfortable difficulty', () => {
    const next = nextFor(songs, { result: from({ 'winter normal': { rank: 'C', accuracy: 0.4 } }), recent: [{ song: 'winter', level: 'normal' }] });
    expect(next.song.id).not.toBe('winter');
    expect(next.level).toBe('normal');
    expect(Math.abs(next.song.stars.normal - byId('winter').stars.normal)).toBeLessThanOrEqual(1);
  });
});
