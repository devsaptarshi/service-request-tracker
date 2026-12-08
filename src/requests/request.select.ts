import type { Prisma } from '@app/generated/prisma/client.js';

/**
 * Explicit response shape for service requests. Never return raw rows:
 * tenant IDs, soft-delete markers and internal columns stay server-side.
 */
export const requestSelect = {
  id: true,
  branchId: true,
  title: true,
  description: true,
  category: true,
  priority: true,
  status: true,
  dueAt: true,
  escalatedAt: true,
  overdueAt: true,
  createdAt: true,
  updatedAt: true,
  branch: { select: { id: true, name: true } },
  customer: { select: { id: true, fullName: true } },
  assignedTo: { select: { id: true, fullName: true } },
} satisfies Prisma.ServiceRequestSelect;

export const commentSelect = {
  id: true,
  requestId: true,
  body: true,
  createdAt: true,
  author: { select: { id: true, fullName: true } },
} satisfies Prisma.CommentSelect;
