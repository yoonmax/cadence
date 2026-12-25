import { expect, it } from 'vitest';
import { clockTime } from '../../src/ui/dom.js';

it('carries rounded seconds into the minutes', () => {
  expect([59.4, 59.6, 119.9, 125].map(clockTime)).toEqual(['0:59', '1:00', '2:00', '2:05']);
});
