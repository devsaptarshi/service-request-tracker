import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { OverdueRequestsService } from '@app/jobs/overdue-requests.service.js';

@Injectable()
export class OverdueRequestsScheduler {
  private readonly logger = new Logger(OverdueRequestsScheduler.name);

  constructor(private readonly overdueRequests: OverdueRequestsService) {}

  @Cron(CronExpression.EVERY_DAY_AT_MIDNIGHT, { timeZone: 'UTC' })
  async flagOverdueRequests(): Promise<void> {
    const count = await this.overdueRequests.flagOverdue();
    this.logger.log(`Flagged ${count} overdue service request(s).`);
  }
}
