import { expect, describe, it } from '@jest/globals';
import { mockFn } from '@app/test-utils.js';
import { OverdueRequestsService } from '@app/jobs/overdue-requests.service.js';

describe('OverdueRequestsService', () => {
  it('updates overdue items and writes matching tenant audit entries in one transaction', async () => {
    const createMany = mockFn().mockResolvedValue({ count: 1 });
    const queryRaw = mockFn().mockResolvedValue([
      { id: 'request-a', organization_id: 'org-a', branch_id: 'branch-a' },
    ]);
    const prisma = {
      $transaction: (callback: (tx: unknown) => unknown) =>
        callback({ $queryRaw: queryRaw, auditLog: { createMany } }),
    } as never;
    const service = new OverdueRequestsService(prisma);
    const now = new Date('2026-12-07T00:00:00Z');
    await expect(service.flagOverdue(now)).resolves.toBe(1);
    expect(queryRaw).toHaveBeenCalledTimes(1);
    expect(createMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: [
          expect.objectContaining({
            organizationId: 'org-a',
            branchId: 'branch-a',
            entityType: 'service_request',
            entityId: 'request-a',
            action: 'request.marked_overdue',
          }),
        ],
      }),
    );
  });

  it('skips audit insertion when no request is newly overdue', async () => {
    const createMany = mockFn();
    const prisma = {
      $transaction: (callback: (tx: unknown) => unknown) =>
        callback({
          $queryRaw: mockFn().mockResolvedValue([]),
          auditLog: { createMany },
        }),
    } as never;
    await expect(
      new OverdueRequestsService(prisma).flagOverdue(),
    ).resolves.toBe(0);
    expect(createMany).not.toHaveBeenCalled();
  });
});
