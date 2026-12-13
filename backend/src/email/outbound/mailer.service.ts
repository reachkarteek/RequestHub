import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import nodemailer, { Transporter } from 'nodemailer';
import { AppConfig } from '../../common/config/app-config';

import { htmlToText } from './html-to-text';

export { htmlToText };

export interface OutboundMail {
  to: string;
  subject: string;
  html: string;
  text?: string;
  messageId?: string;
  inReplyTo?: string;
  references?: string[];
}

@Injectable()
export class MailerService {
  private readonly transport: Transporter;

  constructor(private readonly config: AppConfig) {
    this.transport = nodemailer.createTransport({
      host: config.get('SMTP_HOST'),
      port: config.get('SMTP_PORT'),
      secure: false,
      ignoreTLS: true,
      // Never let a slow SMTP server hang a job worker.
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 30_000,
    });
  }

  static newMessageId(): string {
    return `<${randomUUID()}@srmp.local>`;
  }

  /** Sends an email and returns its RFC 5322 Message-ID. */
  async send(mail: OutboundMail): Promise<string> {
    const messageId = mail.messageId ?? MailerService.newMessageId();
    await this.transport.sendMail({
      from: this.config.get('MAIL_FROM'),
      to: mail.to,
      subject: mail.subject,
      html: mail.html,
      text: mail.text ?? htmlToText(mail.html),
      messageId,
      inReplyTo: mail.inReplyTo,
      references: mail.references,
    });
    return messageId;
  }
}
