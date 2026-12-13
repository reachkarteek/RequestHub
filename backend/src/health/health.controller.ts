import { Controller, Get, HttpCode, ServiceUnavailableException } from '@nestjs/common';
import { Public } from '../common/decorators/public.decorator';
import { PrismaService } from '../common/prisma/prisma.service';
import { JobsService } from '../jobs/jobs.service';

/** Liveness and readiness probes (AKS-ready, Principle VI). */
@Controller('health')
@Public()
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jobs: JobsService,
  ) {}

  @Get('live')
  @HttpCode(200)
  live() {
    return { status: 'ok' };
  }

  @Get('ready')
  async ready() {
    const checks: Record<string, 'up' | 'down'> = { database: 'down', queue: 'down' };
    try {
      await Promise.race([
        this.prisma.$queryRaw`SELECT 1`,
        new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 3000)),
      ]);
      checks.database = 'up';
    } catch {
      /* down */
    }
    checks.queue = this.jobs.isHealthy() ? 'up' : 'down';
    if (Object.values(checks).some((v) => v === 'down')) {
      throw new ServiceUnavailableException({ message: `Not ready: ${JSON.stringify(checks)}` });
    }
    return { status: 'ok', checks };
  }
}
