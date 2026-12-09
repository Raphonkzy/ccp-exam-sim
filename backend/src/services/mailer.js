// backend/src/services/mailer.js
import nodemailer from 'nodemailer';

let transporter = null;

function isConfigured() {
  return Boolean(process.env.SMTP_HOST);
}

function getTransporter() {
  if (!transporter) {
    const port = Number(process.env.SMTP_PORT) || 587;
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465,
      auth: process.env.SMTP_USER
        ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
        : undefined,
    });
  }
  return transporter;
}

/**
 * Sends a password reset email. Returns true if sent, false if skipped
 * (SMTP not configured). Throws if sending fails.
 */
export async function sendResetEmail(to, token) {
  if (!isConfigured()) {
    console.warn('[mailer] SMTP not configured (SMTP_HOST missing); reset email not sent.');
    return false;
  }
  const base = (process.env.FRONTEND_URL || '').replace(/\/+$/, '');
  const link = base ? `${base}/?reset_token=${encodeURIComponent(token)}` : null;
  const from = process.env.SMTP_FROM || process.env.SMTP_USER;

  const lines = ['A password reset was requested for your account.', ''];
  if (link) lines.push(`Reset link: ${link}`, '');
  lines.push(`Reset token: ${token}`, '', 'This token expires in 1 hour. If you did not request this, ignore this email.');

  await getTransporter().sendMail({
    from,
    to,
    subject: 'Password reset',
    text: lines.join('\n'),
  });
  return true;
}
