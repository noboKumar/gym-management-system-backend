import type { AccountStatus, UserRole } from "../../common/types/domain.js";

export interface AuthUserDto {
  id: string;
  tenantId: string;
  email: string | null;
  phone: string | null;
  fullName: string;
  role: UserRole;
  status: AccountStatus;
  lastLoginAt: Date | null;
}

export interface LoginResult {
  user: AuthUserDto;
  sessionToken: string;
  expiresAt: Date;
}

export interface RequestMeta {
  ipAddress?: string | null;
  userAgent?: string | null;
}
