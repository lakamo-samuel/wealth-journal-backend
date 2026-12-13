import { env } from '../../config/env.js';

async function sendEmail(to: string, subject: string, text: string, html: string) {
  if (!env.RESEND_API_KEY || !env.EMAIL_FROM) {
    if (env.NODE_ENV === 'production') throw new Error('Email delivery is not configured');
    console.info(`[development email] To: ${to}\nSubject: ${subject}\n\n${text}`);
    return;
  }

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ from: env.EMAIL_FROM, to: [to], subject, text, html }),
  });

  if (!response.ok) throw new Error(`Email delivery failed with status ${response.status}`);
}

export function sendPasswordResetCode(to: string, code: string) {
  const text = `Your Wealth Journal password reset code is ${code}. It expires in 10 minutes. If you did not request this, you can ignore this email.`;
  const html = `<div style="font-family:Arial,sans-serif;color:#040039;max-width:520px;margin:0 auto;padding:32px"><h1 style="font-size:24px">Reset your password</h1><p>Use this code to reset your Wealth Journal password:</p><p style="font-size:30px;letter-spacing:8px;font-weight:700;color:#F45900">${code}</p><p>This code expires in 10 minutes. If you did not request this, you can ignore this email.</p></div>`;
  return sendEmail(to, 'Your Wealth Journal reset code', text, html);
}

export function sendPasswordChangedNotice(to: string) {
  const text = 'Your Wealth Journal password was changed. If you did not make this change, contact support immediately.';
  const html = '<div style="font-family:Arial,sans-serif;color:#040039;max-width:520px;margin:0 auto;padding:32px"><h1 style="font-size:24px">Password changed</h1><p>Your Wealth Journal password was changed. If you did not make this change, contact support immediately.</p></div>';
  return sendEmail(to, 'Your Wealth Journal password was changed', text, html);
}
