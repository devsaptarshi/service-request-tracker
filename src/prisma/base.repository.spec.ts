import { expect, describe, it } from '@jest/globals';
import { mockFn } from '@app/test-utils.js';
import type { Prisma } from '@app/generated/prisma/client.js';
import { BaseRepository } from '@app/prisma/base.repository.js';

describe('BaseRepository', () => {
  const makeRepository = () => {
    const prisma = { $transaction: mockFn() };
    return { prisma, repository: new BaseRepository(prisma as never) };
  };

  it('adds deletedAt null when looking up an active record', async () => {
    const { repository } = makeRepository();
    const findFirst = mockFn().mockResolvedValue({
      id: 'branch-a',
      deletedAt: null,
    });
    await repository.findActive(findFirst, {
      id: 'branch-a',
      organizationId: 'org-a',
    });
    expect(findFirst).toHaveBeenCalledWith({
      id: 'branch-a',
      organizationId: 'org-a',
      deletedAt: null,
    });
  });

  it('uses a stable cursor and returns the next page cursor', async () => {
    const { repository } = makeRepository();
    const findMany = mockFn().mockResolvedValue([
      { id: 'request-a' },
      { id: 'request-b' },
      { id: 'request-c' },
    ]);
    const page = await repository.paginate(findMany, {
      limit: 2,
      cursor: 'previous',
    });
    expect(findMany).toHaveBeenCalledWith({
      take: 3,
      cursor: 'previous',
      skip: 1,
    });
    expect(page).toEqual({
      data: [{ id: 'request-a' }, { id: 'request-b' }],
      nextCursor: 'request-b',
    });
  });

  it('uses Prisma transaction client for the shared transaction helper', async () => {
    const { prisma, repository } = makeRepository();
    prisma.$transaction.mockImplementation(
      (callback: (tx: object) => unknown) => callback({ tx: true }),
    );
    await expect(
      repository.transaction(async (tx: Prisma.TransactionClient) => tx),
    ).resolves.toEqual({ tx: true });
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });
});
