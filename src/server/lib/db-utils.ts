/**
 * Normalizes raw `db.execute()` responses across Node (`postgres-js` array)
 * and Cloudflare Workers (`drizzle-orm/neon-http` `{ rows }` object).
 */
export function extractExecuteRows<T = Record<string, unknown>>(
  result: unknown,
): T[] {
  if (Array.isArray(result)) {
    return result as T[];
  }
  if (
    result &&
    typeof result === "object" &&
    "rows" in result &&
    Array.isArray((result as { rows?: unknown }).rows)
  ) {
    return (result as { rows: T[] }).rows;
  }
  return [];
}
