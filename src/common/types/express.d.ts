import type { UserRole } from "./domain.js";

export interface AuthContext {
  userId: string;
  tenantId: string;
  role: UserRole;
  sessionId: string;
  email: string | null;
  phone: string | null;
  fullName: string;
}

export interface ValidatedData {
  body?: unknown;
  query?: unknown;
  params?: unknown;
}

declare global {
  namespace Express {
    interface Request {
      requestId: string;
      auth?: AuthContext;
      validated?: ValidatedData;
    }
  }
}

export {};
