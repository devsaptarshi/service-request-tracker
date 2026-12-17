import type { Method, Payload } from './types';

type Workspace = 'portal' | 'desk';

interface Session {
  token: string;
  subject: string;
}

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function send(
  path: string,
  method: Method,
  body?: Payload,
  token?: string,
  browserSession = false,
) {
  try {
    return await fetch('/api' + path, {
      method,
      cache: 'no-store',
      credentials: browserSession ? 'same-origin' : 'omit',
      redirect: 'error',
      signal: AbortSignal.timeout(35_000),
      headers: {
        ...(browserSession ? { 'X-Acme-Session': 'browser' } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'TimeoutError') {
      throw Error(
        'The service timed out. Check the request before trying again.',
      );
    }
    throw Error(
      'Could not reach the service. Check your connection and try again.',
    );
  }
}

async function read<T>(response: Response): Promise<T> {
  if (response.status === 204) return undefined as T;
  const result: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message =
      result &&
      typeof result === 'object' &&
      'message' in result &&
      typeof result.message === 'string'
        ? result.message
        : 'The service could not complete the request. Try again.';
    throw new ApiError(response.status, message);
  }
  if (result === null) throw Error('The service returned an invalid response.');
  return result as T;
}

async function readSession(response: Response): Promise<Session> {
  const result = await read<{ accessToken?: unknown }>(response);
  if (typeof result?.accessToken !== 'string')
    throw Error('Invalid session response.');
  const token = result.accessToken;
  const encoded = token.split('.')[1] ?? '';
  try {
    // Used only to avoid retrying an old tab’s request under another account.
    // The server verifies signatures and authorization on every protected call.
    const { sub }: { sub?: unknown } = JSON.parse(
      atob(encoded.replaceAll('-', '+').replaceAll('_', '/')),
    );
    if (typeof sub === 'string' && sub) return { token, subject: sub };
  } catch {
    // Discard the malformed session response.
  }
  throw Error('Invalid session response.');
}

export function createClient(workspace: Workspace, onExpired: () => void) {
  const prefix = '/auth/browser/' + workspace;
  const lock = 'acme-session-' + workspace;
  let current: Session | undefined;
  let rotation: Promise<Session> | undefined;
  let version = 0;
  let channel: BroadcastChannel | undefined;

  function browserRequest(action: string, data?: Payload) {
    const operation = () =>
      send(prefix + '/' + action, 'POST', data, undefined, true);
    return globalThis.navigator?.locks
      ? navigator.locks.request(lock, operation)
      : operation();
  }

  function invalidate() {
    version++;
    current = undefined;
    onExpired();
  }

  function assertVersion(expected: number) {
    if (expected !== version) throw new ApiError(401, 'Session changed.');
  }

  async function api<T = void>(
    path: string,
    method: Method = 'GET',
    data?: Payload,
  ): Promise<T> {
    const previous = current;
    const expected = version;
    let response = await send(path, method, data, previous?.token);
    assertVersion(expected);
    if (response.status === 401 && previous) {
      if (current === previous) {
        rotation ??= (async () => {
          try {
            const renewed = await readSession(await browserRequest('refresh'));
            assertVersion(expected);
            if (renewed.subject !== previous.subject) {
              throw new ApiError(
                401,
                'The active account changed. Reload to continue.',
              );
            }
            current = renewed;
            return renewed;
          } catch (error) {
            if (
              expected === version &&
              error instanceof ApiError &&
              error.status === 401
            )
              invalidate();
            throw error;
          }
        })().finally(() => {
          rotation = undefined;
        });
        await rotation;
      }
      assertVersion(expected);
      response = await send(path, method, data, current?.token);
      assertVersion(expected);
      if (response.status === 401) {
        invalidate();
        throw new ApiError(401, 'Session expired. Sign in again.');
      }
    }
    const result = await read<T>(response);
    assertVersion(expected);
    return result;
  }

  return {
    api,
    subscribe() {
      if (
        typeof window === 'undefined' ||
        typeof BroadcastChannel === 'undefined'
      )
        return;
      channel = new BroadcastChannel(lock);
      channel.onmessage = () => invalidate();
      return () => {
        channel?.close();
        channel = undefined;
      };
    },
    async restore() {
      const expected = version;
      const response = await browserRequest('refresh');
      if (response.status === 401) return false;
      const session = await readSession(response);
      assertVersion(expected);
      current = session;
      return true;
    },
    async login(data: Payload) {
      const expected = ++version;
      const session = await readSession(await browserRequest('login', data));
      assertVersion(expected);
      current = session;
      channel?.postMessage('changed');
    },
    async logout() {
      version++;
      current = undefined;
      // A refresh already holding the lock must finish writing its cookie
      // before sign-out revokes and clears the browser session.
      await rotation?.catch(() => undefined);
      await read(await browserRequest('logout'));
      channel?.postMessage('changed');
    },
  };
}
