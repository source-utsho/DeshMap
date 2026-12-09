import { defineConfig } from 'vitest/config';

// Integration tests: read the live `pub` (DATABASE_URL) and write only to the test database
// (deshmap_test, same server), which src/test/int-setup.ts migrates first.
//   set -a; . ~/services/deshmap/deshmap.env; set +a; pnpm test:int
export default defineConfig({
  test: {
    include: ['src/**/*.int.test.ts', 'worker/**/*.int.test.ts'],
    environment: 'node',
    globalSetup: ['src/test/int-setup.ts'],
    // One file at a time: they share the database with whatever else is running.
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
  resolve: {
    alias: {
      '@': new URL('./src', import.meta.url).pathname,
      'server-only': new URL('./src/test/empty.ts', import.meta.url).pathname,
    },
  },
});
