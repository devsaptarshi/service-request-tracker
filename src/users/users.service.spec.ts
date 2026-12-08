import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { describe, expect, it } from '@jest/globals';
import { UserRole } from '@app/generated/prisma/enums.js';
import { BranchAccessService } from '@app/branches/branch-access.service.js';
import { UsersService } from '@app/users/users.service.js';
import { authUser, mockFn } from '@app/test-utils.js';

const admin = authUser({
  id: 'admin-a',
  role: UserRole.ADMIN,
  branchIds: ['branch-a'],
});
// A non-admin who was (hypothetically) delegated user:manage.
const delegate = authUser({
  id: 'delegate-a',
  role: UserRole.ASSOCIATE,
  scopes: ['user:manage'],
});

function makeService(
  target: { id: string; role: UserRole } | null,
  otherAdmins = 1,
) {
  const tx = {
    $queryRaw: mockFn().mockResolvedValue([
      { id: target?.id ?? 'x' },
      ...Array.from({ length: otherAdmins }, (_, i) => ({
        id: `other-admin-${i}`,
      })),
    ]),
    user: {
      update: mockFn().mockResolvedValue({ id: target?.id }),
      create: mockFn(),
    },
    branchMembership: { deleteMany: mockFn(), createMany: mockFn() },
  };
  const prisma = {
    user: {
      findFirst: mockFn().mockResolvedValue(
        target && { ...target, branchMemberships: [{ branchId: 'branch-a' }] },
      ),
    },
    branch: { count: mockFn().mockResolvedValue(1) },
    $transaction: mockFn().mockImplementation(async (cb: any) => cb(tx)),
  };
  const auth = {
    hashPassword: mockFn().mockResolvedValue('h'),
    logoutAll: mockFn(),
  };
  const permissions = { invalidateUser: mockFn() };
  const service = new UsersService(
    prisma as never,
    auth as never,
    new BranchAccessService(),
    permissions as never,
  );
  return { service, tx, auth, permissions };
}

describe('UsersService privilege rules', () => {
  it('stops a user:manage delegate from promoting themselves to ADMIN', async () => {
    const { service } = makeService({
      id: 'delegate-a',
      role: UserRole.ASSOCIATE,
    });
    await expect(
      service.update(delegate, 'delegate-a', { role: UserRole.ADMIN }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('stops anyone changing their own role, even an admin', async () => {
    const { service } = makeService({ id: 'admin-a', role: UserRole.ADMIN });
    await expect(
      service.update(admin, 'admin-a', { role: UserRole.ASSOCIATE }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('stops a delegate from creating a privileged account or editing a lead/admin', async () => {
    const { service } = makeService({ id: 'lead-1', role: UserRole.LEAD });
    await expect(
      service.create(delegate, {
        email: 'x@example.test',
        fullName: 'X Y',
        password: 'a-long-password',
        role: UserRole.ADMIN,
        branchIds: [],
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      service.update(delegate, 'lead-1', { fullName: 'New Name' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('refuses to demote the last admin', async () => {
    const { service } = makeService({ id: 'admin-b', role: UserRole.ADMIN }, 0);
    await expect(
      service.update(admin, 'admin-b', { role: UserRole.LEAD }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('refuses to archive the last admin, with the check inside the transaction', async () => {
    const { service, tx } = makeService(
      { id: 'admin-b', role: UserRole.ADMIN },
      0,
    );
    await expect(service.archive(admin, 'admin-b')).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
    expect(tx.user.update).not.toHaveBeenCalled();
  });

  it('archives an admin when another one remains, and revokes their sessions', async () => {
    const { service, auth, permissions } = makeService(
      { id: 'admin-b', role: UserRole.ADMIN },
      1,
    );
    await service.archive(admin, 'admin-b');
    expect(auth.logoutAll).toHaveBeenCalledWith('admin-b');
    expect(permissions.invalidateUser).toHaveBeenCalledWith('admin-b', 'org-a');
  });

  it('reports users outside the caller scope as not found', async () => {
    const { service } = makeService(null);
    await expect(
      service.update(admin, 'ghost', { fullName: 'Zed' }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
