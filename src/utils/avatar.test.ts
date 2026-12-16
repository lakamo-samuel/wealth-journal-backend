import { expect, it } from 'vitest';

import { avatarOf } from './avatar.js';

it('keeps a chosen avatar or photo', () => {
  expect(avatarOf('2b1c0e9a-0000-4000-8000-000000000000', 'avatar-5')).toBe('avatar-5');
});

it('gives everyone else the same default every time, spread across all avatars', () => {
  const id = '2b1c0e9a-1111-4000-8000-000000000000';
  expect(avatarOf(id, null)).toBe(avatarOf(id, null));
  const defaults = new Set(Array.from({ length: 200 }, () => avatarOf(crypto.randomUUID(), null)));
  expect([...defaults].sort()).toEqual(Array.from({ length: 8 }, (_, index) => `avatar-${index + 1}`));
});
