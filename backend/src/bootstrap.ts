import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';
import swaggerUi from 'swagger-ui-express';
import { parse } from 'yaml';
import { requestContextMiddleware } from './common/request-context/request-context.middleware';
import { ProblemDetailsFilter } from './common/errors/problem-details.filter';
import { globalValidationPipe } from './common/validation';

export const API_PREFIX = 'api/v1';

export function findOpenApiPath(): string | undefined {
  const candidates = [
    process.env.OPENAPI_PATH,
    resolve(__dirname, '../../specs/001-service-request-portal/contracts/openapi.yaml'),
    resolve(__dirname, '../../../specs/001-service-request-portal/contracts/openapi.yaml'),
    resolve(process.cwd(), '../specs/001-service-request-portal/contracts/openapi.yaml'),
  ].filter(Boolean) as string[];
  return candidates.find((p) => existsSync(p));
}

/** Applies global middleware, pipes, filters, and docs. Shared by main.ts and tests. */
export function configureApp(app: INestApplication): INestApplication {
  const express = app as NestExpressApplication;
  express.set('trust proxy', 1);
  app.use(requestContextMiddleware);
  app.use(helmet({ contentSecurityPolicy: false, crossOriginResourcePolicy: { policy: 'same-site' } }));
  app.use(cookieParser());
  app.enableCors({ origin: process.env.APP_BASE_URL ?? 'http://localhost:8080', credentials: true });
  app.setGlobalPrefix(API_PREFIX);
  app.useGlobalPipes(globalValidationPipe());
  app.useGlobalFilters(new ProblemDetailsFilter());
  try {
    app.useLogger(app.get(Logger));
  } catch {
    /* logger module not present in some unit setups */
  }

  const specPath = findOpenApiPath();
  if (specPath) {
    const doc = parse(readFileSync(specPath, 'utf8'));
    app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(doc, { customSiteTitle: 'RequestHub API' }));
  }
  app.enableShutdownHooks();
  return app;
}
