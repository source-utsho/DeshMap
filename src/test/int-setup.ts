// Runs once before the integration tests: brings the test database up to the latest migration
// with the project's own migrator, so a test never writes into the real `app` schema.

import { execFileSync } from 'node:child_process';
import { testDatabaseUrl } from './db';

export default function setup(): void {
  execFileSync('pnpm', ['exec', 'tsx', 'scripts/migrate.ts'], {
    env: { ...process.env, DATABASE_URL: testDatabaseUrl() },
    stdio: ['ignore', 'ignore', 'inherit'],
  });
}
