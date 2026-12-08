import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { BullModule } from '@nestjs/bullmq';
import { ScheduleModule } from '@nestjs/schedule';
import { validateEnvironment } from '@app/config/environment.js';
import { ESCALATION_QUEUE } from '@app/jobs/escalation-queue.service.js';
import { EscalationProcessor } from '@app/jobs/escalation.processor.js';
import { OverdueRequestsScheduler } from '@app/jobs/overdue-requests.scheduler.js';
import { OverdueRequestsService } from '@app/jobs/overdue-requests.service.js';
import { QueueModule } from '@app/jobs/queue.module.js';
import { MailerModule } from '@app/mailer/mailer.module.js';
import { PrismaModule } from '@app/prisma/prisma.module.js';
import { RedisModule } from '@app/redis/redis.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnvironment }),
    ScheduleModule.forRoot(),
    QueueModule,
    BullModule.registerQueue({ name: ESCALATION_QUEUE }),
    PrismaModule,
    RedisModule,
    MailerModule,
  ],
  providers: [
    EscalationProcessor,
    OverdueRequestsScheduler,
    OverdueRequestsService,
  ],
})
export class WorkerModule {}
