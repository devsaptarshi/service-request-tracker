import { PasswordHasher } from '@nestjs/authentication';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';
import {
  RequestCategory,
  RequestPriority,
  RequestStatus,
  UserRole,
} from '../src/generated/prisma/enums.js';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error('DATABASE_URL must be set before seeding.');
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: databaseUrl }),
});
const passwordHasher = new PasswordHasher({ logN: 17 });

async function main(): Promise<void> {
  const organization = await prisma.organization.upsert({
    where: { slug: 'acme-training' },
    update: { name: 'Acme Training' },
    create: { name: 'Acme Training', slug: 'acme-training' },
  });

  const hq = await prisma.branch.upsert({
    where: {
      organizationId_name: {
        organizationId: organization.id,
        name: 'Head Office',
      },
    },
    update: { deletedAt: null },
    create: {
      organizationId: organization.id,
      name: 'Head Office',
      address: '100 Example Street',
    },
  });
  const warehouse = await prisma.branch.upsert({
    where: {
      organizationId_name: {
        organizationId: organization.id,
        name: 'Warehouse',
      },
    },
    update: { deletedAt: null },
    create: {
      organizationId: organization.id,
      name: 'Warehouse',
      address: '200 Example Street',
    },
  });

  const accounts = [
    {
      email: 'admin@acme.local',
      fullName: 'Acme Admin',
      role: UserRole.ADMIN,
      password: 'AcmeAdmin2026!',
    },
    {
      email: 'lead@acme.local',
      fullName: 'Branch Lead',
      role: UserRole.LEAD,
      password: 'AcmeLead2026!',
    },
    {
      email: 'associate@acme.local',
      fullName: 'Service Associate',
      role: UserRole.ASSOCIATE,
      password: 'AcmeAssociate2026!',
    },
  ] as const;

  const users = new Map<string, string>();
  for (const account of accounts) {
    const passwordHash = await passwordHasher.hash(account.password);
    const user = await prisma.user.upsert({
      where: { email: account.email },
      update: {
        organizationId: organization.id,
        fullName: account.fullName,
        role: account.role,
        passwordHash,
        deletedAt: null,
      },
      create: {
        organizationId: organization.id,
        email: account.email,
        fullName: account.fullName,
        role: account.role,
        passwordHash,
      },
    });
    users.set(account.email, user.id);
  }

  const adminId = users.get('admin@acme.local')!;
  const leadId = users.get('lead@acme.local')!;
  const associateId = users.get('associate@acme.local')!;

  await prisma.branchMembership.createMany({
    data: [
      { organizationId: organization.id, userId: adminId, branchId: hq.id },
      {
        organizationId: organization.id,
        userId: adminId,
        branchId: warehouse.id,
      },
      { organizationId: organization.id, userId: leadId, branchId: hq.id },
      { organizationId: organization.id, userId: associateId, branchId: hq.id },
    ],
    skipDuplicates: true,
  });

  const team = await prisma.team.upsert({
    where: {
      organizationId_name: {
        organizationId: organization.id,
        name: 'Service Desk',
      },
    },
    update: { scopes: ['report:read'] },
    create: {
      organizationId: organization.id,
      name: 'Service Desk',
      scopes: ['report:read'],
    },
  });
  await prisma.teamMembership.createMany({
    data: [
      { organizationId: organization.id, teamId: team.id, userId: leadId },
      { organizationId: organization.id, teamId: team.id, userId: associateId },
    ],
    skipDuplicates: true,
  });

  const sampleRequestId = '00000000-0000-4000-8000-000000000001';
  await prisma.serviceRequest.upsert({
    where: { id: sampleRequestId },
    update: {},
    create: {
      id: sampleRequestId,
      organizationId: organization.id,
      branchId: hq.id,
      customerId: associateId,
      assignedToId: leadId,
      title: 'Example: conference room Wi-Fi is unavailable',
      description: 'The east conference room cannot connect to the network.',
      category: RequestCategory.NETWORK,
      priority: RequestPriority.HIGH,
      status: RequestStatus.OPEN,
      dueAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    },
  });

  await prisma.comment.upsert({
    where: { id: '00000000-0000-4000-8000-000000000002' },
    update: {},
    create: {
      id: '00000000-0000-4000-8000-000000000002',
      organizationId: organization.id,
      requestId: sampleRequestId,
      authorId: associateId,
      body: 'The issue started this morning; nearby rooms still have Wi-Fi.',
    },
  });

  console.log(
    `Seeded ${organization.name}, two branches, three roles, and a sample request.`,
  );
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
