// Feature: clf02-improvements, Property 4: Perhitungan times_wrong idempoten
// Validates: Requirements 2.9
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import fc from 'fast-check';
import { app } from '../src/app.js';
import { countWrong, wrongCountsByQid } from '../src/services/progress.js';
import {
  query,
  ensureSchema,
  createTestUser,
  deleteTestUser,
  cleanupTestData,
  closePool,
} from './helpers/db.js';

const qidArb = fc
  .tuple(fc.integer({ min: 1, max: 4 }), fc.integer({ min: 1, max: 9999 }))
  .map(([d, n]) => `d${d}-${String(n).padStart(4, '0')}`);

const recordArb = fc.record({
  ts: fc.integer({ min: 1_000_000_000_000, max: 2_000_000_000_000 }),
  selected: fc.array(fc.integer({ min: 0, max: 4 }), { maxLength: 3 }),
  correct: fc.boolean(),
  mode: fc.constantFrom('practice', 'exam', 'review'),
});

const wrongOf = (records) => records.filter((r) => r.correct === false).length;

describe('Property 4: Perhitungan times_wrong idempoten', () => {
  describe('(a) pure helpers', () => {
    it('wrongCountsByQid equals the number of correct === false records and is stable under repetition', () => {
      const answersArb = fc.dictionary(qidArb, fc.array(recordArb, { maxLength: 10 }), {
        maxKeys: 8,
      });
      fc.assert(
        fc.property(answersArb, fc.integer({ min: 1, max: 5 }), (answers, n) => {
          const expected = {};
          for (const [qid, recs] of Object.entries(answers)) expected[qid] = wrongOf(recs);

          let result = wrongCountsByQid(answers);
          for (let i = 1; i < n; i++) result = wrongCountsByQid(answers);

          expect(result).toEqual(expected);
          expect(result).toEqual(wrongCountsByQid(answers));
          for (const [qid, recs] of Object.entries(answers)) {
            expect(countWrong(recs)).toBe(expected[qid]);
          }
        }),
        { numRuns: 200 }
      );
    });
  });

  describe('(b) POST /api/user/sync', () => {
    beforeAll(async () => {
      await ensureSchema();
      await cleanupTestData();
    }, 60000);

    afterAll(async () => {
      await cleanupTestData();
      await closePool();
    });

    it('after n syncs, mistakes.times_wrong equals wrong record count; no row when 0 wrong', async () => {
      const answersArb = fc.dictionary(qidArb, fc.array(recordArb, { maxLength: 4 }), {
        minKeys: 1,
        maxKeys: 5,
      });
      await fc.assert(
        fc.asyncProperty(answersArb, fc.integer({ min: 1, max: 3 }), async (answers, n) => {
          const { user, cookie } = await createTestUser({ prefix: 'prop4' });
          try {
            for (let i = 0; i < n; i++) {
              const res = await request(app)
                .post('/api/user/sync')
                .set('Cookie', cookie)
                .send({ answers });
              expect(res.status).toBe(200);
            }
            const { rows } = await query(
              'SELECT question_id, times_wrong FROM mistakes WHERE user_id = $1',
              [user.id]
            );
            const byQid = Object.fromEntries(rows.map((r) => [r.question_id, r.times_wrong]));
            for (const [qid, recs] of Object.entries(answers)) {
              const wrong = wrongOf(recs);
              if (wrong > 0) expect(byQid[qid]).toBe(wrong);
              else expect(byQid).not.toHaveProperty(qid);
            }
            expect(Object.keys(byQid).length).toBe(
              Object.values(answers).filter((r) => wrongOf(r) > 0).length
            );
          } finally {
            await deleteTestUser(user.id);
          }
        }),
        { numRuns: 25 }
      );
    }, 300000);
  });
});
