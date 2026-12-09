// backend/src/services/cleanup.js
import { query } from '../db/pool.js';

/** Delete expired auth sessions and password reset tokens. */
export async function cleanupExpired() {
  const sessions = await query('DELETE FROM auth_sessions WHERE expires_at < now()');
  const tokens = await query('DELETE FROM reset_tokens WHERE expires_at < now()');
  return { sessions: sessions.rowCount, resetTokens: tokens.rowCount };
}

/** Run cleanup once now, then every intervalMs (default 1 hour). Timer is unref'd. */
export function startCleanup(intervalMs = 60 * 60 * 1000) {
  const run = () => cleanupExpired().catch((err) => console.error('[cleanup] failed:', err.message));
  run();
  const timer = setInterval(run, intervalMs);
  timer.unref();
  return timer;
}
