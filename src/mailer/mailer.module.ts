import { Module } from '@nestjs/common';
import { MailerService } from '@app/mailer/mailer.service.js';

@Module({
  providers: [MailerService],
  exports: [MailerService],
})
export class MailerModule {}
