import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';
import type { EscalationEmailJob } from '@app/jobs/escalation-queue.service.js';

@Injectable()
export class MailerService {
  private readonly logger = new Logger(MailerService.name);
  private readonly transport: Transporter;
  private readonly from: string;

  constructor(config: ConfigService) {
    const user = config.get<string>('SMTP_USER');
    const pass = config.get<string>('SMTP_PASSWORD');
    if (Boolean(user) !== Boolean(pass))
      throw new Error('Configure both SMTP credentials.');
    const port = config.getOrThrow<number>('SMTP_PORT');
    this.transport = nodemailer.createTransport({
      host: config.getOrThrow<string>('SMTP_HOST'),
      port,
      secure: port === 465,
      requireTLS:
        port !== 465 &&
        (Boolean(user) || config.get('SMTP_REQUIRE_TLS') === 'true'),
      ...(user && pass ? { auth: { user, pass } } : {}),
    });
    this.from = config.getOrThrow<string>('SMTP_FROM');
  }

  async sendEscalationEmail(job: EscalationEmailJob): Promise<void> {
    const result = await this.transport.sendMail({
      from: this.from,
      to: job.recipientEmail,
      subject: `Escalated service request: ${job.requestTitle}`,
      text: [
        `A service request was escalated for ${job.organizationName}.`,
        '',
        `Request: ${job.requestTitle}`,
        `Branch: ${job.branchName}`,
        `Reference: ${job.requestId}`,
        '',
        'Please review it in the Service Request Tracker.',
      ].join('\n'),
    });
    this.logger.log('Escalation email sent', {
      requestId: job.requestId,
      messageId: result.messageId,
    });
  }
}
