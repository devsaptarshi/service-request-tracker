import { ConflictException, NotFoundException } from '@nestjs/common';
import { describe, expect, it } from '@jest/globals';
import { Prisma } from '@app/generated/prisma/client.js';
import { ApiExceptionFilter } from '@app/http/api-exception.filter.js';
import { mockFn } from '@app/test-utils.js';

function run(exception: unknown, requestId?: string) {
  const json = mockFn();
  const setHeader = mockFn();
  const response = { setHeader, status: mockFn().mockReturnValue({ json }) };
  const request = {
    method: 'GET',
    path: '/api/x',
    header: (name: string) => (name === 'x-request-id' ? requestId : undefined),
  };
  new ApiExceptionFilter().catch(exception, {
    switchToHttp: () => ({
      getRequest: () => request,
      getResponse: () => response,
    }),
  } as never);
  return {
    body: json.mock.calls[0]?.[0],
    status: response.status.mock.calls[0]?.[0],
    setHeader,
  };
}
const prismaError = (code: string) =>
  new Prisma.PrismaClientKnownRequestError('boom', {
    code,
    clientVersion: 't',
  });

describe('ApiExceptionFilter', () => {
  it('maps unique violations to 409 and missing records to 404', () => {
    expect(run(prismaError('P2002')).status).toBe(409);
    expect(run(prismaError('P2025')).status).toBe(404);
  });

  it('hides the details of unknown errors behind a safe 500', () => {
    const { status, body } = run(new Error('secret connection string'));
    expect(status).toBe(500);
    expect(body.message).toBe('An unexpected error occurred.');
    expect(JSON.stringify(body)).not.toContain('secret');
  });

  it('keeps messages for expected 4xx errors', () => {
    expect(run(new NotFoundException('Request not found')).body.message).toBe(
      'Request not found',
    );
    expect(run(new ConflictException('dup')).body.code).toBe('conflict');
  });

  it('honours a well-formed incoming X-Request-Id and ignores a malicious one', () => {
    expect(run(new Error('x'), 'trace-12345678').body.requestId).toBe(
      'trace-12345678',
    );
    expect(run(new Error('x'), 'a b\nc').body.requestId).not.toBe('a b\nc');
  });
});
