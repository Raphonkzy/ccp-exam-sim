// Runs before every test file, before src/db/pool.js is imported, so the
// app's pool connects to the test database.
import { resolveTestDatabaseUrl } from './db.js';

process.env.DATABASE_URL = resolveTestDatabaseUrl();
process.env.NODE_ENV = process.env.NODE_ENV || 'test';
// Rate limiting is off in tests; rateLimit.test.js enables it explicitly.
process.env.RATE_LIMIT_DISABLED = 'true';
