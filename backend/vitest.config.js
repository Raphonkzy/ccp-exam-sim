import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.test.js'],
    setupFiles: ['./test/helpers/env.js'],
    testTimeout: 20000,
    hookTimeout: 20000,
    // Tests share one database; run files serially.
    fileParallelism: false,
  },
});
