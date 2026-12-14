import { describe, it, expect } from "vitest";
import { extractExecuteRows } from "../../src/server/lib/db-utils";

describe("extractExecuteRows", () => {
  it("returns array results unchanged for postgres-js", () => {
    const input = [{ id: "u1" }, { id: "u2" }];
    expect(extractExecuteRows(input)).toEqual(input);
  });

  it("extracts .rows array for neon-http FullQueryResults", () => {
    const input = { rows: [{ m: "2026-12" }], rowCount: 1 };
    expect(extractExecuteRows<{ m: string }>(input)).toEqual([{ m: "2026-12" }]);
  });

  it("returns empty array for nullish or unexpected payloads", () => {
    expect(extractExecuteRows(null)).toEqual([]);
    expect(extractExecuteRows(undefined)).toEqual([]);
    expect(extractExecuteRows({})).toEqual([]);
  });
});
