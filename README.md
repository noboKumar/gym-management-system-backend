# IRON HOUSE FITNESS — Production Backend API

Multi-tenant, session-authenticated REST API built with **Express 5**, **TypeScript (strict mode)**, **Prisma ORM 8**, and **Neon PostgreSQL** for **IRON HOUSE FITNESS**.

## Architecture

Feature-based modular monolith under `src/modules/`:
- `auth`, `users`, `tenants`, `gyms`
- `members`, `trainers`, `membership-plans`, `memberships`, `membership-cards`
- `attendance`, `scanner-terminals`
- `personal-training`, `payments`, `workout-plans`, `diet-plans`, `progress`
- `expenses`, `classes`, `supplements`, `notifications`, `reports`, `dashboard`

Every feature module follows the pattern:
```text
feature-name/
  feature.controller.ts
  feature.service.ts
  feature.route.ts
  feature.validation.ts (when needed)
```

## Setup & Installation

```bash
npm install
```

Copy `.env.example` to `.env.local` (or `.env`) and configure:
- `DATABASE_URL` — Neon **pooled** connection string (used by runtime queries)
- `DATABASE_URL_UNPOOLED` — Neon **direct** connection string (used by Prisma 8 migrations)
- `COOKIE_SECRET` — Random 32+ char secret in production
- `FRONTEND_ORIGIN` — Allowed CORS origin (e.g. `http://localhost:3000`)

## Database Commands (Prisma ORM 8)

```bash
npm run db:generate   # Emit prisma/contract.json & prisma/contract.d.ts
npm run db:plan       # Plan a migration from contract changes
npm run db:migrate    # Apply pending migrations to Neon PostgreSQL
npm run db:seed       # Run idempotent development seed
```

## Development, Build & Testing

```bash
npm run dev           # Start dev server with tsx watch
npm run build         # Compile TypeScript to dist/
npm start             # Run compiled server (dist/src/server.js)
npm run typecheck     # Run tsc --noEmit
npm run lint          # Run ESLint
npm test              # Run Vitest integration & unit tests
```

## API Documentation

- **Health Check**: `GET /health`
- **API Base**: `/api/v1`
- **Swagger UI** (non-production): `GET /api/v1/docs`

## Development Seed Credentials

> **Development only.** Override via `SEED_*_PASSWORD` environment variables or change immediately.

| Role    | Email                   | Password     |
| ------- | ----------------------- | ------------ |
| ADMIN   | `admin@ironhouse.bd`    | `Admin@1234` |
| TRAINER | `trainer@ironhouse.bd`  | `Trainer@1234` |
| MEMBER  | `member@ironhouse.bd`   | `Member@1234` |
| USER    | `user@ironhouse.bd`     | `User@1234`  |

## Multi-Tenant Isolation & Auth

- **Authentication**: Argon2id password hashing, opaque SHA-256 hashed session tokens stored in PostgreSQL `sessions`, delivered via `HttpOnly`, `SameSite=Lax` cookies (`ihf_session`).
- **Tenant Isolation**: Tenant context is resolved exclusively from the authenticated session (`req.auth.tenantId`). Any mismatched `X-Tenant-ID` header is rejected with `403 TENANT_MISMATCH`.
- **RBAC**: Enforced server-side via `authorize(...roles)` middleware and service-layer ownership checks (trainers can only access assigned members; members can only access their own records and `PUBLISHED` coaching plans).
