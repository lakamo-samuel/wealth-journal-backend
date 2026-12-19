import { randomUUID } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import { sql } from '../src/database/index.js';
import { request, useApi } from './helpers.js';

useApi();

const listed = async (email: string) => (await sql`select count(*)::int as count from waitlist_signups where email = ${email}`)[0].count;

describe('the waitlist', () => {
  it('lists an address once, however often and however it is typed', async () => {
    const email = `ada.${randomUUID()}@example.com`;
    const first = await request('POST', '/waitlist', { email });
    expect(first.status).toBe(202);
    expect(first.data).toEqual({ status: 'joined' });

    // Joining again gives the same answer, so the form never reveals who is already listed.
    const again = await request('POST', '/waitlist', { email: `  ${email.toUpperCase()} ` });
    expect(again.status).toBe(202);
    expect(await listed(email)).toBe(1);
  });

  it('turns away what is not an email address', async () => {
    expect((await request('POST', '/waitlist', { email: 'not an email' })).status).toBe(400);
    expect((await request('POST', '/waitlist', {})).status).toBe(400);
  });

  it('thanks bots that fill in the hidden field without listing them', async () => {
    const email = `bot.${randomUUID()}@example.com`;
    expect((await request('POST', '/waitlist', { email, company: 'Spam Inc' })).status).toBe(202);
    expect(await listed(email)).toBe(0);
  });
});
