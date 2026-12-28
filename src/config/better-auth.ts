import { betterAuth } from "better-auth";
import { db, pgPool } from "./database.js";
import { env } from "./env.js";

const DEFAULT_TENANT_SLUG = "iron-house-fitness";

export async function ensureGymUserForAuthUser(
  authUser: {
    id: string;
    email: string;
    name: string;
  },
  tenantSlug = DEFAULT_TENANT_SLUG
) {
  const existingByAuth = await db.orm.public.User.where({
    authUserId: authUser.id,
  }).first();
  if (existingByAuth) {
    return existingByAuth;
  }

  const tenant = await db.orm.public.Tenant.where({ slug: tenantSlug }).first();
  if (!tenant || !tenant.isActive) {
    return null;
  }

  const normalizedEmail = authUser.email.toLowerCase();
  const existingByEmail = await db.orm.public.User.where({
    tenantId: tenant.id,
    email: normalizedEmail,
  }).first();

  if (existingByEmail) {
    return db.orm.public.User.where({ id: existingByEmail.id }).updateFirst({
      authUserId: authUser.id,
    });
  }

  return db.orm.public.User.create({
    tenantId: tenant.id,
    authUserId: authUser.id,
    email: normalizedEmail,
    phone: null,
    passwordHash: null,
    fullName: authUser.name || normalizedEmail.split("@")[0] || "Gym User",
    role: "USER",
    status: "ACTIVE",
  });
}

export const auth = betterAuth({
  database: pgPool,
  baseURL: process.env["BETTER_AUTH_URL"] ?? `http://localhost:${env.port}`,
  basePath: "/api/auth",
  secret: process.env["BETTER_AUTH_SECRET"] ?? env.cookieSecret,
  trustedOrigins: env.frontendOrigins,
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    maxPasswordLength: 128,
    autoSignIn: true,
  },
  session: {
    expiresIn: env.sessionTtlHours * 60 * 60,
    updateAge: 24 * 60 * 60,
  },
  advanced: {
    useSecureCookies: env.isProduction,
    defaultCookieAttributes: {
      httpOnly: true,
      sameSite: "lax",
      secure: env.isProduction,
      ...(env.cookieDomain ? { domain: env.cookieDomain } : {}),
    },
  },
  databaseHooks: {
    user: {
      create: {
        after: async (user) => {
          await ensureGymUserForAuthUser({
            id: user.id,
            email: user.email,
            name: user.name,
          });
        },
      },
    },
  },
});
