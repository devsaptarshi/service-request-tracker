import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { QueueModule } from '@app/jobs/queue.module.js';
import { ESCALATION_QUEUE } from '@app/jobs/escalation-queue.service.js';
import { EscalationQueueService } from '@app/jobs/escalation-queue.service.js';
import { EscalationEventListener } from '@app/jobs/escalation-event.listener.js';

@Module({
  imports: [QueueModule, BullModule.registerQueue({ name: ESCALATION_QUEUE })],
  providers: [EscalationQueueService, EscalationEventListener],
  exports: [EscalationQueueService],
})
export class JobsModule {}
