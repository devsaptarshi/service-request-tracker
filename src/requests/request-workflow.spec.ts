import { describe, expect, it } from '@jest/globals';
import { RequestPriority, RequestStatus } from '@app/generated/prisma/enums.js';
import {
  canTransition,
  dueAtFor,
  needsApproval,
} from '@app/requests/request-workflow.js';

const S = RequestStatus;

describe('request workflow', () => {
  it.each([
    [S.OPEN, S.IN_PROGRESS, true],
    [S.OPEN, S.RESOLVED, false],
    [S.IN_PROGRESS, S.RESOLVED, true],
    [S.RESOLVED, S.CLOSED, true],
    [S.RESOLVED, S.IN_PROGRESS, true],
    [S.CLOSED, S.IN_PROGRESS, false],
    [S.ESCALATED, S.OPEN, false],
  ])('%s -> %s allowed=%s', (from, to, allowed) => {
    expect(canTransition(from, to)).toBe(allowed);
  });

  it('needs approval to resolve, close or reopen', () => {
    expect(needsApproval(S.IN_PROGRESS, S.RESOLVED)).toBe(true);
    expect(needsApproval(S.RESOLVED, S.CLOSED)).toBe(true);
    expect(needsApproval(S.RESOLVED, S.IN_PROGRESS)).toBe(true);
    expect(needsApproval(S.OPEN, S.IN_PROGRESS)).toBe(false);
  });

  it.each([
    [RequestPriority.LOW, 48],
    [RequestPriority.NORMAL, 24],
    [RequestPriority.HIGH, 8],
    [RequestPriority.URGENT, 2],
  ])('%s priority has a %ih SLA', (priority, hours) => {
    const from = new Date('2026-12-07T00:00:00Z');
    expect(dueAtFor(priority, from).getTime() - from.getTime()).toBe(
      hours * 3600_000,
    );
  });
});
