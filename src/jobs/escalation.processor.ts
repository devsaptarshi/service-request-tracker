import { Logger } from '@nestjs/common';
import { Processor, WorkerHost } from '@nestjs/bullmq';
import type { Job } from 'bullmq';
import {
  ESCALATION_QUEUE,
  type EscalationEmailJob,
} from '@app/jobs/escalation-queue.service.js';
import { MailerService } from '@app/mailer/mailer.service.js';

@Processor(ESCALATION_QUEUE)
export class EscalationProcessor extends WorkerHost {
  private readonly logger = new Logger(EscalationProcessor.name);

  constructor(private readonly mailer: MailerService) {
    super();
  }

  async process(job: Job<EscalationEmailJob>): Promise<void> {
    if (job.name !== 'send-escalation-email') {
      throw new Error(`Unsupported escalation job: ${job.name}`);
    }

    try {
      await this.mailer.sendEscalationEmail(job.data);
    } catch (error) {
      this.logger.error(
        `Escalation email failed for request ${job.data.requestId}`,
        error instanceof Error ? error.stack : undefined,
      );
      throw error;
    }
  }
}
