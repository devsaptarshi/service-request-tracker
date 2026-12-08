import { expect, describe, it } from '@jest/globals';
import { GatewayTimeoutException } from '@nestjs/common';
import { NEVER, lastValueFrom, of } from 'rxjs';
import { TimeoutInterceptor } from '@app/http/timeout.interceptor.js';

describe('TimeoutInterceptor', () => {
  it('passes through an ordinary response', async () => {
    const interceptor = new TimeoutInterceptor();
    await expect(
      lastValueFrom(
        interceptor.intercept({} as never, { handle: () => of('ok') } as never),
      ),
    ).resolves.toBe('ok');
  });

  it('converts a timed-out handler into a 504 response', async () => {
    const interceptor = new TimeoutInterceptor({ get: () => 1 } as never);
    await expect(
      lastValueFrom(
        interceptor.intercept({} as never, { handle: () => NEVER } as never),
      ),
    ).rejects.toBeInstanceOf(GatewayTimeoutException);
  });
});
