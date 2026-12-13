/**
 * Creates/updates the restricted application DB role and applies grants.
 * The app connects as this role (APP_DATABASE_URL) so it can INSERT/SELECT audit_entries but
 * never UPDATE/DELETE/TRUNCATE them (Constitution Principle I). Idempotent; run after migrations.
 */
import { Client } from 'pg';

export async function applyAppRole(ownerUrl: string, appUrl: string): Promise<void> {
  const app = new URL(appUrl);
  const role = decodeURIComponent(app.username);
  const password = decodeURIComponent(app.password);
  if (!/^[a-z_][a-z0-9_]*$/.test(role)) throw new Error(`Invalid app role name: ${role}`);
  const db = decodeURIComponent(new URL(ownerUrl).pathname.slice(1));
  const client = new Client({ connectionString: ownerUrl });
  await client.connect();
  try {
    const lit = (s: string) => `'${s.replace(/'/g, "''")}'`;
    await client.query(`DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = ${lit(role)}) THEN
        CREATE ROLE ${role} LOGIN PASSWORD ${lit(password)};
      ELSE
        ALTER ROLE ${role} WITH LOGIN PASSWORD ${lit(password)};
      END IF;
    END $$;`);
    await client.query(`GRANT CONNECT, CREATE ON DATABASE "${db}" TO ${role}`);
    await client.query(`GRANT USAGE ON SCHEMA public TO ${role}`);
    await client.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${role}`);
    await client.query(`GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO ${role}`);
    await client.query(`REVOKE UPDATE, DELETE, TRUNCATE ON audit_entries FROM ${role}`);
    await client.query(`REVOKE ALL ON _prisma_migrations FROM ${role}`);
  } finally {
    await client.end();
  }
}

if (require.main === module) {
  const owner = process.env.DATABASE_URL;
  const appUrl = process.env.APP_DATABASE_URL;
  if (!owner || !appUrl) {
    console.log('APP_DATABASE_URL not set; skipping app role setup (app will use owner role).');
    process.exit(0);
  }
  applyAppRole(owner, appUrl)
    .then(() => console.log('app role grants applied'))
    .catch((e) => {
      console.error(e);
      process.exit(1);
    });
}
