import { Module } from '@nestjs/common';
import { AppConfig } from '../common/config/app-config';
import { TicketsModule } from '../tickets/tickets.module';
import { InboundMailSource, NoInboundSource } from './inbound/inbound-mail-source';
import { MailhogApiSource } from './inbound/mailhog-api.source';
import { ImapSource } from './inbound/imap.source';
import { IntakeProcessor } from './inbound/intake.processor';
import { EmailIntakeJob } from './inbound/intake.job';
import { InboundEmailsController } from './inbound/inbound-emails.controller';
import { TicketEventsListener } from './notifications/ticket-events.listener';

@Module({
  imports: [TicketsModule],
  controllers: [InboundEmailsController],
  providers: [
    {
      provide: InboundMailSource,
      inject: [AppConfig],
      useFactory: (config: AppConfig): InboundMailSource => {
        switch (config.get('INBOUND_SOURCE')) {
          case 'imap':
            return new ImapSource({
              host: config.get('IMAP_HOST') ?? 'localhost',
              port: config.get('IMAP_PORT') ?? 993,
              user: config.get('IMAP_USER') ?? '',
              password: config.get('IMAP_PASSWORD') ?? '',
            });
          case 'none':
            return new NoInboundSource();
          default:
            return new MailhogApiSource(config.get('MAILHOG_API_URL'), config.get('SUPPORT_ADDRESS'));
        }
      },
    },
    IntakeProcessor,
    EmailIntakeJob,
    TicketEventsListener,
  ],
  exports: [IntakeProcessor, EmailIntakeJob],
})
export class EmailIntakeModule {}
