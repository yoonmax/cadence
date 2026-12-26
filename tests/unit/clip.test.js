import { expect, it } from 'vitest';
import { bestMoment } from '../../src/clip.js';

const hit = (time, grade = 'perfect') => ({ type: 'hit', grade, note: { time } });

it('films the stretch with the most perfect touches', () => {
  const events = [hit(3), hit(8), ...Array.from({ length: 20 }, (_, i) => hit(40 + i * 0.5)), hit(90, 'good')];
  const { from, seconds } = bestMoment(events, 120);
  expect(from).toBeLessThan(40);
  expect(from + seconds).toBeGreaterThan(49.5);
});

it('stays inside short and empty performances', () => {
  expect(bestMoment([], 60)).toEqual({ from: 0, seconds: 15 });
  expect(bestMoment([hit(58)], 60).from).toBe(45);
  expect(bestMoment([hit(2)], 9)).toEqual({ from: 0, seconds: 9 });
});
