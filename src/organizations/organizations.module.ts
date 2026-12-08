import { Module } from '@nestjs/common';
import { PrismaModule } from '@app/prisma/prisma.module.js';
import { OrganizationsController } from '@app/organizations/organizations.controller.js';
import { OrganizationsService } from '@app/organizations/organizations.service.js';

@Module({
  imports: [PrismaModule],
  controllers: [OrganizationsController],
  providers: [OrganizationsService],
  exports: [OrganizationsService],
})
export class OrganizationsModule {}
