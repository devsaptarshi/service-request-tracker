import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@app/generated/prisma/client.js';
import { PrismaService } from '@app/prisma/prisma.service.js';
import { BranchAccessService } from '@app/branches/branch-access.service.js';
import type { AuthUser } from '@app/auth/auth.types.js';
import type {
  CreateBranchDto,
  UpdateBranchDto,
} from '@app/branches/branches.dto.js';

@Injectable()
export class BranchesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: BranchAccessService,
  ) {}

  list(user: AuthUser) {
    return this.prisma.branch.findMany({
      where: this.access.where(user),
      orderBy: { name: 'asc' },
      select: {
        id: true,
        name: true,
        address: true,
        createdAt: true,
      },
    });
  }

  async create(user: AuthUser, input: CreateBranchDto) {
    try {
      return await this.prisma.branch.create({
        data: { ...input, organizationId: user.organizationId },
        select: { id: true, name: true, address: true, createdAt: true },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('A branch with that name already exists.');
      }
      throw error;
    }
  }

  async findOne(user: AuthUser, branchId: string) {
    if (!this.access.canAccess(user, branchId)) {
      throw new NotFoundException('Branch not found.');
    }

    const branch = await this.prisma.branch.findFirst({
      where: {
        id: branchId,
        organizationId: user.organizationId,
        deletedAt: null,
      },
      select: { id: true, name: true, address: true, createdAt: true },
    });

    if (!branch) {
      throw new NotFoundException('Branch not found.');
    }

    return branch;
  }

  async update(user: AuthUser, branchId: string, input: UpdateBranchDto) {
    await this.findOne(user, branchId);
    try {
      return await this.prisma.branch.update({
        where: { id: branchId },
        data: input,
        select: { id: true, name: true, address: true, createdAt: true },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('A branch with that name already exists.');
      }
      throw error;
    }
  }

  async archive(user: AuthUser, branchId: string): Promise<void> {
    await this.findOne(user, branchId);
    await this.prisma.branch.update({
      where: { id: branchId },
      data: { deletedAt: new Date() },
    });
  }
}
