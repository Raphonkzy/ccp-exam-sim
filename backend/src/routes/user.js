// backend/src/routes/user.js
import { Router } from 'express';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { query, withTransaction } from '../db/pool.js';
import { requireAuth, requireAdmin } from '../middleware/auth.js';
import {
  countWrong,
  removeAttemptRecords,
  mergeAnswerRecords,
  mergeFlashRecords,
  mergeSettings,
  validateSettingsPatch,
} from '../services/progress.js';

const router = Router();

const DAY_MS = 24 * 60 * 60 * 1000;

/** True when ts is a positive integer no more than 24h ahead of now. */
function isValidTs(ts) {
  return Number.isInteger(ts) && ts > 0 && ts <= Date.now() + DAY_MS;
}

const isPlainObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

/** Make sure a user_progress row exists, then lock it. Returns the locked row. */
async function lockProgress(run, userId) {
  await run('INSERT INTO user_progress (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING', [userId]);
  const res = await run(
    'SELECT answers, confusing, settings, flash_reviews FROM user_progress WHERE user_id = $1 FOR UPDATE',
    [userId]
  );
  return res.rows[0];
}

/**
 * Union `incomingByQid` ({ qid: records[] }) into `stored` with `mergeFn`.
 * Returns { next, added, changed } where changed maps qid -> merged records
 * for qids that gained at least one new record.
 */
function mergeByQid(stored, incomingByQid, mergeFn) {
  const next = { ...(isPlainObject(stored) ? stored : {}) };
  const changed = {};
  let added = 0;
  for (const [qid, incoming] of Object.entries(incomingByQid)) {
    const { merged, added: n } = mergeFn(next[qid], incoming);
    if (n > 0) {
      next[qid] = merged;
      changed[qid] = merged;
      added += n;
    }
  }
  return { next, added, changed };
}

/** Set times_wrong to the stored wrong count for each changed qid with wrong > 0. */
async function syncMistakes(run, userId, changed) {
  for (const [qid, records] of Object.entries(changed)) {
    const wrong = countWrong(records);
    if (wrong > 0) {
      await run(
        `INSERT INTO mistakes (user_id, question_id, times_wrong, last_seen)
         VALUES ($1, $2, $3, now())
         ON CONFLICT (user_id, question_id)
         DO UPDATE SET times_wrong = EXCLUDED.times_wrong, last_seen = now()`,
        [userId, qid, wrong]
      );
    }
  }
}

/**
 * Shared by POST /answer and POST /answers/batch. Must run inside a
 * transaction. Merges idempotently into user_progress.answers and derives
 * times_wrong from the merged records. Returns the number of new records.
 */
async function recordAnswers(run, userId, records) {
  const now = Date.now();
  const incoming = {};
  for (const r of records) {
    const entry = { ts: r.ts ?? now, selected: r.selected, correct: r.correct, mode: r.mode };
    (incoming[r.qid] ||= []).push(entry);
  }
  const row = await lockProgress(run, userId);
  const { next, added, changed } = mergeByQid(row.answers, incoming, mergeAnswerRecords);
  if (added > 0) {
    await run(
      'UPDATE user_progress SET answers = $2::jsonb, updated_at = now() WHERE user_id = $1',
      [userId, JSON.stringify(next)]
    );
    await syncMistakes(run, userId, changed);
  }
  return added;
}

// Exam attempts

// GET /api/user/attempts - get current user's exam history
router.get('/attempts', requireAuth, asyncHandler(async (req, res) => {
  const result = await query(
    `SELECT id, score, total, passed, answers, domain_scores, started_at, finished_at
     FROM exam_attempts WHERE user_id = $1 ORDER BY finished_at DESC`,
    [req.user.id]
  );
  res.json(result.rows);
}));

