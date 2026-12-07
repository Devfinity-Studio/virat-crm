import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { parseSrEmployeesFromWorkbook } from "@/server/lib/services/srEmployeeParser";

describe("Phase 64: SRs Excel Employee Parser", () => {
  it("parses GL -> Manager, ST/SR -> Employee, skips TOTAL and blank E-Codes, and links managerEmployeeCode", async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("SRs ");
    ws.getRow(11).values = [null, 1.1, 10193, "MANOJ SINGH GURJAR", "GL", new Date("2023-12-01")];
    ws.getRow(12).values = [null, 2, "", "HITESH ", "ST", new Date("2023-01-23")];
    ws.getRow(13).values = [null, 3, 10988, "HITESH", "ST", new Date("2026-09-13")];
    ws.getRow(14).values = [null, "TOTAL", "TOTAL", "TOTAL", "TOTAL", "TOTAL"];
    ws.getRow(15).values = [null, 2.1, 10538, "VIJAY RATHOD", "GL", new Date("2023-08-10")];
    ws.getRow(16).values = [null, 2, 10593, "JIGNESH JOSHI", "SR", new Date("2025-05-01")];

    const buffer = await wb.xlsx.writeBuffer();
    const res = await parseSrEmployeesFromWorkbook(buffer as ArrayBuffer);

    expect(res.skippedBlankECodeCount).toBe(1);
    expect(res.employees).toHaveLength(4);

    expect(res.employees[0]).toMatchObject({
      employeeCode: "10193",
      firstName: "MANOJ",
      lastName: "SINGH GURJAR",
      role: "Manager",
      joiningRole: "GL",
      managerEmployeeCode: null,
    });
    expect(res.employees[1]).toMatchObject({
      employeeCode: "10988",
      firstName: "HITESH",
      lastName: "",
      role: "Employee",
      joiningRole: "ST",
      managerEmployeeCode: "10193",
    });
    expect(res.employees[3]).toMatchObject({
      employeeCode: "10593",
      firstName: "JIGNESH",
      lastName: "JOSHI",
      role: "Employee",
      joiningRole: "SR",
      managerEmployeeCode: "10538",
    });
  });
});
