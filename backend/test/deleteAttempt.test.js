import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { removeAttemptRecords } from '../src/services/progress.js';
import { ensureSchema, query, createTestUser, cleanupTestData, closePool } from './helpers/db.js';

describe('DELETE /api/user/attempts/:id', () => {
  beforeAll(ensureSchema);
  afterAll(async () => {
    await cleanupTestData();
    await closePool();
  });

  // Validates: Requirements 2.10
  it('removes only the deleted attempt records and keeps other attempts and mistake counts', async () => {
    const { user, cookie } = await createTestUser();
    const now = Date.now();
    const oldTs = now - 3600_000;
    const start = now - 600_000;
    const finish = now - 300_000;

    // q1 answered wrong in an older attempt and wrong in the deleted attempt; q2 only in the deleted one.
    await query(
      `INSERT INTO user_progress (user_id, answers) VALUES ($1, $2::jsonb)`,
      [user.id, JSON.stringify({
        q1: [{ ts: oldTs, selected: ['A'], correct: false, mode: 'exam' }, { ts: finish + 1000, selected: ['B'], correct: false, mode: 'exam' }],
        q2: [{ ts: finish + 1000, selected: ['A'], correct: false, mode: 'exam' }],
      })]
    );
    await query(
      `INSERT INTO mistakes (user_id, question_id, times_wrong) VALUES ($1,'q1',2), ($1,'q2',1)`,
      [user.id]
    );
    const created = await request(app).post('/api/user/attempts').set('Cookie', cookie).send({
      score: 0, total: 2, answers: { q1: ['B'], q2: ['A'] }, domain_scores: {},
      started_at: start, finished_at: finish,
    });
    expect(created.status).toBe(201);

    const del = await request(app).delete(`/api/user/attempts/${created.body.id}`).set('Cookie', cookie);
    expect(del.status).toBe(200);

    const prog = await query('SELECT answers FROM user_progress WHERE user_id = $1', [user.id]);
    expect(prog.rows[0].answers.q1).toEqual([{ ts: oldTs, selected: ['A'], correct: false, mode: 'exam' }]);
    expect(prog.rows[0].answers.q2).toBeUndefined();

    const m = await query('SELECT question_id, times_wrong FROM mistakes WHERE user_id = $1', [user.id]);
    expect(m.rows).toEqual([{ question_id: 'q1', times_wrong: 1 }]);

    const left = await query('SELECT id FROM exam_attempts WHERE user_id = $1', [user.id]);
    expect(left.rows).toHaveLength(0);
  });

  // Validates: Requirements 2.10
  it('returns 404 for another user\'s attempt and leaves it intact', async () => {
    const owner = await createTestUser();
    const other = await createTestUser();
    const created = await request(app).post('/api/user/attempts').set('Cookie', owner.cookie).send({
      score: 1, total: 2, answers: { q1: ['A'] }, domain_scores: {},
    });
    const del = await request(app).delete(`/api/user/attempts/${created.body.id}`).set('Cookie', other.cookie);
    expect(del.status).toBe(404);
    const rows = await query('SELECT id FROM exam_attempts WHERE id = $1', [created.body.id]);
    expect(rows.rows).toHaveLength(1);
  });

  it('removeAttemptRecords falls back to finished_at +/- tolerance when start is null', () => {
    const end = 1_000_000_000_000;
    const answers = { a: [{ ts: end - 2000, correct: false }, { ts: end - 60_000, correct: false }] };
    const r = removeAttemptRecords(answers, ['a'], { startMs: null, endMs: end });
    expect(r.answers.a).toEqual([{ ts: end - 60_000, correct: false }]);
    expect(r.removedWrongByQid).toEqual({ a: 1 });
  });
});
