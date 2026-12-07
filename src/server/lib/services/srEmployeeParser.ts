import ExcelJS from "exceljs";

export interface ParsedSrEmployee {
  employeeCode: string;
  firstName: string;
  lastName: string;
  role: "Manager" | "Employee";
  joiningRole: string;
  joiningDate: Date | null;
  managerEmployeeCode: string | null;
}

export interface SrParseResult {
  employees: ParsedSrEmployee[];
  skippedBlankECodeCount: number;
}

function cellText(val: ExcelJS.CellValue): string {
  if (val === null || val === undefined) return "";
  if (typeof val === "object") {
    if ("result" in val && val.result !== undefined && val.result !== null) {
      return String(val.result).trim();
    }
    if ("richText" in val && Array.isArray(val.richText)) {
      return val.richText.map((t) => t.text).join("").trim();
    }
    if (val instanceof Date) {
      return val.toISOString();
    }
    return "";
  }
  return String(val).trim();
}

function splitFullName(fullName: string): { firstName: string; lastName: string } {
  const parts = fullName.trim().replace(/\s+/g, " ").split(" ");
  if (parts.length <= 1) {
    return { firstName: parts[0] || "Employee", lastName: "" };
  }
  return {
    firstName: parts[0]!,
    lastName: parts.slice(1).join(" "),
  };
}

function parseDoj(val: ExcelJS.CellValue): Date | null {
  if (!val) return null;
  if (val instanceof Date && !Number.isNaN(val.getTime())) return val;
  if (typeof val === "string") {
    const parsed = new Date(val.trim());
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  return null;
}

/**
 * Parses employee rows from the `SRs ` worksheet of a Virat Bio workbook.
 * - Skips `TOTAL` summary rows and rows without a valid `E-Code`.
 * - Maps `Desig. === "GL"` to `Manager` and links subsequent `ST`/`SR` rows
 *   in that group to the group leader's `employeeCode`.
 */
export async function parseSrEmployeesFromWorkbook(
  source: string | Buffer | ArrayBuffer,
): Promise<SrParseResult> {
  const wb = new ExcelJS.Workbook();
  if (typeof source === "string") {
    await wb.xlsx.readFile(source);
  } else {
    const buf =
      source instanceof ArrayBuffer ? Buffer.from(source) : source;
    await wb.xlsx.load(buf as never);
  }

  const ws =
    wb.getWorksheet("SRs ") ??
    wb.worksheets.find((s) => s.name.trim().toLowerCase() === "srs") ??
    wb.worksheets[0];

  if (!ws) {
    return { employees: [], skippedBlankECodeCount: 0 };
  }

  const employees: ParsedSrEmployee[] = [];
  const seenCodes = new Set<string>();
  let skippedBlankECodeCount = 0;
  let currentGlCode: string | null = null;

  for (let r = 10; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const sl = cellText(row.getCell(2).value).toUpperCase();
    const ecode = cellText(row.getCell(3).value);
    const rawName = cellText(row.getCell(4).value);
    const desig = cellText(row.getCell(5).value).toUpperCase();
    const doj = parseDoj(row.getCell(6).value);

    const isSummaryRow =
      /^(TOTAL|GRAND TOTAL|OFFICE SALE|OFFICE SALES|SUB ?TOTAL)$/i.test(sl) ||
      /^(TOTAL|GRAND TOTAL|OFFICE SALE|OFFICE SALES|SUB ?TOTAL)$/i.test(ecode) ||
      /^(TOTAL|GRAND TOTAL|OFFICE SALE|OFFICE SALES|SUB ?TOTAL)$/i.test(rawName);

    if (isSummaryRow) {
      currentGlCode = null;
      continue;
    }

    if (!rawName) continue;

    if (!ecode) {
      skippedBlankECodeCount++;
      continue;
    }

    const normalizedCode = ecode.toLowerCase();
    if (seenCodes.has(normalizedCode)) continue;
    seenCodes.add(normalizedCode);

    const { firstName, lastName } = splitFullName(rawName);
    const isGl = desig === "GL";
    const role: "Manager" | "Employee" = isGl ? "Manager" : "Employee";

    if (isGl) {
      currentGlCode = ecode;
    }

    employees.push({
      employeeCode: ecode,
      firstName,
      lastName,
      role,
      joiningRole: desig || role,
      joiningDate: doj,
      managerEmployeeCode: isGl ? null : currentGlCode,
    });
  }

  return { employees, skippedBlankECodeCount };
}
