import { Injectable } from '@nestjs/common';
import type { Prisma } from '@app/generated/prisma/client.js';
import { PrismaService } from '@app/prisma/prisma.service.js';

export interface CursorPageOptions {
  limit: number;
  cursor?: string;
}

export interface CursorPage<T> {
  data: T[];
  nextCursor: string | null;
}

@Injectable()
export class BaseRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findActive<T>(
    findFirst: (where: Record<string, unknown>) => Promise<T | null>,
    where: Record<string, unknown>,
  ): Promise<T | null> {
    return findFirst({ ...where, deletedAt: null });
  }

  async paginate<T extends { id: string }>(
    findMany: (options: {
      take: number;
      cursor?: string;
      skip?: number;
    }) => Promise<T[]>,
    options: CursorPageOptions,
  ): Promise<CursorPage<T>> {
    const limit = Math.min(Math.max(options.limit, 1), 100);
    const rows = await findMany({
      take: limit + 1,
      ...(options.cursor ? { cursor: options.cursor, skip: 1 } : {}),
    });
    const hasMore = rows.length > limit;
    const data = hasMore ? rows.slice(0, limit) : rows;
    return {
      data,
      nextCursor: hasMore ? (data[data.length - 1]?.id ?? null) : null,
    };
  }

  transaction<T>(
    callback: (transaction: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    return this.prisma.$transaction(callback);
  }
}
