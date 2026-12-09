// backend/src/routes/auth.js
import { Router } from 'express';
import { asyncHandler } from '../middleware/asyncHandler.js';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { query } from '../db/pool.js';
import { requireAuth } from '../middleware/auth.js';
import { sendResetEmail } from '../services/mailer.js';

const router = Router();
const SESSION_DAYS = 30;
// Valid bcrypt hash (cost 12) of a random string; equalises login timing for unknown users.
const DUMMY_HASH = bcrypt.hashSync(crypto.randomBytes(16).toString('hex'), 12);

// POST /api/auth/register
router.post('/register', asyncHandler(async (req, res) => {
  const { username, email, password } = req.body;
  if (!username || !email || !password) {
    return res.status(400).json({ error: 'Username, email, and password are required.' });
  }

  const normalizedUsername = username.trim().toLowerCase();
  const usernameRegex = /^[a-zA-Z0-9_-]{3,30}$/;
  if (!usernameRegex.test(normalizedUsername)) {
    return res.status(400).json({
      error: 'Username must be 3–30 characters and contain only letters, numbers, underscores, or hyphens.',
      code: 'INVALID_USERNAME'
    });
  }

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const normalizedEmail = email.trim().toLowerCase();
  if (!emailRegex.test(normalizedEmail)) {
    return res.status(400).json({ error: 'Please enter a valid email address.', code: 'INVALID_EMAIL' });
  }

  if (password.length < 8) {
    return res.status(400).json({ error: 'Password must be at least 8 characters.', code: 'WEAK_PASSWORD' });
  }

  try {
    const existing = await query(
      'SELECT username, email FROM users WHERE LOWER(username) = $1 OR LOWER(email) = $2',
      [normalizedUsername, normalizedEmail]
    );

    if (existing.rows.length > 0) {
      const match = existing.rows.find(r => r.username && r.username.toLowerCase() === normalizedUsername);
      if (match) {
        return res.status(409).json({ error: 'This username is already taken. Please choose another.', code: 'USERNAME_EXISTS' });
      }
      return res.status(409).json({ error: 'An account with this email already exists. Try signing in.', code: 'EMAIL_EXISTS' });
    }

    const hash = await bcrypt.hash(password, 12);
    const role = normalizedEmail === process.env.ADMIN_EMAIL?.toLowerCase()?.trim() ? 'admin' : 'user';
    const result = await query(
      'INSERT INTO users (username, email, password_hash, role) VALUES ($1, $2, $3, $4) RETURNING id, username, email, role',
      [normalizedUsername, normalizedEmail, hash, role]
    );
    res.status(201).json({ user: result.rows[0] });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'Username or email already exists.', code: 'ACCOUNT_EXISTS' });
    }
    console.error(err);
    if (err.code === 'ECONNREFUSED') return res.status(503).json({ error: 'Database service is currently unreachable.' });
    res.status(500).json({ error: 'Server error during registration.' });
  }
}));

// POST /api/auth/login
router.post('/login', asyncHandler(async (req, res) => {
  const rawIdentifier = req.body.identifier || req.body.email || req.body.username;
  const { password } = req.body;
  if (!rawIdentifier || !password) {
    return res.status(400).json({ error: 'Username or email, and password are required.' });
  }

  try {
    const identifier = rawIdentifier.trim().toLowerCase();
    const userResult = await query(
      'SELECT id, username, email, role, password_hash FROM users WHERE LOWER(email) = $1 OR LOWER(username) = $1',
      [identifier]
    );
    const user = userResult.rows[0];
    // Always run one bcrypt comparison so unknown users take similar time.
    const valid = await bcrypt.compare(String(password), user ? user.password_hash : DUMMY_HASH);
    if (!user || !valid) {
      return res.status(401).json({ error: 'Invalid credentials', code: 'INVALID_CREDENTIALS' });
    }

    // Create session token
    const token = crypto.randomBytes(48).toString('hex');
    const expiresAt = new Date(Date.now() + SESSION_DAYS * 86400 * 1000);
    await query(
      'INSERT INTO auth_sessions (user_id, token, expires_at) VALUES ($1, $2, $3)',
      [user.id, token, expiresAt]
    );

    const isSecure = process.env.COOKIE_SECURE === 'true' || req.secure || req.headers['x-forwarded-proto'] === 'https';
    res.cookie('session_token', token, {
      httpOnly: true,
      secure: isSecure,
      sameSite: 'lax',
      expires: expiresAt,
    });

    res.json({ user: { id: user.id, username: user.username, email: user.email, role: user.role } });
  } catch (err) {
    console.error(err);
    if (err.code === 'ECONNREFUSED') {
      return res.status(503).json({ error: 'Database service is currently unreachable.' });
    }
    res.status(500).json({ error: 'Server error during sign in.' });
  }
}));

// POST /api/auth/logout
router.post('/logout', requireAuth, asyncHandler(async (req, res) => {
  const token = req.cookies?.session_token;
  if (token) {
    await query('DELETE FROM auth_sessions WHERE token = $1', [token]);
  }
  res.clearCookie('session_token');
  res.json({ ok: true });
}));

// GET /api/auth/me
router.get('/me', (req, res) => {
  if (!req.user) return res.status(401).json({ user: null });
  res.json({ user: req.user });
});

// POST /api/auth/request-reset
// Token is emailed; it is only returned in the response in development or when EXPOSE_RESET_TOKEN=true
router.post('/request-reset', asyncHandler(async (req, res) => {
  const { email } = req.body;
  if (!email) return res.status(400).json({ error: 'Email required' });

  try {
    const userResult = await query(
      'SELECT id FROM users WHERE email = $1',
      [email.toLowerCase()]
    );
    if (userResult.rows.length === 0) {
      return res.json({ ok: true }); // no token, avoid enumeration
    }

    await query('DELETE FROM reset_tokens WHERE user_id = $1', [userResult.rows[0].id]);

    const token = crypto.randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour
    await query(
      'INSERT INTO reset_tokens (user_id, token, expires_at) VALUES ($1, $2, $3)',
      [userResult.rows[0].id, token, expiresAt]
    );

    try {
      await sendResetEmail(email.trim().toLowerCase(), token);
    } catch (mailErr) {
      console.error('[mailer] Failed to send reset email:', mailErr.message);
    }

    const exposeToken = process.env.NODE_ENV === 'development' || process.env.EXPOSE_RESET_TOKEN === 'true';
    res.json(exposeToken ? { ok: true, token } : { ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
}));

// POST /api/auth/reset-password
router.post('/reset-password', asyncHandler(async (req, res) => {
  const { token, password } = req.body;
  if (!token || !password) return res.status(400).json({ error: 'Token and password required' });
  if (password.length < 8) return res.status(400).json({ error: 'Password must be 8+ characters' });

  try {
    const tokenResult = await query(
      'SELECT user_id FROM reset_tokens WHERE token = $1 AND expires_at > now()',
      [token]
    );
    if (tokenResult.rows.length === 0) {
      return res.status(400).json({ error: 'Invalid or expired reset token' });
    }

    const userId = tokenResult.rows[0].user_id;
    const hash = await bcrypt.hash(password, 12);

    await query('UPDATE users SET password_hash = $1 WHERE id = $2', [hash, userId]);
    await query('DELETE FROM reset_tokens WHERE user_id = $1', [userId]);
    await query('DELETE FROM auth_sessions WHERE user_id = $1', [userId]);

    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
}));

export default router;
