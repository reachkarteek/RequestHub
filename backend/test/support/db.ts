import { PrismaClient } from '@prisma/client';
import { Client } from 'pg';
import { seedBaseline } from '../../prisma/seed';

/** Owner-role client (bypasses app grants) for fixtures and cleanup. */
export function ownerPrisma(): PrismaClient {
  return new PrismaClient({ datasourceUrl: process.env.TEST_OWNER_DATABASE_URL });
}

/** Truncates all app tables except the append-only audit log, then re-seeds baseline data. */
export async function resetDb(prisma: PrismaClient) {
  const pg = new Client({ connectionString: process.env.TEST_OWNER_DATABASE_URL });
  await pg.connect();
  try {
    const { rows } = await pg.query<{ tablename: string }>(
      `SELECT tablename FROM pg_tables WHERE schemaname = 'public'
        AND tablename NOT IN ('_prisma_migrations', 'audit_entries')`,
    );
    if (rows.length) {
      await pg.query(`TRUNCATE ${rows.map((r) => `"${r.tablename}"`).join(', ')} RESTART IDENTITY CASCADE`);
    }
  } finally {
    await pg.end();
  }
  return seedBaseline(prisma, { bcryptCost: 4 });
}
