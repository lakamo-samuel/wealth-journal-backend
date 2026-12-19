import { Router } from 'express';

import { createRateLimiter } from '../../utils/rate-limiter.js';
import { joinWaitlistSchema } from './waitlist.schemas.js';
import { joinWaitlist } from './waitlist.service.js';

/**
 * The website's waitlist. Anyone may join, so the answer is the same whether or not the address was already listed:
 * it never reveals who has signed up. The limit is generous because many people share one mobile network address.
 */
export const waitlistRouter = Router();

waitlistRouter.post('/', createRateLimiter(15, 20), async (request, response) => {
  const { email, company } = joinWaitlistSchema.parse(request.body);
  if (!company) await joinWaitlist(email);
  response.status(202).json({ data: { status: 'joined' } });
});
