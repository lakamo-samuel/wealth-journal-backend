import { Router } from 'express';
import { and, eq } from 'drizzle-orm';

import { db } from '../../database/index.js';
import { challenges } from '../../database/schema/challenges.js';
import { createRateLimiter } from '../../utils/rate-limiter.js';
import { inviteCodeSchema } from './challenges.schemas.js';

/**
 * The web page an invite link opens, for friends who may not have the app yet.
 * It shows only the challenge's name, goal and end date, which the person sharing the link chose to share.
 */
export const invitePageRouter = Router();

invitePageRouter.get('/join/:code', createRateLimiter(15, 60), async (request, response) => {
  const parsed = inviteCodeSchema.safeParse(request.params.code);
  const [challenge] = parsed.success
    ? await db.select().from(challenges).where(and(eq(challenges.inviteCode, parsed.data), eq(challenges.isPublic, false))).limit(1)
    : [];

  response
    .status(challenge ? 200 : 404)
    .setHeader('content-security-policy', "default-src 'none'; style-src 'unsafe-inline'; img-src data:")
    .type('html')
    .send(challenge ? invitePage({ code: challenge.inviteCode, title: challenge.title, measure: challenge.measure, goal: formatMoney(challenge.targetAmount, challenge.currency), endsOn: challenge.endsOn }) : missingPage());
});

function invitePage({ code, title, measure, goal, endsOn }: { code: string; title: string; measure: 'growth' | 'reach'; goal: string; endsOn: string }) {
  const appLink = `wealthjournal://challenges/join?code=${code}`;
  return layout(`
    <p class="eyebrow">You’ve been challenged</p>
    <h1>${escapeHtml(title)}</h1>
    <p>${measure === 'growth' ? 'Race to grow your net worth by' : 'Race to a net worth of'} <strong>${escapeHtml(goal)}</strong>. The first to get there wins.</p>
    <p class="muted">Ends ${escapeHtml(formatDate(endsOn))}. Nobody sees anyone else’s figures, only who reaches the goal.</p>
    <a class="button" href="${appLink}">Open in Wealth Journal</a>
    <div class="code"><span class="muted">Or enter this code in the app</span><strong>${code}</strong></div>
    <p class="muted small">Don’t have the app yet? It’s coming soon to Google Play.</p>`);
}

function missingPage() {
  return layout('<h1>Challenge not found</h1><p class="muted">This invite link is not valid. Ask your friend to share it again.</p>');
}

function layout(body: string) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title>Wealth Journal challenge</title>
<style>
  body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;background:#040039;color:#F8F7FF;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:24px;box-sizing:border-box}
  main{max-width:420px;width:100%;background:#111044;border:1px solid #302E68;border-radius:28px;padding:28px}
  .eyebrow{color:#52D273;font-weight:600;margin:0 0 8px}
  h1{margin:0 0 12px;font-size:28px;line-height:1.2}
  p{line-height:1.5}.muted{color:#B7B5D4}.small{font-size:14px}
  .button{display:block;text-align:center;background:#F45900;color:#fff;text-decoration:none;font-weight:700;padding:16px;border-radius:999px;margin:24px 0 16px}
  .code{display:flex;flex-direction:column;align-items:center;gap:6px;padding:16px;border-radius:20px;background:#1B1A55}
  .code strong{font-size:28px;letter-spacing:6px}
</style></head><body><main>${body}</main></body></html>`;
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);
}

function formatMoney(amount: string, currency: string) {
  return new Intl.NumberFormat('en-NG', { style: 'currency', currency, maximumFractionDigits: 0 }).format(Number(amount));
}

function formatDate(isoDate: string) {
  return new Date(`${isoDate}T12:00:00Z`).toLocaleDateString('en-NG', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}
