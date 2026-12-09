import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';

// Limiters read env at import time, so configure before importing the app.
process.env.RATE_LIMIT_DISABLED = 'false';
process.env.RATE_LIMIT_AUTH_MAX = '3';
process.env.RATE_LIMIT_AUTH_WINDOW_MS = '60000';

const { app } = await import('../src/app.js');

describe('rate limiting', () => {
  // Validates: Requirements 2.4
  it('returns 429 on /api/auth/login after exceeding the limit; /api/health and GET /api/auth/me stay unthrottled', async () => {
    const body = { identifier: 'nobody@test.invalid', password: 'whatever123' };
    for (let i = 0; i < 3; i++) {
      const r = await request(app).post('/api/auth/login').send(body);
      expect(r.status).toBe(401);
    }
    const limited = await request(app).post('/api/auth/login').send(body);
    expect(limited.status).toBe(429);
    expect(limited.body).toEqual({ error: 'Too many requests' });

    for (let i = 0; i < 10; i++) {
      expect((await request(app).get('/api/health')).status).toBe(200);
      expect((await request(app).get('/api/auth/me')).status).toBe(401);
    }
  });
});
