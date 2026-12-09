// Feature: clf02-improvements, Property 2: Kegagalan login tidak dapat dibedakan
// Validates: Requirements 2.5
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import fc from 'fast-check';
import { app } from '../src/app.js';
import { query, ensureSchema, cleanupTestData, closePool } from './helpers/db.js';

const REAL_PASSWORD = 'correct-horse-1';
const REAL_USERNAME = 'prop2_login_user';
const REAL_EMAIL = 'prop2_login_user@test.invalid';

beforeAll(async () => {
  await ensureSchema();
  await cleanupTestData();
  // bcrypt reads its cost from the stored hash, so a low cost here keeps the
  // registered-user path fast. The unknown-user path still uses the app's DUMMY_HASH.
  const hash = await bcrypt.hash(REAL_PASSWORD, 4);
  await query(
    `INSERT INTO users (username, email, password_hash, role) VALUES ($1, $2, $3, 'user')`,
    [REAL_USERNAME, REAL_EMAIL, hash]
  );
}, 60000);

afterAll(async () => {
  await cleanupTestData();
  await closePool();
});

const login = (identifier, password) =>
  request(app).post('/api/auth/login').send({ identifier, password });

// Trimmed, non-empty identifiers that do not resolve to the registered account.
const unknownIdentifier = fc
  .string({ minLength: 1, maxLength: 40 })
  .map((s) => s.trim())
  .filter((s) => s.length > 0)
  .filter((s) => {
    const l = s.toLowerCase();
    return l !== REAL_USERNAME && l !== REAL_EMAIL;
  });

// Max 60 chars stays under bcrypt's 72-byte truncation, so "different" really fails.
const anyPassword = fc.string({ minLength: 1, maxLength: 60 });
const wrongPassword = anyPassword.filter((p) => p !== REAL_PASSWORD);

describe('Property 2: Kegagalan login tidak dapat dibedakan', () => {
  it('unregistered identifier and wrong password for a registered account give 401 with identical bodies', async () => {
    await fc.assert(
      fc.asyncProperty(
        unknownIdentifier,
        anyPassword,
        wrongPassword,
        fc.constantFrom('username', 'email'),
        async (identifier, anyPass, wrongPass, kind) => {
          const known = kind === 'username' ? REAL_USERNAME : REAL_EMAIL;
          const unknownRes = await login(identifier, anyPass);
          const wrongRes = await login(known, wrongPass);

          expect(unknownRes.status).toBe(401);
          expect(wrongRes.status).toBe(401);
          expect(unknownRes.body).toEqual(wrongRes.body);
          expect(unknownRes.text).toBe(wrongRes.text);
        }
      ),
      { numRuns: 100 }
    );
  }, 600000);
});
