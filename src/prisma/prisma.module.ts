import { Module } from '@nestjs/common';
import { PrismaService } from '@app/prisma/prisma.service.js';
import { BaseRepository } from '@app/prisma/base.repository.js';

@Module({
  providers: [PrismaService, BaseRepository],
  exports: [PrismaService, BaseRepository],
})
export class PrismaModule {}
