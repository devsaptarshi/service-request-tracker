import { ForbiddenException, NotFoundException } from '@nestjs/common';
import type { CookieOptions, Request } from 'express';

const sessionLifetime = 14 * 24 * 60 * 60 * 1000;

export function browserSession(
  request: Request,
  workspace: string,
  production: boolean,
) {
  if (workspace !== 'portal' && workspace !== 'desk')
    throw new NotFoundException();

  // Browser requests use the same origin as the UI. The Vite proxy preserves
  // Host, and production trusts the TLS gateway for the original protocol.
  const expected = new URL(request.protocol + '://' + request.headers.host);
  if (
    request.get('origin') !== expected.origin ||
    request.get('x-acme-session') !== 'browser'
  ) {
    throw new ForbiddenException(
      'Browser session requests must use the workspace origin.',
    );
  }

  // Cookies ignore ports. Include the port so Vite and the built preview can
  // use independent sessions even when both run on localhost.
  const name = 'acme_session_' + (expected.port || request.protocol);
  const options: CookieOptions = {
    httpOnly: true,
    sameSite: 'strict',
    secure: production || request.secure,
    path: '/api/auth/browser/' + workspace,
  };
  const token = request.headers.cookie
    ?.split(';')
    .map((cookie) => cookie.trim())
    .find((cookie) => cookie.startsWith(name + '='))
    ?.slice(name.length + 1);
  return {
    name,
    options,
    token: token && /^[a-zA-Z0-9._~-]{32,512}$/.test(token) ? token : undefined,
  };
}

export const browserSessionLifetime = sessionLifetime;
