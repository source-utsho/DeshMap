import { defineConfig } from 'vitest/config';

// Unit tests: fast, no database. Integration tests (*.int.test.ts, against the live `pub` and the
// test database) run with `pnpm test:int` (vitest.int.config.ts).
export default defineConfig({
  test: {
    include: ['src/**/*.test.ts', 'etl/**/*.test.ts', 'worker/**/*.test.ts'],
    exclude: ['**/*.int.test.ts', '**/node_modules/**'],
    environment: 'node',
  },
  resolve: {
    alias: {
      '@': new URL('./src', import.meta.url).pathname,
      // Next.js resolves this marker itself; outside Next it is an empty module.
      'server-only': new URL('./src/test/empty.ts', import.meta.url).pathname,
    },
  },
});
