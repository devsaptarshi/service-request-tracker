import type { UserRole } from '@app/generated/prisma/enums.js';

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  organizationId: string;
  role: UserRole;
  branchIds: string[];
  scopes: string[];
}

declare module '@nestjs/authentication' {
  interface AuthenticationTypes {
    user: AuthUser;
  }
}
