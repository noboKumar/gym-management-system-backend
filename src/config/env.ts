import dotenv from "dotenv";
import { parseEnv } from "@neon/env";
import { z } from "zod";
import neonConfig from "../../neon.js";

dotenv.config({ path: ".env.local" });
dotenv.config();

const neonParsed = parseEnv(neonConfig, ["DATABASE_URL"]);

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(4000),
  APP_NAME: z.string().min(1).default("IRON HOUSE FITNESS API"),
  FRONTEND_ORIGIN: z.string().min(1).default("http://localhost:3000"),
  COOKIE_DOMAIN: z.string().optional().default(""),
  COOKIE_SECRET: z
    .string()
    .min(16)
    .default("dev-only-insecure-cookie-secret-change-in-prod"),
  SESSION_TTL_HOURS: z.coerce.number().int().positive().default(168),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60_000),
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(100),
  LOGIN_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(10),
});

const parsed = envSchema.parse(process.env);

if (
  parsed.NODE_ENV === "production" &&
  parsed.COOKIE_SECRET === "dev-only-insecure-cookie-secret-change-in-prod"
) {
  throw new Error("COOKIE_SECRET must be explicitly configured in production");
}

export const env = {
  nodeEnv: parsed.NODE_ENV,
  isProduction: parsed.NODE_ENV === "production",
  isTest: parsed.NODE_ENV === "test",
  port: parsed.PORT,
  appName: parsed.APP_NAME,
  frontendOrigins: parsed.FRONTEND_ORIGIN.split(",")
    .map((o) => o.trim())
    .filter(Boolean),
  cookieDomain: parsed.COOKIE_DOMAIN || undefined,
  cookieSecret: parsed.COOKIE_SECRET,
  sessionTtlHours: parsed.SESSION_TTL_HOURS,
  rateLimitWindowMs: parsed.RATE_LIMIT_WINDOW_MS,
  rateLimitMax: parsed.RATE_LIMIT_MAX,
  loginRateLimitMax: parsed.LOGIN_RATE_LIMIT_MAX,
  databaseUrl: neonParsed.postgres.databaseUrl,
  databaseUrlUnpooled: process.env["DATABASE_URL_UNPOOLED"] ?? neonParsed.postgres.databaseUrl,
};
