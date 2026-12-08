import { RequestPriority, RequestStatus } from '@app/generated/prisma/enums.js';

export const SLA_HOURS: Record<RequestPriority, number> = {
  [RequestPriority.LOW]: 48,
  [RequestPriority.NORMAL]: 24,
  [RequestPriority.HIGH]: 8,
  [RequestPriority.URGENT]: 2,
};

/** Statuses that count as "active" (mirrors the partial unique index). */
export const ACTIVE_STATUSES: readonly RequestStatus[] = [
  RequestStatus.OPEN,
  RequestStatus.IN_PROGRESS,
  RequestStatus.ESCALATED,
];

export const TRANSITIONS: Record<RequestStatus, readonly RequestStatus[]> = {
  [RequestStatus.OPEN]: [RequestStatus.IN_PROGRESS, RequestStatus.ESCALATED],
  [RequestStatus.IN_PROGRESS]: [
    RequestStatus.ESCALATED,
    RequestStatus.RESOLVED,
  ],
  [RequestStatus.ESCALATED]: [
    RequestStatus.IN_PROGRESS,
    RequestStatus.RESOLVED,
  ],
  [RequestStatus.RESOLVED]: [RequestStatus.CLOSED, RequestStatus.IN_PROGRESS],
  [RequestStatus.CLOSED]: [],
};

export function canTransition(from: RequestStatus, to: RequestStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

/** Moving to RESOLVED/CLOSED, or reopening a RESOLVED request, needs approval. */
export function needsApproval(from: RequestStatus, to: RequestStatus): boolean {
  return (
    to === RequestStatus.RESOLVED ||
    to === RequestStatus.CLOSED ||
    (from === RequestStatus.RESOLVED && to === RequestStatus.IN_PROGRESS)
  );
}

export function dueAtFor(priority: RequestPriority, from = new Date()): Date {
  return new Date(from.getTime() + SLA_HOURS[priority] * 60 * 60 * 1000);
}
