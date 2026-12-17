import { expect, it } from 'vitest';

import { apiOrigin, request, useApi } from './helpers.js';

useApi();

it('serves each document to the app without signing in', async () => {
  for (const slug of ['privacy', 'terms', 'delete-account']) {
    const { status, data } = await request('GET', `/legal/${slug}`);
    expect(status).toBe(200);
    expect(data).toMatchObject({ slug, title: expect.any(String), sections: expect.any(Array) });
  }
  expect((await request('GET', '/legal/cookies')).status).toBe(400);
  expect((await request('GET', '/legal/contact')).data).toMatchObject({ operatorName: expect.any(String) });
});

it('serves the same documents as web pages', async () => {
  const page = await fetch(`${apiOrigin()}/legal/privacy`);
  expect(page.status).toBe(200);
  expect(await page.text()).toContain('Privacy Policy');
  expect((await fetch(`${apiOrigin()}/legal/nothing`)).status).toBe(404);
});
