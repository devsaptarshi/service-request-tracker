import { expect, describe, it } from '@jest/globals';
import { mockFn } from '@app/test-utils.js';
import { EscalationEventListener } from '@app/jobs/escalation-event.listener.js';

describe('EscalationEventListener', () => {
  it('turns each escalation recipient into a queue job', async () => {
    const enqueue = mockFn().mockResolvedValue(undefined);
    const listener = new EscalationEventListener({ enqueue } as never);
    await listener.enqueueEmail({
      requestId: 'request-a',
      requestTitle: 'Wi-Fi is unavailable',
      branchName: 'Head Office',
      organizationName: 'Acme Training',
      escalatedAt: '2026-12-07T10:00:00.000Z',
      recipientEmails: ['lead@example.test', 'admin@example.test'],
    });
    expect(enqueue).toHaveBeenCalledTimes(2);
    expect(enqueue).toHaveBeenCalledWith(
      expect.objectContaining({
        requestId: 'request-a',
        recipientEmail: 'lead@example.test',
        escalatedAt: '2026-12-07T10:00:00.000Z',
      }),
    );
  });

  it('does not enqueue a job when the tenant has no escalation recipient', async () => {
    const enqueue = mockFn();
    const listener = new EscalationEventListener({ enqueue } as never);
    await listener.enqueueEmail({
      requestId: 'request-a',
      requestTitle: 'Wi-Fi is unavailable',
      branchName: 'Head Office',
      organizationName: 'Acme Training',
      escalatedAt: '2026-12-07T10:00:00.000Z',
      recipientEmails: [],
    });
    expect(enqueue).not.toHaveBeenCalled();
  });
});
