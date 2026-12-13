import { execSync } from 'node:child_process';
import { resolve } from 'node:path';
import { PostgreSqlContainer } from '@testcontainers/postgresql';
import { applyAppRole } from '../../prisma/app-role';

/** Starts PostgreSQL (pgvector) once, applies migrations and app-role grants. */
export default async function globalSetup(): Promise<void> {
  if (process.env.SRMP_TEST_DB_READY === '1') return;
  const container = await new PostgreSqlContainer('pgvector/pgvector:pg16')
    .withDatabase('srmp_test')
    .withUsername('owner')
    .withPassword('owner_pw')
    .start();
  const ownerUrl = container.getConnectionUri();
  const appUrl = ownerUrl.replace('owner:owner_pw', 'srmp_app:app_pw');
  execSync('npx prisma migrate deploy', {
    cwd: resolve(__dirname, '../..'),
    env: { ...process.env, DATABASE_URL: ownerUrl },
    stdio: 'pipe',
  });
  await applyAppRole(ownerUrl, appUrl);
  process.env.DATABASE_URL = ownerUrl;
  process.env.TEST_OWNER_DATABASE_URL = ownerUrl;
  process.env.APP_DATABASE_URL = appUrl;
  process.env.SRMP_TEST_DB_READY = '1';
  (globalThis as Record<string, unknown>).__SRMP_PG__ = container;
}
