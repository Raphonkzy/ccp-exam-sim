// backend/src/middleware/rateLimit.js
import { rateLimit } from 'express-rate-limit';

const num = (value, fallback) => {
  const n = Number.parseInt(value ?? '', 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

function make({ maxEnv, windowEnv, defaultMax, defaultWindowMs, skip }) {
  return rateLimit({
    windowMs: num(process.env[windowEnv], defaultWindowMs),
    limit: num(process.env[maxEnv], defaultMax),
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'Too many requests' },
    skip: (req) => process.env.RATE_LIMIT_DISABLED === 'true' || (skip ? skip(req) : false),
  });
}

// 20 requests / 15 min per IP on /api/auth/*; GET /api/auth/me is polled by the
// frontend, so it is not throttled.
export const authLimiter = make({
  maxEnv: 'RATE_LIMIT_AUTH_MAX',
  windowEnv: 'RATE_LIMIT_AUTH_WINDOW_MS',
  defaultMax: 20,
  defaultWindowMs: 15 * 60 * 1000,
  skip: (req) => req.method === 'GET' && req.path === '/me',
});

// 120 requests / min per IP on /api/visitors/ping.
export const pingLimiter = make({
  maxEnv: 'RATE_LIMIT_PING_MAX',
  windowEnv: 'RATE_LIMIT_PING_WINDOW_MS',
  defaultMax: 120,
  defaultWindowMs: 60 * 1000,
});
