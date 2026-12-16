import { expect, it } from 'vitest';

import { countWeeklyStreak } from './challenges.service.js';

// Wednesday 16 December 2026; its week began on Monday 14 December.
const now = new Date('2026-12-16T12:00:00Z');
const day = (isoDate: string) => new Date(`${isoDate}T09:00:00Z`);

it('counts the weeks in a row with something recorded', () => {
  expect(countWeeklyStreak([day('2026-12-15'), day('2026-12-08'), day('2026-12-01'), day('2026-11-17')], now)).toBe(3);
});

it('keeps a streak alive until a whole week is missed', () => {
  expect(countWeeklyStreak([day('2026-12-10'), day('2026-12-03')], now)).toBe(2);
  expect(countWeeklyStreak([day('2026-12-03')], now)).toBe(0);
  expect(countWeeklyStreak([], now)).toBe(0);
});

it('treats Sunday and the following Monday as different weeks', () => {
  expect(countWeeklyStreak([day('2026-12-14'), day('2026-12-13')], now)).toBe(2);
});