// POST /api/user/attempts - save a completed exam attempt
router.post('/attempts', requireAuth, asyncHandler(async (req, res) => {
  const { id, score, total, answers, domain_scores, started_at, finished_at } = req.body;
  const startIso = started_at ? new Date(started_at).toISOString() : null;
  const finishIso = finished_at ? new Date(finished_at).toISOString() : new Date().toISOString();
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  let result;
  if (id && uuidRegex.test(id)) {
    result = await query(
      `INSERT INTO exam_attempts (id, user_id, score, total, answers, domain_scores, started_at, finished_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (id) DO UPDATE SET
         score = EXCLUDED.score,
         total = EXCLUDED.total,
         answers = EXCLUDED.answers,
         domain_scores = EXCLUDED.domain_scores,
         started_at = EXCLUDED.started_at,
         finished_at = EXCLUDED.finished_at
       WHERE exam_attempts.user_id = EXCLUDED.user_id
       RETURNING id`,
      [id, req.user.id, score, total, JSON.stringify(answers ?? {}), JSON.stringify(domain_scores ?? {}), startIso, finishIso]
    );
    if (result.rows.length === 0) {
      return res.status(403).json({ error: 'Forbidden' });
    }
  } else {
    result = await query(
      `INSERT INTO exam_attempts (user_id, score, total, answers, domain_scores, started_at, finished_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
      [req.user.id, score, total, JSON.stringify(answers ?? {}), JSON.stringify(domain_scores ?? {}), startIso, finishIso]
    );
  }
  res.status(201).json({ id: result.rows[0].id });
}));

// DELETE /api/user/attempts/:id - delete a session and scrub its answers from progress
router.delete('/attempts/:id', requireAuth, asyncHandler(async (req, res) => {
  try {
    const targetId = req.params.id;
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    let attemptRes;
    if (uuidRegex.test(targetId)) {
      attemptRes = await query(
        'SELECT id, answers, started_at, finished_at FROM exam_attempts WHERE id = $1 AND user_id = $2',
        [targetId, req.user.id]
      );
    } else {
      const numericTs = Number(targetId);
      if (!isNaN(numericTs) && numericTs > 1000000000) {
        const iso = new Date(numericTs).toISOString();
        attemptRes = await query(
          `SELECT id, answers, started_at, finished_at FROM exam_attempts
           WHERE user_id = $1 AND (
             ABS(EXTRACT(EPOCH FROM (finished_at - $2::timestamptz))) < 10
             OR ABS(EXTRACT(EPOCH FROM (started_at - $2::timestamptz))) < 10
           )
           LIMIT 1`,
          [req.user.id, iso]
        );
      } else {
        attemptRes = { rows: [] };
      }
    }

    if (attemptRes.rows.length === 0) {
      return res.status(404).json({ error: 'Attempt not found' });
    }

    const actualId = attemptRes.rows[0].id;
    let answers = attemptRes.rows[0].answers;
    if (typeof answers === 'string') {
      try { answers = JSON.parse(answers); } catch { answers = {}; }
    }
    const qids = Object.keys(answers || {});
    const endMs = new Date(attemptRes.rows[0].finished_at).getTime();
    const startMs = attemptRes.rows[0].started_at ? new Date(attemptRes.rows[0].started_at).getTime() : null;

    await withTransaction(async (client) => {
      const run = (text, params) => client.query(text, params);
      await run('DELETE FROM exam_attempts WHERE id = $1 AND user_id = $2', [actualId, req.user.id]);
      if (qids.length === 0) return;

      // Only remove answer records that fall in this attempt's time range;
      // answers to the same question from other sessions are kept.
      const prog = await run('SELECT answers FROM user_progress WHERE user_id = $1 FOR UPDATE', [req.user.id]);
      if (prog.rows.length === 0) return;
      const { answers: nextAnswers, removedWrongByQid } = removeAttemptRecords(
        prog.rows[0].answers || {}, qids, { startMs, endMs }
      );
      await run(
        'UPDATE user_progress SET answers = $2::jsonb, updated_at = now() WHERE user_id = $1',
        [req.user.id, JSON.stringify(nextAnswers)]
      );
      for (const [qid, removed] of Object.entries(removedWrongByQid)) {
        await run(
          'UPDATE mistakes SET times_wrong = times_wrong - $3 WHERE user_id = $1 AND question_id = $2',
          [req.user.id, qid, removed]
        );
        await run(
          'DELETE FROM mistakes WHERE user_id = $1 AND question_id = $2 AND times_wrong <= 0',
          [req.user.id, qid]
        );
      }
    });

    res.json({ ok: true });
  } catch (err) {
    console.error('Failed to delete attempt:', err);
    res.status(500).json({ error: 'Failed to delete attempt' });
  }
}));

// Bookmarks

// GET /api/user/bookmarks
router.get('/bookmarks', requireAuth, asyncHandler(async (req, res) => {
  const result = await query(
    'SELECT question_id, created_at FROM bookmarks WHERE user_id = $1 ORDER BY created_at DESC',
    [req.user.id]
  );
  res.json(result.rows.map(r => r.question_id));
}));

// POST /api/user/bookmarks/:questionId
router.post('/bookmarks/:questionId', requireAuth, asyncHandler(async (req, res) => {
  try {
    await query(
      'INSERT INTO bookmarks (user_id, question_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
      [req.user.id, req.params.questionId]
    );
    res.status(201).json({ ok: true });
  } catch {
    res.status(500).json({ error: 'Server error' });
  }
}));

// DELETE /api/user/bookmarks/:questionId
router.delete('/bookmarks/:questionId', requireAuth, asyncHandler(async (req, res) => {
  await query(
    'DELETE FROM bookmarks WHERE user_id = $1 AND question_id = $2',
    [req.user.id, req.params.questionId]
  );
  res.json({ ok: true });
}));

// Mistakes

// GET /api/user/mistakes
router.get('/mistakes', requireAuth, asyncHandler(async (req, res) => {
  const result = await query(
    'SELECT question_id, times_wrong, last_seen FROM mistakes WHERE user_id = $1 ORDER BY times_wrong DESC',
    [req.user.id]
  );
  res.json(result.rows);
}));

// POST /api/user/mistakes/:questionId - increment or insert
router.post('/mistakes/:questionId', requireAuth, asyncHandler(async (req, res) => {
  await query(
    `INSERT INTO mistakes (user_id, question_id, times_wrong, last_seen)
     VALUES ($1, $2, 1, now())
     ON CONFLICT (user_id, question_id)
     DO UPDATE SET times_wrong = mistakes.times_wrong + 1, last_seen = now()`,
    [req.user.id, req.params.questionId]
  );
  res.json({ ok: true });
}));

// DELETE /api/user/mistakes/:questionId - remove single mistake
router.delete('/mistakes/:questionId', requireAuth, asyncHandler(async (req, res) => {
  await query('DELETE FROM mistakes WHERE user_id = $1 AND question_id = $2', [req.user.id, req.params.questionId]);
  res.json({ ok: true });
}));

// DELETE /api/user/mistakes - clear all mistakes for user
router.delete('/mistakes', requireAuth, asyncHandler(async (req, res) => {
  await query('DELETE FROM mistakes WHERE user_id = $1', [req.user.id]);
  res.json({ ok: true });
}));

// Full user state sync

// GET /api/user/full-state - return all user data from PostgreSQL in one shot
router.get('/full-state', requireAuth, asyncHandler(async (req, res) => {
  try {
    const [attemptsRes, bookmarksRes, mistakesRes, progressRes] = await Promise.all([
      query(
        `SELECT id, score, total, passed, answers, domain_scores, started_at, finished_at
         FROM exam_attempts WHERE user_id = $1 ORDER BY finished_at DESC`,
        [req.user.id]
      ),
      query(
        `SELECT question_id FROM bookmarks WHERE user_id = $1 ORDER BY created_at DESC`,
        [req.user.id]
      ),
      query(
        `SELECT question_id, times_wrong, last_seen FROM mistakes WHERE user_id = $1 ORDER BY times_wrong DESC`,
        [req.user.id]
      ),
      query(
        `SELECT answers, confusing, settings, flash_reviews, updated_at FROM user_progress WHERE user_id = $1`,
        [req.user.id]
      ),
    ]);

    const progress = progressRes.rows[0] || { answers: {}, confusing: [], settings: {} };

    res.json({
      attempts: attemptsRes.rows,
      bookmarks: bookmarksRes.rows.map(r => r.question_id),
      mistakes: mistakesRes.rows,
      progress: {
        answers: progress.answers || {},
        confusing: progress.confusing || [],
        settings: progress.settings || {},
        flashReviews: progress.flash_reviews || {},
      },
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch user state from database' });
  }
}));

// POST /api/user/answer - record answer directly in PostgreSQL
router.post('/answer', requireAuth, asyncHandler(async (req, res) => {
  const { qid, selected, correct, mode, ts } = req.body;
  if (!qid || typeof qid !== 'string') return res.status(400).json({ error: 'Question ID required' });
  if (ts !== undefined && ts !== null && !isValidTs(ts)) {
    return res.status(400).json({ error: 'ts must be a positive integer at most 24 hours in the future' });
  }

  try {
    const added = await withTransaction((client) =>
      recordAnswers((text, params) => client.query(text, params), req.user.id, [
        { qid, selected, correct, mode, ts: ts ?? undefined },
      ])
    );
    res.json({ ok: true, count: 1, added });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to record answer in database' });
  }
}));

// POST /api/user/answers/batch - record many answers atomically and idempotently
router.post('/answers/batch', requireAuth, asyncHandler(async (req, res) => {
  const records = req.body?.records;
  if (!Array.isArray(records) || records.length < 1 || records.length > 200) {
    return res.status(400).json({ error: 'records must be an array of 1 to 200 items' });
  }
  const valid = records.every(r => r && typeof r === 'object' && typeof r.qid === 'string' && r.qid.length > 0);
  if (!valid) {
    return res.status(400).json({ error: 'Each record needs a non-empty string qid' });
  }
  if (!records.every(r => r.ts === undefined || r.ts === null || isValidTs(r.ts))) {
    return res.status(400).json({ error: 'ts must be a positive integer at most 24 hours in the future' });
  }

  const added = await withTransaction((client) =>
    recordAnswers(
      (text, params) => client.query(text, params),
      req.user.id,
      records.map(r => ({ ...r, ts: r.ts ?? undefined }))
    )
  );

  res.json({ ok: true, count: records.length, added });
}));

// PATCH /api/user/settings - merge allowed keys into user_progress.settings
router.patch('/settings', requireAuth, asyncHandler(async (req, res) => {
  const checked = validateSettingsPatch(req.body);
  if (!checked.ok) return res.status(400).json({ error: checked.error });

  const settings = await withTransaction(async (client) => {
    const run = (text, params) => client.query(text, params);
    const row = await lockProgress(run, req.user.id);
    const merged = mergeSettings(row.settings, checked.patch);
    await run(
      'UPDATE user_progress SET settings = $2::jsonb, updated_at = now() WHERE user_id = $1',
      [req.user.id, JSON.stringify(merged)]
    );
    return merged;
  });

  res.json({ settings });
}));

// POST /api/user/flash/batch - record flashcard reviews idempotently
router.post('/flash/batch', requireAuth, asyncHandler(async (req, res) => {
  const records = req.body?.records;
  if (!Array.isArray(records) || records.length < 1 || records.length > 200) {
    return res.status(400).json({ error: 'records must be an array of 1 to 200 items' });
  }
  const valid = records.every(
    r => r && typeof r === 'object' && typeof r.qid === 'string' && r.qid.length > 0
      && typeof r.knew === 'boolean' && isValidTs(r.ts)
  );
  if (!valid) {
    return res.status(400).json({ error: 'Each record needs a string qid, boolean knew and a valid integer ts' });
  }

  const added = await withTransaction(async (client) => {
    const run = (text, params) => client.query(text, params);
    const incoming = {};
    for (const r of records) (incoming[r.qid] ||= []).push({ ts: r.ts, knew: r.knew });
    const row = await lockProgress(run, req.user.id);
    const { next, added: n } = mergeByQid(row.flash_reviews, incoming, mergeFlashRecords);
    if (n > 0) {
      await run(
        'UPDATE user_progress SET flash_reviews = $2::jsonb, updated_at = now() WHERE user_id = $1',
        [req.user.id, JSON.stringify(next)]
      );
    }
    return n;
  });

  res.json({ ok: true, count: records.length, added });
}));

// POST /api/user/sync - bulk sync entire study state into PostgreSQL
router.post('/sync', requireAuth, asyncHandler(async (req, res) => {
  const { attempts, bookmarks, answers, confusing, settings, flashReviews } = req.body;

  try {
    await withTransaction(async (client) => {
    const run = (text, params) => client.query(text, params);
    // Sync bookmarks
    if (Array.isArray(bookmarks) && bookmarks.length > 0) {
      for (const qid of bookmarks) {
        await run(
          'INSERT INTO bookmarks (user_id, question_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
          [req.user.id, qid]
        );
      }
    }

    // Sync progress. Fields absent from the body are left untouched:
    // answers and flashReviews are union-merged per qid (idempotent),
    // settings is shallow-merged, confusing is replaced only when sent.
    // times_wrong is set from the stored records of each qid that gained new
    // records, so re-syncing the same payload never double counts. A qid with
    // 0 wrong records never creates or erases a mistakes row.
    const row = await lockProgress(run, req.user.id);
    const sets = [];
    const params = [req.user.id];
    const addSet = (col, value) => {
      params.push(JSON.stringify(value));
      sets.push(`${col} = $${params.length}::jsonb`);
    };

    let changedAnswers = {};
    if (isPlainObject(answers)) {
      const r = mergeByQid(row.answers, answers, mergeAnswerRecords);
      changedAnswers = r.changed;
      if (r.added > 0) addSet('answers', r.next);
    }
    if (isPlainObject(flashReviews)) {
      const r = mergeByQid(row.flash_reviews, flashReviews, mergeFlashRecords);
      if (r.added > 0) addSet('flash_reviews', r.next);
    }
    if (Array.isArray(confusing)) addSet('confusing', confusing);
    if (isPlainObject(settings)) addSet('settings', mergeSettings(row.settings, settings));

    if (sets.length > 0) {
      await run(
        `UPDATE user_progress SET ${sets.join(', ')}, updated_at = now() WHERE user_id = $1`,
        params
      );
    }
    await syncMistakes(run, req.user.id, changedAnswers);

    // Sync attempts
    if (Array.isArray(attempts) && attempts.length > 0) {
      const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      for (const a of attempts) {
        if (!a) continue;
        const startIso = a.startedAt ? new Date(a.startedAt).toISOString() : null;
        const finishIso = a.finishedAt ? new Date(a.finishedAt).toISOString() : new Date().toISOString();
        const score = Number(a.correctCount ?? a.score ?? 0);
        const total = Number(a.total ?? 0);
        const answersJson = JSON.stringify(a.selections ?? a.answers ?? {});
        const domainJson = JSON.stringify(a.domainStats ?? a.domain_scores ?? {});

        if (a.id && uuidRegex.test(a.id)) {
          await run(
            `INSERT INTO exam_attempts (id, user_id, score, total, answers, domain_scores, started_at, finished_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
             ON CONFLICT (id) DO NOTHING`,
            [a.id, req.user.id, score, total, answersJson, domainJson, startIso, finishIso]
          );
        } else {
          await run(
            `INSERT INTO exam_attempts (user_id, score, total, answers, domain_scores, started_at, finished_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7)`,
            [req.user.id, score, total, answersJson, domainJson, startIso, finishIso]
          );
        }
      }
    }
    });

    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to sync data into database' });
  }
}));

// DELETE /api/user/reset - reset all study data for current user in PostgreSQL
router.delete('/reset', requireAuth, asyncHandler(async (req, res) => {
  try {
    await Promise.all([
      query('DELETE FROM exam_attempts WHERE user_id = $1', [req.user.id]),
      query('DELETE FROM bookmarks WHERE user_id = $1', [req.user.id]),
      query('DELETE FROM mistakes WHERE user_id = $1', [req.user.id]),
      query('DELETE FROM user_progress WHERE user_id = $1', [req.user.id]),
    ]);
    res.json({ ok: true, message: 'All user data wiped from database' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to reset database data' });
  }
}));

// Admin / Developer Endpoints

// GET /api/user/admin/overview - comprehensive platform & student performance metrics
router.get('/admin/overview', requireAdmin, asyncHandler(async (req, res) => {
  try {
    const [countsRes, recentRes, mistakesRes, domainsRes] = await Promise.all([
      query(`
        SELECT
          (SELECT COUNT(*) FROM users) AS total_users,
          (SELECT COUNT(*) FROM exam_attempts WHERE user_id IS NOT NULL) AS total_attempts,
          (SELECT COUNT(*) FROM exam_attempts WHERE user_id IS NOT NULL AND (passed = true OR (total > 0 AND score::float / total >= 0.70))) AS passed_attempts,
          (SELECT COALESCE(ROUND(AVG(CASE WHEN total > 0 THEN (score::float / total * 100) ELSE NULL END)::numeric, 1), 0) FROM exam_attempts WHERE user_id IS NOT NULL) AS avg_score_pct,
          (SELECT COUNT(*) FROM bookmarks) AS total_bookmarks,
          (SELECT COUNT(*) FROM mistakes) AS total_mistakes
      `, []),
      query(`
        SELECT a.id, a.user_id, u.username, u.email, a.score, a.total, a.passed,
               a.answers, a.domain_scores, a.started_at, a.finished_at
        FROM exam_attempts a
        JOIN users u ON u.id = a.user_id
        ORDER BY a.finished_at DESC
        LIMIT 25
      `, []),
      query(`
        SELECT question_id, SUM(times_wrong)::int AS times_wrong, COUNT(DISTINCT user_id)::int AS student_count
        FROM mistakes
        GROUP BY question_id
        ORDER BY times_wrong DESC
        LIMIT 10
      `, []),
      query(`
        SELECT domain_scores
        FROM exam_attempts
        WHERE user_id IS NOT NULL AND domain_scores IS NOT NULL
        ORDER BY finished_at DESC
        LIMIT 100
      `, [])
    ]);

    // Aggregate domain metrics across recent attempts
    const domainTotals = {
      1: { correct: 0, total: 0 },
      2: { correct: 0, total: 0 },
      3: { correct: 0, total: 0 },
      4: { correct: 0, total: 0 },
    };

    for (const row of domainsRes.rows) {
      let ds = row.domain_scores;
      if (typeof ds === 'string') {
        try { ds = JSON.parse(ds); } catch { ds = null; }
      }
      if (ds && typeof ds === 'object') {
        for (const [d, stat] of Object.entries(ds)) {
          const dNum = Number(d);
          if (domainTotals[dNum] && stat && typeof stat.total === 'number') {
            domainTotals[dNum].correct += Number(stat.correct || 0);
            domainTotals[dNum].total += Number(stat.total || 0);
          }
        }
      }
    }

    const domainBenchmarks = Object.entries(domainTotals).map(([d, stat]) => ({
      domain: Number(d),
      accuracy: stat.total > 0 ? Math.round((stat.correct / stat.total) * 100) : null,
      total_questions: stat.total,
    }));

    const counts = countsRes.rows[0] || {};

    res.json({
      summary: {
        total_users: Number(counts.total_users || 0),
        total_attempts: Number(counts.total_attempts || 0),
        passed_attempts: Number(counts.passed_attempts || 0),
        pass_rate_pct: Number(counts.total_attempts) > 0
          ? Math.round((Number(counts.passed_attempts) / Number(counts.total_attempts)) * 100)
          : 0,
        avg_score_pct: parseFloat(counts.avg_score_pct || 0),
        total_bookmarks: Number(counts.total_bookmarks || 0),
        total_mistakes: Number(counts.total_mistakes || 0),
      },
      recent_activity: recentRes.rows,
      top_missed: mistakesRes.rows,
      domain_benchmarks: domainBenchmarks,
    });
  } catch (err) {
    console.error('Failed to get admin overview:', err);
    res.status(500).json({ error: 'Failed to load monitoring dashboard data.' });
  }
}));

// GET /api/user/admin/users - list registered users with activity stats
router.get('/admin/users', requireAdmin, asyncHandler(async (req, res) => {
  try {
    const result = await query(`
      SELECT
        u.id,
        u.username,
        u.email,
        u.role,
        u.created_at,
        COUNT(DISTINCT a.id)::int AS attempts_count,
        COALESCE(ROUND(AVG(CASE WHEN a.total > 0 THEN (a.score::float / a.total * 100) ELSE NULL END)::numeric, 1), 0)::float AS avg_score_pct,
        COUNT(DISTINCT CASE WHEN a.passed = true OR (a.total > 0 AND a.score::float / a.total >= 0.70) THEN a.id END)::int AS passed_count,
        COUNT(DISTINCT b.question_id)::int AS bookmarks_count,
        COUNT(DISTINCT m.question_id)::int AS mistakes_count,
        MAX(GREATEST(a.finished_at, m.last_seen, p.updated_at)) AS last_active
      FROM users u
      LEFT JOIN exam_attempts a ON a.user_id = u.id
      LEFT JOIN bookmarks b ON b.user_id = u.id
      LEFT JOIN mistakes m ON m.user_id = u.id
      LEFT JOIN user_progress p ON p.user_id = u.id
      GROUP BY u.id, u.username, u.email, u.role, u.created_at
      ORDER BY u.created_at DESC
    `, []);

    res.json(result.rows);
  } catch (err) {
    console.error('Failed to get admin users:', err);
    res.status(500).json({ error: 'Failed to load users directory.' });
  }
}));

// GET /api/user/admin/users/:id - get detailed user profile & activity
router.get('/admin/users/:id', requireAdmin, asyncHandler(async (req, res) => {
  try {
    const userRes = await query(
      'SELECT id, username, email, role, created_at, updated_at FROM users WHERE id = $1',
      [req.params.id]
    );

    if (userRes.rows.length === 0) {
      return res.status(404).json({ error: 'User not found.' });
    }

    const [attemptsRes, bookmarksRes, mistakesRes, progressRes] = await Promise.all([
      query(
        `SELECT id, score, total, passed, answers, domain_scores, started_at, finished_at
         FROM exam_attempts WHERE user_id = $1 ORDER BY finished_at DESC`,
        [req.params.id]
      ),
      query(
        `SELECT question_id, created_at FROM bookmarks WHERE user_id = $1 ORDER BY created_at DESC`,
        [req.params.id]
      ),
      query(
        `SELECT question_id, times_wrong, last_seen FROM mistakes WHERE user_id = $1 ORDER BY times_wrong DESC`,
        [req.params.id]
      ),
      query(
        `SELECT answers, confusing, settings, updated_at FROM user_progress WHERE user_id = $1`,
        [req.params.id]
      )
    ]);

    const progress = progressRes.rows[0] || { answers: {}, confusing: [], settings: {} };

    res.json({
      user: userRes.rows[0],
      attempts: attemptsRes.rows,
      bookmarks: bookmarksRes.rows,
      mistakes: mistakesRes.rows,
      progress: {
        answers: progress.answers || {},
        confusing: progress.confusing || [],
        settings: progress.settings || {},
        updated_at: progress.updated_at || null,
      }
    });
  } catch (err) {
    console.error('Failed to get user details:', err);
    res.status(500).json({ error: 'Failed to load student details.' });
  }
}));

// PATCH /api/user/admin/users/:id/role - promote or demote user
router.patch('/admin/users/:id/role', requireAdmin, asyncHandler(async (req, res) => {
  const { role } = req.body;
  if (!['user', 'admin'].includes(role)) {
    return res.status(400).json({ error: 'Role must be "user" or "admin".' });
  }

  if (req.user.id === req.params.id) {
    return res.status(400).json({ error: 'You cannot change your own role.' });
  }

  try {
    const result = await query(
      'UPDATE users SET role = $1, updated_at = now() WHERE id = $2 RETURNING id, username, email, role',
      [role, req.params.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'User not found.' });
    }

    res.json({ ok: true, user: result.rows[0] });
  } catch (err) {
    console.error('Failed to update user role:', err);
    res.status(500).json({ error: 'Failed to update user role.' });
  }
}));

// POST /api/user/admin/users/:id/reset - reset student test and progress data
router.post('/admin/users/:id/reset', requireAdmin, asyncHandler(async (req, res) => {
  try {
    const userCheck = await query('SELECT id FROM users WHERE id = $1', [req.params.id]);
    if (userCheck.rows.length === 0) {
      return res.status(404).json({ error: 'User not found.' });
    }

    await Promise.all([
      query('DELETE FROM exam_attempts WHERE user_id = $1', [req.params.id]),
      query('DELETE FROM bookmarks WHERE user_id = $1', [req.params.id]),
      query('DELETE FROM mistakes WHERE user_id = $1', [req.params.id]),
      query('DELETE FROM user_progress WHERE user_id = $1', [req.params.id]),
    ]);

    res.json({ ok: true, message: 'Student study and exam data has been reset.' });
  } catch (err) {
    console.error('Failed to reset user data:', err);
    res.status(500).json({ error: 'Failed to reset student data.' });
  }
}));

// DELETE /api/user/admin/users/:id - delete a user account and associated data
router.delete('/admin/users/:id', requireAdmin, asyncHandler(async (req, res) => {
  if (req.user.id === req.params.id) {
    return res.status(400).json({ error: 'You cannot delete your own account from the user directory.' });
  }

  try {
    const result = await query('DELETE FROM users WHERE id = $1 RETURNING id, username, email', [req.params.id]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'User not found.' });
    }

    res.json({ ok: true, message: 'User account successfully deleted.' });
  } catch (err) {
    console.error('Failed to delete user:', err);
    res.status(500).json({ error: 'Failed to delete user.' });
  }
}));

// GET /api/user/admin/attempts/:id - full attempt details for session review
router.get('/admin/attempts/:id', requireAdmin, asyncHandler(async (req, res) => {
  try {
    const result = await query(`
      SELECT a.id, a.user_id, u.username, u.email, a.score, a.total, a.passed,
             a.answers, a.domain_scores, a.started_at, a.finished_at
      FROM exam_attempts a
      JOIN users u ON u.id = a.user_id
      WHERE a.id = $1
    `, [req.params.id]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Attempt not found' });
    }

    res.json(result.rows[0]);
  } catch (err) {
    console.error('Failed to get attempt review:', err);
    res.status(500).json({ error: 'Failed to load attempt details' });
  }
}));

// Keep backward-compatible GET /api/user/admin/stats
router.get('/admin/stats', requireAdmin, asyncHandler(async (req, res) => {
  const [users, attempts] = await Promise.all([
    query('SELECT COUNT(*) as total FROM users', []),
    query('SELECT COUNT(*) as total, AVG(score::float/total) as avg_score FROM exam_attempts WHERE user_id IS NOT NULL', [])
  ]);
  res.json({
    total_users: users.rows[0].total,
    total_attempts: attempts.rows[0].total,
    avg_score: parseFloat(attempts.rows[0].avg_score || 0).toFixed(2)
  });
}));

export default router;
