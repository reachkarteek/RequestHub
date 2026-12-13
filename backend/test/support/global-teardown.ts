import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';

export default async function globalTeardown(): Promise<void> {
  const c = (globalThis as Record<string, unknown>).__SRMP_PG__ as StartedPostgreSqlContainer | undefined;
  if (c) {
    await c.stop();
    delete (globalThis as Record<string, unknown>).__SRMP_PG__;
    delete process.env.SRMP_TEST_DB_READY;
  }
}
