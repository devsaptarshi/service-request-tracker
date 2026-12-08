import { stdin } from 'node:process';
import { PasswordHasher } from '@nestjs/authentication';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { z } from 'zod';

// Accept credentials on stdin so they need not appear in argv or the image.
let input = '';
for await (const chunk of stdin) input += chunk.toString();
const tenant = z
  .object({
    organization: z.string().min(1).max(160),
    slug: z
      .string()
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
      .max(120),
    branch: z.string().min(1).max(160),
    email: z.email().transform((v) => v.toLowerCase()),
    fullName: z.string().min(2).max(160),
    password: z.string().min(16).max(128),
  })
  .parse(JSON.parse(input));
const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});
try {
  const passwordHash = await new PasswordHasher({ logN: 17 }).hash(
    tenant.password,
  );
  await prisma.$transaction(async (tx) => {
    const org = await tx.organization.create({
      data: { name: tenant.organization, slug: tenant.slug },
    });
    const branch = await tx.branch.create({
      data: { organizationId: org.id, name: tenant.branch },
    });
    const admin = await tx.user.create({
      data: {
        organizationId: org.id,
        fullName: tenant.fullName,
        email: tenant.email,
        passwordHash,
        role: 'ADMIN',
      },
    });
    await tx.branchMembership.create({
      data: { organizationId: org.id, branchId: branch.id, userId: admin.id },
    });
  });
  console.log('Organization, branch and administrator created.');
} finally {
  await prisma.$disconnect();
}
