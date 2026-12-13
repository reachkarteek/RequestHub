import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import PgBoss from 'pg-boss';
import { AppConfig } from '../common/config/app-config';
import { RequestContext } from '../common/request-context/request-context';

export type JobHandler<T = Record<string, unknown>> = (data: T & { requestId?: string }) => Promise<void>;

interface QueueOptions {
  retryLimit?: number;
  /** Seconds before an active job is considered stuck and reclaimed. */
  expireInSeconds?: number;
  retryDelay?: number;
  retryBackoff?: boolean;
}

/** pg-boss wrapper: durable, retryable jobs stored in PostgreSQL (research R5). */
@Injectable()
export class JobsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(JobsService.name);
  private boss!: PgBoss;
  private readonly queues = new Set<string>();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private readonly handlers = new Map<string, JobHandler<any>>();
  private started = false;
  private readonly timers: NodeJS.Timeout[] = [];

  constructor(private readonly config: AppConfig) {}

  async onModuleInit(): Promise<void> {
    this.boss = new PgBoss({
      connectionString: process.env.APP_DATABASE_URL || process.env.DATABASE_URL,
      schema: 'pgboss',
    });
    this.boss.on('error', (err) => this.logger.error({ err }, 'pg-boss error'));
    await this.boss.start();
    this.started = true;
  }

  async onModuleDestroy(): Promise<void> {
    this.timers.forEach(clearInterval);
    if (this.started) await this.boss.stop({ graceful: false, wait: true });
  }

  get workersEnabled(): boolean {
    return this.config.get('JOBS_WORKERS');
  }

  isHealthy(): boolean {
    return this.started;
  }

  private async ensureQueue(name: string, opts: QueueOptions = {}): Promise<void> {
    if (this.queues.has(name)) return;
    const options = {
      name,
      retryLimit: opts.retryLimit ?? 3,
      retryDelay: opts.retryDelay ?? 30,
      retryBackoff: opts.retryBackoff ?? true,
      expireInSeconds: opts.expireInSeconds ?? 900,
    } as PgBoss.Queue;
    if (await this.boss.getQueue(name)) await this.boss.updateQueue(name, options);
    else await this.boss.createQueue(name, options);
    this.queues.add(name);
  }

  async send<T extends object>(name: string, data: T, options: PgBoss.SendOptions = {}): Promise<string | null> {
    await this.ensureQueue(name);
    return this.boss.send(name, { ...data, requestId: RequestContext.requestId() }, options);
  }

  /** Registers a handler. Worker polling only starts when JOBS_WORKERS=true. */
  async work<T>(name: string, handler: JobHandler<T>, opts: QueueOptions & { pollingIntervalSeconds?: number } = {}): Promise<void> {
    await this.ensureQueue(name, opts);
    this.handlers.set(name, handler);
    if (!this.workersEnabled) return;
    await this.boss.work<T & { requestId?: string }>(
      name,
      { pollingIntervalSeconds: opts.pollingIntervalSeconds ?? 2 },
      async (jobs) => {
        for (const job of jobs) {
          const requestId = job.data?.requestId ?? `job-${job.id}`;
          await RequestContext.run({ requestId }, () => handler(job.data));
        }
      },
    );
  }

  /**
   * Recurring job every `seconds`. Each replica's timer enqueues with a singleton key and throttle
   * window, so exactly one job runs per interval across replicas (AKS-safe). Used instead of
   * pg-boss cron, whose minute-level scheduling was observed to stall for ~25 minutes at a time.
   */
  async every(name: string, seconds: number, data: object = {}): Promise<void> {
    await this.ensureQueue(name, { retryLimit: 0 });
    // Remove cron schedules created by earlier versions.
    await this.boss.unschedule(name).catch(() => undefined);
    if (!this.workersEnabled) return;
    const enqueue = () =>
      this.boss
        .send(name, data, { singletonKey: name, singletonSeconds: seconds })
        .catch((err) => this.logger.warn({ err: (err as Error).message, name }, 'recurring job enqueue failed'));
    const timer = setInterval(enqueue, seconds * 1000);
    timer.unref();
    this.timers.push(timer);
    void enqueue();
  }

  /** Runs a registered handler inline (used by tests and admin tooling). */
  async runNow<T>(name: string, data: T = {} as T): Promise<void> {
    const handler = this.handlers.get(name);
    if (!handler) throw new Error(`No handler registered for ${name}`);
    await RequestContext.run({ requestId: `inline-${name}` }, () => handler(data));
  }
}
