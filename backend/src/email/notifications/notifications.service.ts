import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { JobsService } from '../../jobs/jobs.service';
import { MailerService } from '../outbound/mailer.service';
import { TemplateService } from '../outbound/template.service';
import { isEssential, type NotificationEvent } from './notification-events';

export const SEND_NOTIFICATION_JOB = 'notifications.send';

export interface NotifyInput {
  recipientId: string;
  event: NotificationEvent;
  ticketId?: string | null;
  subject: string;
  template: string;
  data?: Record<string, unknown>;
  /** Outbound Message-ID this mail replies to (threading). */
  inReplyTo?: string;
}

interface SendJob {
  notificationId: string;
  to: string;
  subject: string;
  template: string;
  data: Record<string, unknown>;
  inReplyTo?: string;
}

/** Records notifications and delivers them asynchronously with retry (FR-023). */
@Injectable()
export class NotificationsService implements OnApplicationBootstrap {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jobs: JobsService,
    private readonly mailer: MailerService,
    private readonly templates: TemplateService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.jobs.work<SendJob>(SEND_NOTIFICATION_JOB, (job) => this.deliver(job), {
      retryLimit: 5,
      retryDelay: 15,
      retryBackoff: true,
    });
  }

  /** Returns the notification id, or null if skipped by user preference. */
  async notify(input: NotifyInput): Promise<string | null> {
    const user = await this.prisma.user.findUnique({ where: { id: input.recipientId } });
    if (!user || user.status === 'DEACTIVATED') return null;
    const prefs = (user.notificationPrefs ?? {}) as Record<string, boolean>;
    if (!isEssential(input.event) && prefs[input.event] === false) return null;

    const notification = await this.prisma.notification.create({
      data: {
        recipientId: user.id,
        ticketId: input.ticketId ?? null,
        event: input.event,
        messageId: MailerService.newMessageId(),
      },
    });
    await this.jobs.send<SendJob>(SEND_NOTIFICATION_JOB, {
      notificationId: notification.id,
      to: user.email,
      subject: input.subject,
      template: input.template,
      data: { recipientName: user.displayName, ...(input.data ?? {}) },
      inReplyTo: input.inReplyTo,
    });
    return notification.id;
  }

  async deliver(job: SendJob): Promise<void> {
    const n = await this.prisma.notification.findUnique({ where: { id: job.notificationId } });
    if (!n || n.status === 'SENT') return;
    try {
      const html = this.templates.render(job.template, job.data);
      await this.mailer.send({
        to: job.to,
        subject: job.subject,
        html,
        messageId: n.messageId,
        inReplyTo: job.inReplyTo,
        references: job.inReplyTo ? [job.inReplyTo] : undefined,
      });
      await this.prisma.notification.update({
        where: { id: n.id },
        data: { status: 'SENT', sentAt: new Date(), attempts: { increment: 1 } },
      });
    } catch (err) {
      await this.prisma.notification.update({
        where: { id: n.id },
        data: { status: 'FAILED', attempts: { increment: 1 } },
      });
      this.logger.warn({ err: (err as Error).message, notificationId: n.id }, 'notification delivery failed');
      throw err;
    }
  }
}
