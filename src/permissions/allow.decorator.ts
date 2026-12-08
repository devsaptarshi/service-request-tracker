import { SetMetadata } from '@nestjs/common';
import type { ScopeName } from '@app/permissions/scopes.js';

export const REQUIRED_SCOPES = 'requiredScopes';

/** Require every listed scope. Typed so a misspelled scope fails to compile. */
export const Allow = (...scopes: ScopeName[]) =>
  SetMetadata(REQUIRED_SCOPES, scopes);
