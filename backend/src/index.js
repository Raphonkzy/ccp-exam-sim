// backend/src/index.js
import { app } from './app.js';
import { initDb } from './db/pool.js';
import { startCleanup } from './services/cleanup.js';

if (process.env.NODE_ENV === 'production' && !process.env.IP_HASH_SALT) {
  console.error('[backend] IP_HASH_SALT must be set in production. Refusing to start.');
  process.exit(1);
}

const PORT = process.env.PORT || 3001;

app.listen(PORT, async () => {
  console.log(`[backend] Listening on port ${PORT}`);
  await initDb();
  startCleanup();
});
