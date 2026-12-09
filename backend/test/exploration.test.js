// Bug condition exploration tests for spec clf02-improvements.
// They encode the EXPECTED (fixed) behavior for clauses 2.1, 2.2, 2.3, 2.5, 2.9
// and are meant to FAIL on unfixed code.
import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { app } from '../src/app.js';
import { pool } from '../src/db/pool.js';
import {
  query,
  ensureSchema,
  createTestUser,
  cleanupTestData,
  closePool,
} from './helpers/db.js';

beforeAll(async () => {
  await ensureSchema();
});

afterEach(async () => {
  vi.restoreAllMocks();
  await cleanupTestData();
});

afterAll(async () => {
  await cleanupTestData();
  await closePool();
});

describe('Bug condition exploration (clf02-improvements)', () => {
  // Validates: Requirements 2.1
  it('(a) request-reset does not return token when NODE_ENV=production', async () => {
    const { user } = await createTestUser();
    const prev = process.env.NODE_ENV;
    delete process.env.EXPOSE_RESET_TOKEN;
    process.env.NODE_ENV = 'production';
    try {
      const res = await request(app).post('/api/auth/request-reset').send({ email: user.email });
      expect(res.status).toBe(200);
      expect(res.body).not.toHaveProperty('token');
    } finally {
      process.env.NODE_ENV = prev;
    }
  });

  // Validates: Requirements 2.3
  it('(b) POST /attempts with an id owned by another user returns 403 and leaves row unchanged', async () => {
    const owner = await createTestUser({ prefix: 'owner' });
    const attacker = await createTestUser({ prefix: 'attacker' });
    const id = crypto.randomUUID();
    await query(
      `INSERT INTO exam_attempts (id, user_id, score, total, answers, domain_scores)
       VALUES ($1, $2, 50, 65, '{}', '{}')`,
      [id, owner.user.id]
    );

    const res = await request(app)
      .post('/api/user/attempts')
      .set('Cookie', attacker.cookie)
      .send({ id, score: 1, total: 65, answers: { hacked: true }, domain_scores: {} });

    const { rows } = await query('SELECT user_id, score, answers FROM exam_attempts WHERE id = $1', [id]);
    expect(rows[0].user_id).toBe(owner.user.id);
    expect(rows[0].score).toBe(50);
    expect(rows[0].answers).toEqual({});
    expect(res.status).toBe(403);
  });

  // Validates: Requirements 2.5
  it('(c) login unknown identifier and wrong password give identical 401', async () => {
    const hash = await bcrypt.hash('correct-password', 4);
    const { user } = await createTestUser();
    await query('UPDATE users SET password_hash = $1 WHERE id = $2', [hash, user.id]);

    const unknown = await request(app)
      .post('/api/auth/login')
      .send({ identifier: `nobody_${crypto.randomBytes(4).toString('hex')}@test.invalid`, password: 'whatever123' });
    const wrong = await request(app)
      .post('/api/auth/login')
      .send({ identifier: user.email, password: 'wrong-password' });

    expect(unknown.status).toBe(401);
    expect(wrong.status).toBe(401);
    expect(unknown.body).toEqual(wrong.body);
  });

  // Validates: Requirements 2.9
  it('(d) POST /sync twice with same 2 wrong answers leaves times_wrong = 2', async () => {
    const { user, cookie } = await createTestUser();
    const answers = {
      'd1-0001': [
        { ts: 1000, selected: ['A'], correct: false, mode: 'practice' },
        { ts: 2000, selected: ['B'], correct: false, mode: 'practice' },
      ],
    };
    for (let i = 0; i < 2; i++) {
      const r = await request(app).post('/api/user/sync').set('Cookie', cookie).send({ answers });
      expect(r.status).toBe(200);
    }
    const { rows } = await query(
      'SELECT times_wrong FROM mistakes WHERE user_id = $1 AND question_id = $2',
      [user.id, 'd1-0001']
    );
    expect(rows[0].times_wrong).toBe(2);
  });

  // Validates: Requirements 2.2
  it('(e) a failing query on GET /attempts yields 500 and no unhandled rejection', async () => {
    const { cookie } = await createTestUser();

    const unhandled = [];
    const onUnhandled = (reason) => unhandled.push(reason);
    process.on('unhandledRejection', onUnhandled);

    // Fail only the exam_attempts query; auth lookup keeps working.
    const realConnect = pool.connect.bind(pool);
    vi.spyOn(pool, 'connect').mockImplementation(async (...args) => {
      const client = await realConnect(...args);
      const realQuery = client.query.bind(client);
      client.query = (text, ...rest) => {
        if (typeof text === 'string' && text.includes('FROM exam_attempts')) {
          return Promise.reject(new Error('forced db failure'));
        }
        return realQuery(text, ...rest);
      };
      return client;
    });

    let status;
    try {
      const res = await request(app).get('/api/user/attempts').set('Cookie', cookie).timeout({ response: 3000, deadline: 4000 });
      status = res.status;
    } catch (e) {
      status = e.status ?? `no response (${e.code || e.message})`;
    }
    await new Promise((r) => setTimeout(r, 200));
    process.off('unhandledRejection', onUnhandled);

    expect(unhandled.map((e) => e?.message)).toEqual([]);
    expect(status).toBe(500);
  });
});
