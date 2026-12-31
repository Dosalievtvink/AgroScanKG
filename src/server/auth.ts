import "server-only";
import { betterAuth } from "better-auth";
import { Pool } from "pg";

let authInstance: ReturnType<typeof makeAuth> | undefined;

export function workAuthEnabled() {
  return !!(
    process.env.DATABASE_URL &&
    process.env.BETTER_AUTH_URL &&
    process.env.BETTER_AUTH_SECRET
  );
}

function makeAuth() {
  const database = new Pool({
    connectionString:
      process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL,
    options: "-c search_path=agroscan_auth",
    max: 2,
    connectionTimeoutMillis: 5_000,
    idleTimeoutMillis: 10_000,
  });
  database.on("error", () =>
    console.warn("Auth PostgreSQL idle connection interrupted."),
  );
  return betterAuth({
    appName: "AgroScanKG",
    baseURL: process.env.BETTER_AUTH_URL,
    secret: process.env.BETTER_AUTH_SECRET,
    database,
    emailAndPassword: {
      enabled: true,
      disableSignUp: false,
      minPasswordLength: 8,
      maxPasswordLength: 128,
    },
    session: { expiresIn: 60 * 60 * 24 * 7, cookieCache: { enabled: false } },
    rateLimit: { enabled: true, storage: "database" },
    advanced: {
      ipAddress: {
        ipAddressHeaders: process.env.VERCEL ? ["x-vercel-forwarded-for"] : [],
      },
    },
    telemetry: { enabled: false },
  });
}

export function workAuth() {
  if (!workAuthEnabled()) throw new Error("Work sign-in is unconfigured.");
  return (authInstance ??= makeAuth());
}
