import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { EscalationQueueService } from '@app/jobs/escalation-queue.service.js';
import type { RequestEscalatedEvent } from '@app/jobs/escalation-event.js';

@Injectable()
export class EscalationEventListener {
  constructor(private readonly queue: EscalationQueueService) {}

  @OnEvent('service-request.escalated', { async: true, suppressErrors: false })
  async enqueueEmail(event: RequestEscalatedEvent): Promise<void> {
    await Promise.all(
      event.recipientEmails.map((recipientEmail) =>
        this.queue.enqueue({
          requestId: event.requestId,
          requestTitle: event.requestTitle,
          branchName: event.branchName,
          organizationName: event.organizationName,
          escalatedAt: event.escalatedAt,
          recipientEmail,
        }),
      ),
    );
  }
}
