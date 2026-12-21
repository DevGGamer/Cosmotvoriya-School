import { defineConfig } from 'vitest/config';
import { testEnv } from './tests/testEnv';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    globalSetup: ['tests/globalSetup.ts'],
    env: testEnv(),
    // All files share one test database: run them one after another.
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
