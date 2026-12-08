import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '@app/prisma/prisma.service.js';
import type { AuthUser } from '@app/auth/auth.types.js';
import type { UpdateOrganizationDto } from '@app/organizations/organizations.dto.js';

@Injectable()
export class OrganizationsService {
  constructor(private readonly prisma: PrismaService) {}

  async current(user: AuthUser) {
    const organization = await this.prisma.organization.findUnique({
      where: { id: user.organizationId },
      select: { id: true, name: true, slug: true, createdAt: true },
    });

    if (!organization) {
      throw new NotFoundException('Organization not found.');
    }

    return organization;
  }

  async updateCurrent(user: AuthUser, input: UpdateOrganizationDto) {
    return this.prisma.organization.update({
      where: { id: user.organizationId },
      data: input,
      select: { id: true, name: true, slug: true, createdAt: true },
    });
  }
}
