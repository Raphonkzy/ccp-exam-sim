// Preservation tests for spec clf02-improvements.
// They capture CURRENT behavior that must remain after the fixes (3.x) and
// must PASS on unfixed code. Behavior the fixes intentionally change
// (token in request-reset body, 404/401 login messages, sync double counting,
// cross-user attempt overwrite) is deliberately not asserted.
import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { app } from '../src/app.js';
import {
  query,
  ensureSchema,
  createTestUser,
  cleanupTestData,
  closePool,
} from './helpers/db.js';

const VISITOR_PREFIX = 'prestest';
const newVisitorId = () => `${VISITOR_PREFIX}${crypto.randomBytes(8).toString('hex')}`;

async function cleanupVisitors() {
  await query(`DELETE FROM page_views WHERE visitor_id LIKE '${VISITOR_PREFIX}%'`);
  await query(`DELETE FROM site_visitors WHERE visitor_id LIKE '${VISITOR_PREFIX}%'`);
}

beforeAll(async () => {
  await ensureSchema();
});

afterEach(async () => {
  await cleanupVisitors();
  await cleanupTestData();
});

afterAll(async () => {
  await cleanupVisitors();
  await cleanupTestData();
  await closePool();
});

describe('Preservation (clf02-improvements)', () => {
  // Validates: Requirements 3.1
  it('request-reset for unregistered email returns {ok:true} and creates no token', async () => {
    const before = await query('SELECT COUNT(*)::int AS n FROM reset_tokens');
    const res = await request(app)
      .post('/api/auth/request-reset')
      .send({ email: `nobody_${crypto.randomBytes(4).toString('hex')}@test.invalid` });
    const after = await query('SELECT COUNT(*)::int AS n FROM reset_tokens');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
    expect(after.rows[0].n).toBe(before.rows[0].n);
  });

  // Validates: Requirements 3.2
  it('reset-password with a valid token changes password, removes tokens and sessions', async () => {
    const { user } = await createTestUser();
    const token = crypto.randomBytes(16).toString('hex');
    await query(
      `INSERT INTO reset_tokens (user_id, token, expires_at) VALUES ($1, $2, now() + interval '1 hour')`,
      [user.id, token]
    );
    const oldHash = (await query('SELECT password_hash FROM users WHERE id = $1', [user.id])).rows[0].password_hash;

    const res = await request(app).post('/api/auth/reset-password').send({ token, password: 'brand-new-pass1' });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });

    const row = (await query('SELECT password_hash FROM users WHERE id = $1', [user.id])).rows[0];
    expect(row.password_hash).not.toBe(oldHash);
    expect(await bcrypt.compare('brand-new-pass1', row.password_hash)).toBe(true);
    expect((await query('SELECT 1 FROM reset_tokens WHERE user_id = $1', [user.id])).rows).toHaveLength(0);
    expect((await query('SELECT 1 FROM auth_sessions WHERE user_id = $1', [user.id])).rows).toHaveLength(0);
  });

  // Validates: Requirements 3.4
  it('login with correct credentials returns user and sets httpOnly 30-day session cookie', async () => {
    const { user } = await createTestUser();
    await query('UPDATE users SET password_hash = $1 WHERE id = $2', [await bcrypt.hash('correct-password', 4), user.id]);

    const res = await request(app).post('/api/auth/login').send({ identifier: user.email, password: 'correct-password' });
    expect(res.status).toBe(200);
    expect(res.body.user).toEqual({ id: user.id, username: user.username, email: user.email, role: 'user' });

    const setCookie = [].concat(res.headers['set-cookie'] || []).find((c) => c.startsWith('session_token='));
    expect(setCookie).toBeDefined();
    expect(setCookie).toMatch(/HttpOnly/i);
    const token = setCookie.split(';')[0].split('=')[1];
    const sess = await query('SELECT expires_at FROM auth_sessions WHERE token = $1', [token]);
    expect(sess.rows).toHaveLength(1);
    const days = (new Date(sess.rows[0].expires_at).getTime() - Date.now()) / 86400000;
    expect(days).toBeGreaterThan(29.9);
    expect(days).toBeLessThanOrEqual(30.01);
  });

  // Validates: Requirements 3.3
  it('POST /attempts works with a new id and with own existing id (upsert own row)', async () => {
    const { user, cookie } = await createTestUser();
    const id = crypto.randomUUID();

    const created = await request(app)
      .post('/api/user/attempts')
      .set('Cookie', cookie)
      .send({ id, score: 40, total: 65, answers: { a: 1 }, domain_scores: {} });
    expect(created.status).toBe(201);
    expect(created.body.id).toBe(id);

    const updated = await request(app)
      .post('/api/user/attempts')
      .set('Cookie', cookie)
      .send({ id, score: 55, total: 65, answers: { a: 2 }, domain_scores: {} });
    expect(updated.status).toBe(201);
    expect(updated.body.id).toBe(id);

    const { rows } = await query('SELECT user_id, score, answers FROM exam_attempts WHERE id = $1', [id]);
    expect(rows).toHaveLength(1);
    expect(rows[0].user_id).toBe(user.id);
    expect(rows[0].score).toBe(55);
    expect(rows[0].answers).toEqual({ a: 2 });
  });

  // Validates: Requirements 3.8
  it('POST /api/user/answer records the answer and increments mistakes on wrong', async () => {
    const { user, cookie } = await createTestUser();
    const post = (correct) =>
      request(app)
        .post('/api/user/answer')
        .set('Cookie', cookie)
        .send({ qid: 'd1-0001', selected: ['A'], correct, mode: 'practice' });

    expect((await post(false)).status).toBe(200);
    expect((await post(false)).status).toBe(200);
    expect((await post(true)).status).toBe(200);

    const m = await query('SELECT times_wrong FROM mistakes WHERE user_id = $1 AND question_id = $2', [user.id, 'd1-0001']);
    expect(m.rows[0].times_wrong).toBe(2);
    const p = await query('SELECT answers FROM user_progress WHERE user_id = $1', [user.id]);
    const recs = p.rows[0].answers['d1-0001'];
    expect(recs).toHaveLength(3);
    expect(recs.map((r) => r.correct)).toEqual([false, false, true]);
    expect(recs[0]).toMatchObject({ selected: ['A'], mode: 'practice' });
  });

  // Validates: Requirements 3.9
  it('first POST /sync stores bookmarks, answers, confusing, settings and attempts', async () => {
    const { user, cookie } = await createTestUser();
    const attemptId = crypto.randomUUID();
    const answers = { 'd2-0001': [{ ts: 1000, selected: ['B'], correct: true, mode: 'exam' }] };
    const res = await request(app)
      .post('/api/user/sync')
      .set('Cookie', cookie)
      .send({
        bookmarks: ['d1-0001', 'd2-0002'],
        answers,
        confusing: ['d3-0003'],
        settings: { theme: 'dark' },
        attempts: [{ id: attemptId, correctCount: 40, total: 65, startedAt: 1700000000000, finishedAt: 1700003000000, selections: { x: 1 }, domainStats: {} }],
      });
    expect(res.status).toBe(200);

    const bm = await query('SELECT question_id FROM bookmarks WHERE user_id = $1 ORDER BY question_id', [user.id]);
    expect(bm.rows.map((r) => r.question_id)).toEqual(['d1-0001', 'd2-0002']);
    const pr = (await query('SELECT answers, confusing, settings FROM user_progress WHERE user_id = $1', [user.id])).rows[0];
    expect(pr.answers).toEqual(answers);
    expect(pr.confusing).toEqual(['d3-0003']);
    expect(pr.settings).toEqual({ theme: 'dark' });
    const at = await query('SELECT user_id, score, total FROM exam_attempts WHERE id = $1', [attemptId]);
    expect(at.rows).toHaveLength(1);
    expect(at.rows[0]).toMatchObject({ user_id: user.id, score: 40, total: 65 });
  });

  // Validates: Requirements 3.15
  describe('admin endpoints', () => {
    it('/api/user/admin/overview: 200 for admin, 403 for user, 401/403 for anonymous', async () => {
      const admin = await createTestUser({ role: 'admin', prefix: 'adm' });
      const normal = await createTestUser();
      const ok = await request(app).get('/api/user/admin/overview').set('Cookie', admin.cookie);
      expect(ok.status).toBe(200);
      expect(ok.body).toHaveProperty('summary');
      expect(ok.body).toHaveProperty('recent_activity');
      expect(ok.body).toHaveProperty('top_missed');
      expect(ok.body).toHaveProperty('domain_benchmarks');
      expect((await request(app).get('/api/user/admin/overview').set('Cookie', normal.cookie)).status).toBe(403);
      expect([401, 403]).toContain((await request(app).get('/api/user/admin/overview')).status);
    });

    it('/api/visitors/stats: 200 for admin, 403 for user, 401/403 for anonymous', async () => {
      const admin = await createTestUser({ role: 'admin', prefix: 'adm' });
      const normal = await createTestUser();
      const ok = await request(app).get('/api/visitors/stats').set('Cookie', admin.cookie);
      expect(ok.status).toBe(200);
      expect(ok.body).toHaveProperty('summary');
      expect(ok.body).toHaveProperty('top_pages');
      expect((await request(app).get('/api/visitors/stats').set('Cookie', normal.cookie)).status).toBe(403);
      expect([401, 403]).toContain((await request(app).get('/api/visitors/stats')).status);
    });
  });

  // Validates: Requirements 3.14
  describe('POST /api/visitors/ping', () => {
    it('records visitor and page view for a valid visitorId', async () => {
      const visitorId = newVisitorId();
      const res = await request(app)
        .post('/api/visitors/ping')
        .set('User-Agent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0 Safari/537.36')
        .send({ visitorId, path: '/practice', referrer: 'https://example.com', isPageView: true });
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ ok: true, visitorId });

      const v = await query('SELECT last_path, visit_count, browser, device FROM site_visitors WHERE visitor_id = $1', [visitorId]);
      expect(v.rows).toHaveLength(1);
      expect(v.rows[0]).toMatchObject({ last_path: '/practice', visit_count: 1, browser: 'Chrome', device: 'desktop' });
      const pv = await query('SELECT path FROM page_views WHERE visitor_id = $1', [visitorId]);
      expect(pv.rows.map((r) => r.path)).toEqual(['/practice']);
    });

    it('ignores admin users and does not store their visitor', async () => {
      const admin = await createTestUser({ role: 'admin', prefix: 'adm' });
      const visitorId = newVisitorId();
      const res = await request(app)
        .post('/api/visitors/ping')
        .set('Cookie', admin.cookie)
        .send({ visitorId, path: '/', isPageView: true });
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ ok: true, ignored: true });
      expect((await query('SELECT 1 FROM site_visitors WHERE visitor_id = $1', [visitorId])).rows).toHaveLength(0);
      expect((await query('SELECT 1 FROM page_views WHERE visitor_id = $1', [visitorId])).rows).toHaveLength(0);
    });

    it('ignores /dev paths', async () => {
      const visitorId = newVisitorId();
      const res = await request(app)
        .post('/api/visitors/ping')
        .send({ visitorId, path: '/dev/dashboard', isPageView: true });
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ ok: true, ignored: true });
      expect((await query('SELECT 1 FROM site_visitors WHERE visitor_id = $1', [visitorId])).rows).toHaveLength(0);
      expect((await query('SELECT 1 FROM page_views WHERE visitor_id = $1', [visitorId])).rows).toHaveLength(0);
    });
  });
});
