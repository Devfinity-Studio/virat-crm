import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";

import { env } from "@/env";
import * as schema from "./schema/index";

/**
 * Cache the database connection in development. This avoids creating a new connection on every HMR
 * update.
 */
const globalForDb = globalThis as unknown as {
  conn: postgres.Sql | undefined;
};

/**
 * Detect Neon PgBouncer `-pooler` endpoints where prepared statements must be disabled
 * and idle connections should be released promptly so compute can scale to zero.
 */
const usesPooler =
  env.DATABASE_URL.includes("-pooler") ||
  env.DATABASE_URL.includes("pgbouncer=true");

const conn =
  globalForDb.conn ??
  postgres(env.DATABASE_URL, {
    prepare: !usesPooler,
    max: env.NODE_ENV === "production" ? 5 : 10,
    idle_timeout: 20,
    connect_timeout: 10,
    max_lifetime: 60 * 5,
  });

if (env.NODE_ENV !== "production") globalForDb.conn = conn;

export const db = drizzle(conn, { schema });
