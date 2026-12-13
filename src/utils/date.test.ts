import { expect, it } from 'vitest';

import { latestCalendarDate } from './date.js';

it('is already tomorrow in UTC once the first time zone reaches midnight', () => {
  expect(latestCalendarDate(new Date('2026-12-13T09:59:59Z'))).toBe('2026-12-13');
  expect(latestCalendarDate(new Date('2026-12-13T10:00:00Z'))).toBe('2026-12-14');
});
