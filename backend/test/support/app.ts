import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { applyTestEnv } from './env';
import { ownerPrisma } from './db';

export interface TestApp {
  app: INestApplication;
  prisma: PrismaClient;
  http: () => ReturnType<typeof request>;
  close: () => Promise<void>;
}

/** Boots the full Nest application against the Testcontainers database. */
export async function createTestApp(
  customize?: (b: ReturnType<typeof Test.createTestingModule>) => void,
): Promise<TestApp> {
  applyTestEnv();
  // Imported lazily so env is applied first.
  const { AppModule } = await import('../../src/app.module');
  const { configureApp } = await import('../../src/bootstrap');
  const builder = Test.createTestingModule({ imports: [AppModule] });
  customize?.(builder);
  const moduleRef = await builder.compile();
  const app = moduleRef.createNestApplication({ logger: false });
  configureApp(app);
  await app.init();
  const prisma = ownerPrisma();
  return {
    app,
    prisma,
    http: () => request(app.getHttpServer()),
    close: async () => {
      await app.close();
      await prisma.$disconnect();
    },
  };
}
