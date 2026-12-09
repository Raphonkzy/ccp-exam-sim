// POST /api/user/answers/batch (clf02-improvements, requirement 2.8)
import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool } from '../src/db/pool.js';
import { query, ensureSchema, createTestUser, cleanupTestData, closePool } from './helpers/db.js';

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

const post = (cookie, body) =>
  request(app).post('/api/user/answers/batch').set('Cookie', cookie).send(body);

describe('POST /api/user/answers/batch', () => {
  it('stores 65 records in one request with correct mistakes counts', async () => {
    const { user, cookie } = await createTestUser();
    // 65 records over 5 qids; qid q0..q4 each get 13 records, 4 wrong per 13 for q0 only
    const records = [];
    for (let i = 0; i < 65; i++) {
      const qid = `q${i % 5}`;
      records.push({ qid, selected: ['A'], correct: !(qid === 'q0' && i % 10 < 8) && qid !== 'q1', mode: 'exam', ts: 1000 + i });
    }
    const wrongByQid = {};
    for (const r of records) if (!r.correct) wrongByQid[r.qid] = (wrongByQid[r.qid] || 0) + 1;

    const res = await post(cookie, { records });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true, count: 65, added: 65 });

    const prog = (await query('SELECT answers FROM user_progress WHERE user_id = $1', [user.id])).rows[0].answers;
    const total = Object.values(prog).reduce((n, arr) => n + arr.length, 0);
    expect(total).toBe(65);
    expect(prog.q2[0]).toEqual({ ts: 1002, selected: ['A'], correct: true, mode: 'exam' });

    const mistakes = (await query('SELECT question_id, times_wrong FROM mistakes WHERE user_id = $1', [user.id])).rows;
    const got = Object.fromEntries(mistakes.map(m => [m.question_id, m.times_wrong]));
    expect(got).toEqual(wrongByQid);
    expect(got.q1).toBe(13);
  });

  it.each([
    ['empty array', { records: [] }],
    ['non-array', { records: 'nope' }],
    ['missing records', {}],
    ['more than 200', { records: Array.from({ length: 201 }, () => ({ qid: 'q', correct: true })) }],
    ['empty qid', { records: [{ qid: '', correct: true }] }],
    ['non-string qid', { records: [{ qid: 5, correct: true }] }],
  ])('returns 400 for %s', async (_name, body) => {
    const { cookie } = await createTestUser();
    const res = await post(cookie, body);
    expect(res.status).toBe(400);
  });

  it('requires authentication', async () => {
    const res = await request(app).post('/api/user/answers/batch').send({ records: [{ qid: 'q', correct: true }] });
    expect(res.status).toBe(401);
  });

  it('rolls back all rows when one query fails', async () => {
    const { user, cookie } = await createTestUser();
    const records = Array.from({ length: 10 }, (_, i) => ({ qid: `r${i}`, selected: ['B'], correct: false, mode: 'exam' }));

    let failed = false;
    const realConnect = pool.connect.bind(pool);
    vi.spyOn(pool, 'connect').mockImplementation(async () => {
      const client = await realConnect();
      const realQuery = client.query.bind(client);
      let n = 0;
      client.query = (...args) => {
        const sql = typeof args[0] === 'string' ? args[0] : '';
        if (/^\s*(BEGIN|COMMIT|ROLLBACK)/i.test(sql)) return realQuery(...args);
        n += 1;
        // fail once on the 6th query (inside the per-qid mistakes upserts)
        if (n === 6 && !failed) {
          failed = true;
          client.query = realQuery; // don't leak the wrapper into the pool
          return Promise.reject(new Error('forced failure'));
        }
        return realQuery(...args);
      };
      return client;
    });
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const res = await post(cookie, { records });
    expect(res.status).toBe(500);

    vi.restoreAllMocks(); // verification queries must use the real pool
    expect((await query('SELECT 1 FROM mistakes WHERE user_id = $1', [user.id])).rows).toHaveLength(0);
    expect((await query('SELECT 1 FROM user_progress WHERE user_id = $1', [user.id])).rows).toHaveLength(0);
  });
});
