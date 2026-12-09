// Test DB helpers. Uses TEST_DATABASE_URL, else DATABASE_URL, else the same
// defaults docker-compose.yml builds from POSTGRES_USER/PASSWORD/DB.
import crypto from 'node:crypto';

export function resolveTestDatabaseUrl() {
  if (process.env.TEST_DATABASE_URL) return process.env.TEST_DATABASE_URL;
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  const user = process.env.POSTGRES_USER || 'ccp';
  const pass = process.env.POSTGRES_PASSWORD || '';
  const db = process.env.POSTGRES_DB || 'ccp';
  const host = process.env.POSTGRES_HOST || 'localhost';
  const port = process.env.POSTGRES_PORT || '5432';
  const auth = pass ? `${user}:${encodeURIComponent(pass)}` : user;
  return `postgres://${auth}@${host}:${port}/${db}`;
}

// Imported lazily so DATABASE_URL is set before the pool is created.
async function db() {
  return import('../../src/db/pool.js');
}

export async function query(text, params) {
  const { query } = await db();
  return query(text, params);
}

/** Create missing tables/columns (same migrations the app runs on boot). */
export async function ensureSchema() {
  const { initDb } = await db();
  await initDb();
}

/**
 * Create a user and a valid session.
 * Returns { user, token, cookie } where cookie is usable as a Cookie header.
 */
export async function createTestUser({ role = 'user', prefix = 'testuser' } = {}) {
  const suffix = crypto.randomBytes(6).toString('hex');
  const username = `${prefix}_${suffix}`;
  const email = `${username}@test.invalid`;
  const { rows } = await query(
    `INSERT INTO users (username, email, password_hash, role)
     VALUES ($1, $2, $3, $4) RETURNING id, username, email, role`,
    [username, email, 'not-a-real-hash', role]
  );
  const user = rows[0];
  const token = crypto.randomBytes(24).toString('hex');
  await query(
    `INSERT INTO auth_sessions (user_id, token, expires_at)
     VALUES ($1, $2, now() + interval '1 hour')`,
    [user.id, token]
  );
  return { user, token, cookie: `session_token=${token}` };
}

/** Delete a test user; sessions, progress etc. cascade. */
export async function deleteTestUser(userId) {
  await query('DELETE FROM site_visitors WHERE user_id = $1', [userId]);
  await query('DELETE FROM users WHERE id = $1', [userId]);
}

/** Remove every row created by createTestUser (matches @test.invalid emails). */
export async function cleanupTestData() {
  await query(
    `DELETE FROM site_visitors WHERE user_id IN
       (SELECT id FROM users WHERE email LIKE '%@test.invalid')`
  );
  await query(`DELETE FROM users WHERE email LIKE '%@test.invalid'`);
}

export async function closePool() {
  const { pool } = await db();
  await pool.end();
}
