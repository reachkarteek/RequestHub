import { Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import type { IncomingMessage } from 'node:http';
import { RequestContext } from '../request-context/request-context';

@Module({
  imports: [
    LoggerModule.forRoot({
      pinoHttp: {
        level: process.env.LOG_LEVEL ?? 'info',
        genReqId: (req: IncomingMessage) => (req.headers['x-request-id'] as string) ?? undefined,
        customProps: () => ({
          requestId: RequestContext.requestId(),
          userId: RequestContext.get()?.user?.id,
        }),
        redact: {
          paths: [
            'req.headers.authorization',
            'req.headers.cookie',
            'res.headers["set-cookie"]',
            '*.password',
            '*.newPassword',
            '*.currentPassword',
            '*.temporaryPassword',
            '*.token',
          ],
          censor: '[REDACTED]',
        },
        autoLogging: { ignore: (req: IncomingMessage) => (req.url ?? '').includes('/health/') },
        transport:
          process.env.NODE_ENV === 'development' && process.env.LOG_PRETTY === 'true'
            ? { target: 'pino-pretty' }
            : undefined,
      },
    }),
  ],
})
export class LoggingModule {}
