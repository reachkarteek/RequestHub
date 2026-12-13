import { PrismaClient } from '@prisma/client';
import { ownerPrisma } from '../support/db';

describe('audit_entries is append-only (Principle I, FR-033)', () => {
  const app = new PrismaClient({ datasourceUrl: process.env.APP_DATABASE_URL });
  const owner = ownerPrisma();
  let id: bigint;

  beforeAll(async () => {
    const row = await app.auditEntry.create({
      data: { action: 'test.created', entityType: 'test', entityId: 'x', source: 'SYSTEM' },
    });
    id = row.id;
  });

  afterAll(async () => {
    await app.$disconnect();
    await owner.$disconnect();
  });

  it('allows INSERT and SELECT for the app role', async () => {
    await expect(app.auditEntry.findUnique({ where: { id } })).resolves.toMatchObject({ action: 'test.created' });
  });

  it('denies UPDATE for the app role (grant)', async () => {
    await expect(app.$executeRawUnsafe(`UPDATE audit_entries SET action = 'x' WHERE id = ${id}`)).rejects.toThrow(
      /permission denied/i,
    );
  });

  it('denies DELETE for the app role (grant)', async () => {
    await expect(app.$executeRawUnsafe(`DELETE FROM audit_entries WHERE id = ${id}`)).rejects.toThrow(
      /permission denied/i,
    );
  });

  it('trigger rejects UPDATE/DELETE/TRUNCATE even for the table owner', async () => {
    await expect(owner.$executeRawUnsafe(`UPDATE audit_entries SET action = 'x' WHERE id = ${id}`)).rejects.toThrow(
      /append-only/,
    );
    await expect(owner.$executeRawUnsafe(`DELETE FROM audit_entries WHERE id = ${id}`)).rejects.toThrow(/append-only/);
    await expect(owner.$executeRawUnsafe(`TRUNCATE audit_entries`)).rejects.toThrow(/append-only/);
  });
});
