import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import crypto from 'node:crypto';
import { app } from '../src/app.js';
import { cleanupExpired } from '../src/services/cleanup.js';
import { ensureSchema, query, createTestUser, cleanupTestData, closePool } from './helpers/db.js';

describe('hardening', () => {
  beforeAll(ensureSchema);
  afterAll(async () => {
    await cleanupTestData();
    await closePool();
  });

  // Validates: Requirements 2.19
  it('cleanupExpired removes only expired sessions and reset tokens', async () => {
    const { user } = await createTestUser();
    const expSession = crypto.randomBytes(12).toString('hex');
    const validSession = crypto.randomBytes(12).toString('hex');
    const expReset = crypto.randomBytes(12).toString('hex');
    const validReset = crypto.randomBytes(12).toString('hex');
    await query(`INSERT INTO auth_sessions (user_id, token, expires_at) VALUES ($1,$2, now() - interval '1 hour'), ($1,$3, now() + interval '1 hour')`, [user.id, expSession, validSession]);
    await query(`INSERT INTO reset_tokens (user_id, token, expires_at) VALUES ($1,$2, now() - interval '1 hour'), ($1,$3, now() + interval '1 hour')`, [user.id, expReset, validReset]);

    await cleanupExpired();

    const s = await query('SELECT token FROM auth_sessions WHERE token = ANY($1)', [[expSession, validSession]]);
    expect(s.rows.map((r) => r.token)).toEqual([validSession]);
    const t = await query('SELECT token FROM reset_tokens WHERE token = ANY($1)', [[expReset, validReset]]);
    expect(t.rows.map((r) => r.token)).toEqual([validReset]);
  });

  // Validates: Requirements 2.17
  it('rejects JSON bodies larger than 1mb with 413', async () => {
    const big = JSON.stringify({ data: 'x'.repeat(1.2 * 1024 * 1024) });
    const res = await request(app).post('/api/auth/login').set('Content-Type', 'application/json').send(big);
    expect(res.status).toBe(413);
  });
});
