import { Global, Module } from '@nestjs/common';
import { MailerService } from './outbound/mailer.service';
import { TemplateService } from './outbound/template.service';
import { NotificationsService } from './notifications/notifications.service';

@Global()
@Module({
  providers: [MailerService, TemplateService, NotificationsService],
  exports: [MailerService, TemplateService, NotificationsService],
})
export class EmailModule {}
