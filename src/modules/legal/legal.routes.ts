import { Router } from 'express';
import { z } from 'zod';

import { env } from '../../config/env.js';
import { getLegalDocument, type LegalDocument } from './documents.js';

const slugSchema = z.enum(['privacy', 'terms', 'delete-account']);

/** For the app: the documents as data, readable before signing in. */
export const legalApiRouter = Router();

/** How to reach whoever runs the app, for the Help page. */
legalApiRouter.get('/contact', (_request, response) => {
  response.status(200).json({ data: { operatorName: env.OPERATOR_NAME, supportEmail: env.SUPPORT_EMAIL ?? null } });
});

legalApiRouter.get('/:slug', (request, response) => {
  const slug = slugSchema.parse(request.params.slug);
  response.status(200).json({ data: getLegalDocument(slug) });
});

/** For the web, such as the store listings: the same documents as pages. */
export const legalPagesRouter = Router();

legalPagesRouter.get('/legal/:slug', (request, response) => {
  const parsed = slugSchema.safeParse(request.params.slug);
  if (!parsed.success) {
    response.status(404).type('html').send(page('Not found', '<p>This page does not exist.</p>'));
    return;
  }
  const document = getLegalDocument(parsed.data);
  response
    .status(200)
    .setHeader('content-security-policy', "default-src 'none'; style-src 'unsafe-inline'")
    .type('html')
    .send(page(document.title, render(document)));
});

function render({ title, updatedOn, summary, sections }: LegalDocument) {
  const body = sections.map(({ heading, paragraphs, bullets }) => `
    <h2>${escapeHtml(heading)}</h2>
    ${paragraphs.map((text) => `<p>${escapeHtml(text)}</p>`).join('')}
    ${bullets ? `<ul>${bullets.map((text) => `<li>${escapeHtml(text)}</li>`).join('')}</ul>` : ''}`).join('');
  return `<h1>${escapeHtml(title)}</h1><p class="muted">Last updated ${escapeHtml(new Date(`${updatedOn}T12:00:00Z`).toLocaleDateString('en-NG', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }))}</p><p class="lead">${escapeHtml(summary)}</p>${body}`;
}

function page(title: string, body: string) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)} · Wealth Journal</title>
<style>
  body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;background:#F6F4F1;color:#040039;line-height:1.6}
  main{max-width:720px;margin:0 auto;padding:32px 20px 64px}
  h1{font-size:32px;line-height:1.2;margin:0 0 4px}h2{font-size:20px;margin:32px 0 8px}
  .muted{color:#696779;margin-top:0}.lead{font-size:18px}
  @media (prefers-color-scheme: dark){body{background:#040039;color:#F8F7FF}.muted{color:#B7B5D4}}
</style></head><body><main>${body}</main></body></html>`;
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);
}
