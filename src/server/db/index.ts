import { drizzle as drizzlePostgres } from "drizzle-orm/postgres-js";
import { drizzle as drizzleNeonHttp } from "drizzle-orm/neon-http";
import { drizzle as drizzleNeonServerless } from "drizzle-orm/neon-serverless";
import { neon, Pool } from "@neondatabase/serverless";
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

const isWorkersRuntime =
  typeof WebSocketPair !== "undefined" ||
  (typeof navigator !== "undefined" &&
    navigator.userAgent === "Cloudflare-Workers");

function createWorkersDb() {
  const sql = neon(env.DATABASE_URL);
  const httpDb = drizzleNeonHttp(sql, { schema });

  type HttpTxFn = typeof httpDb.transaction;

  const workersTransaction: HttpTxFn = (async (
    callback: Parameters<HttpTxFn>[0],
    config?: Parameters<HttpTxFn>[1],
  ) => {
    // Interactive multi-statement transactions require WebSocket Pool in Workers;
    // create per-transaction within the active request context and close immediately.
    const pool = new Pool({ connectionString: env.DATABASE_URL });
    try {
      const wsDb = drizzleNeonServerless(pool, { schema });
      return await wsDb.transaction(
        callback as unknown as Parameters<typeof wsDb.transaction>[0],
        config as Parameters<typeof wsDb.transaction>[1],
      );
    } finally {
      await pool.end().catch(() => undefined);
    }
  }) as unknown as HttpTxFn;

  httpDb.transaction = workersTransaction;
  return httpDb as unknown as ReturnType<typeof createNodeDb>;
}

function createNodeDb() {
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

  return drizzlePostgres(conn, { schema });
}

export const db = isWorkersRuntime ? createWorkersDb() : createNodeDb();
export { extractExecuteRows } from "@/server/lib/db-utils";
