import type { Method, Payload } from './types';

interface Tokens {
  accessToken: string;
  refreshToken: string;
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
) {
  try {
    return await fetch('/api' + path, {
      method,
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
      signal: AbortSignal.timeout(35_000),
      headers: {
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

async function readTokens(response: Response): Promise<Tokens> {
  const result = await read<Partial<Tokens>>(response);
  if (
    typeof result.accessToken !== 'string' ||
    !result.accessToken ||
    typeof result.refreshToken !== 'string' ||
    !result.refreshToken
  ) {
    throw Error('The service returned an invalid session.');
  }
  return { accessToken: result.accessToken, refreshToken: result.refreshToken };
}

export function createClient(onExpired: () => void) {
  let tokens: Tokens | undefined;
  let rotation: Promise<Tokens> | undefined;
  let sessionVersion = 0;

  function expire(current: Tokens) {
    if (tokens === current) {
      tokens = undefined;
      onExpired();
    }
    return new ApiError(401, 'Session expired. Sign in again.');
  }

  async function rotate(current: Tokens): Promise<Tokens> {
    const response = await send('/auth/refresh', 'POST', {
      refreshToken: current.refreshToken,
    });
    if (response.status === 401) throw expire(current);
    const renewed = await readTokens(response);
    if (tokens === current) tokens = renewed;
    return renewed;
  }

  async function api<T = void>(
    path: string,
    method: Method = 'GET',
    data?: Payload,
  ): Promise<T> {
    const previous = tokens;
    const version = sessionVersion;
    let response = await send(path, method, data, previous?.accessToken);
    if (version !== sessionVersion) throw new ApiError(401, 'Session changed.');
    if (response.status === 401 && previous && tokens) {
      if (tokens === previous) {
        rotation ??= rotate(previous).finally(() => {
          rotation = undefined;
        });
        await rotation;
      }
      if (version !== sessionVersion)
        throw new ApiError(401, 'Session changed.');
      const current = tokens;
      if (!current) throw expire(previous);
      response = await send(path, method, data, current.accessToken);
      if (version !== sessionVersion)
        throw new ApiError(401, 'Session changed.');
      if (response.status === 401) throw expire(current);
    }
    const result = await read<T>(response);
    if (version !== sessionVersion) throw new ApiError(401, 'Session changed.');
    return result;
  }

  return {
    api,
    async login(data: Payload) {
      const version = ++sessionVersion;
      const next = await readTokens(await send('/auth/login', 'POST', data));
      if (version === sessionVersion) tokens = next;
    },
    async logout() {
      sessionVersion++;
      const current = tokens;
      const pending = rotation;
      tokens = undefined;
      const latest = (await pending?.catch(() => undefined)) ?? current;
      if (latest) {
        await read(
          await send(
            '/auth/logout',
            'POST',
            {
              refreshToken: latest.refreshToken,
            },
            latest.accessToken,
          ),
        );
      }
    },
  };
}
