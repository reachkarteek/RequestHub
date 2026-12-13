import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** Shared test env defaults (applied before AppModule is imported). */
export function applyTestEnv(): void {
  process.env.NODE_ENV = 'test';
  process.env.JWT_ACCESS_SECRET ??= 'test-secret-test-secret-test-secret-123456';
  process.env.JOBS_WORKERS ??= 'false';
  process.env.LOG_LEVEL = 'silent';
  process.env.SMTP_HOST ??= '127.0.0.1';
  process.env.SMTP_PORT ??= '2525';
  process.env.ATTACHMENTS_DIR ??= join(tmpdir(), 'srmp-test-attachments');
  process.env.APP_BASE_URL ??= 'http://localhost:8080';
  process.env.INBOUND_SOURCE ??= 'none';
  process.env.AUTH_RATE_LIMIT_PER_MINUTE ??= '100000';
}
