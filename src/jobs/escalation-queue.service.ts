import { Injectable } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import type { Queue } from 'bullmq';

export const ESCALATION_QUEUE = 'request-escalations';

export interface EscalationEmailJob {
  requestId: string;
  requestTitle: string;
  branchName: string;
  organizationName: string;
  recipientEmail: string;
  escalatedAt: string;
}

@Injectable()
export class EscalationQueueService {
  constructor(
    @InjectQueue(ESCALATION_QUEUE)
    private readonly queue: Queue<EscalationEmailJob>,
  ) {}

  async enqueue(job: EscalationEmailJob): Promise<void> {
    const recipientKey = job.recipientEmail
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '-');
    await this.queue.add('send-escalation-email', job, {
      jobId: `escalation-${job.requestId}-${Date.parse(job.escalatedAt)}-${recipientKey}`,
      attempts: 5,
      backoff: { type: 'exponential', delay: 1000 },
      removeOnComplete: { age: 60 * 60, count: 1000 },
      removeOnFail: { age: 7 * 24 * 60 * 60 },
    });
  }
}
