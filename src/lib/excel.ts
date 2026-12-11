import ExcelJS from "exceljs";
import { saveAs } from "file-saver";

interface SalesExportData {
  orderNumber: string;
  customerName: string | null;
  invoiceAmount: string | number;
  balanceAmount: string | number;
  status: string;
  date: Date | string;
  branchName: string;
  userName: string;
}

export async function generateSalesXLSX(
  data: SalesExportData[],
  filename: string,
) {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Sales Report");

  // Define Columns
  sheet.columns = [
    { header: "Order #", key: "orderNumber", width: 15 },
    { header: "Customer", key: "customerName", width: 25 },
    { header: "Amount", key: "invoiceAmount", width: 15 },
    { header: "Balance", key: "balanceAmount", width: 15 },
    { header: "Status", key: "status", width: 12 },
    { header: "Date", key: "date", width: 20 },
    { header: "Branch", key: "branchName", width: 20 },
    { header: "Employee", key: "userName", width: 20 },
  ];

  // Styling Header
  sheet.getRow(1).font = { bold: true };
  sheet.getRow(1).fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "F3F4F6" },
  };

  // Add Data
  data.forEach((item) => {
    sheet.addRow({
      ...item,
      date:
        item.date instanceof Date
          ? item.date.toLocaleString()
          : String(item.date),
      invoiceAmount:
        typeof item.invoiceAmount === "string"
          ? parseFloat(item.invoiceAmount)
          : item.invoiceAmount,
      balanceAmount:
        typeof item.balanceAmount === "string"
          ? parseFloat(item.balanceAmount)
          : item.balanceAmount,
    });
  });

  // Formatting Currency Columns
  sheet.getColumn("invoiceAmount").numFmt = '"₹"#,##0.00';
  sheet.getColumn("balanceAmount").numFmt = '"₹"#,##0.00';

  // Generate and Save
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  saveAs(blob, `${filename}.xlsx`);
}

interface AttendanceExportData {
  userName: string;
  date: string;
  slab: string;
  latitude: string | number;
  longitude: string | number;
  recordedAt: Date | string;
}

export async function generateAttendanceXLSX(
  data: AttendanceExportData[],
  filename: string,
) {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Attendance Report");

  sheet.columns = [
    { header: "Employee", key: "userName", width: 25 },
    { header: "Date", key: "date", width: 15 },
    { header: "Time Slab", key: "slab", width: 15 },
    { header: "Latitude", key: "latitude", width: 15 },
    { header: "Longitude", key: "longitude", width: 15 },
    { header: "Recorded At", key: "recordedAt", width: 20 },
  ];

  sheet.getRow(1).font = { bold: true };
  sheet.getRow(1).fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "F3F4F6" },
  };

  data.forEach((item) => {
    sheet.addRow({
      ...item,
      recordedAt:
        item.recordedAt instanceof Date
          ? item.recordedAt.toLocaleString()
          : String(item.recordedAt),
    });
  });

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  saveAs(blob, `${filename}.xlsx`);
}

export interface IndividualReportMonthRow {
  month: string;
  personalPmd: number;
  personalPoints: number;
  personalCust: number;
  groups: number;
  groupPmd: number;
  groupPoints: number;
  revenue: number;
  avgSellingPricePP: number;
  avgPmdPG: number;
  pointsPG: number;
  plantsPG: number;
  growminPG: number;
  othersPG: number;
  dc: number;
  pc: number;
  prodDemos: number;
  prodPoints: number;
  prodCust: number;
  prodRevenue: number;
}

export interface IndividualReportExportInput {
  profile: {
    name: string;
    fatherName: string | null;
    employeeCode: string | null;
    designation: string;
    company: string;
    branchName: string;
    joiningDate: Date | string | null;
    dob: string | Date | null;
    promotionDate: Date | string | null;
  };
  dateRange: { start: string; end: string };
  months: IndividualReportMonthRow[];
  grandTotal: Omit<IndividualReportMonthRow, "month">;
  grandAvg: Omit<IndividualReportMonthRow, "month">;
  isMultiMonth: boolean;
}

function fmtMonLabel(ym: string): string {
  const [y, m] = ym.split("-");
  const names = [
    "JAN", "FEB", "MAR", "APR", "MAY", "JUN",
    "JUL", "AUG", "SEP", "OCT", "NOV", "DEC",
  ];
  const idx = Number(m) - 1;
  if (idx >= 0 && idx < 12 && y) return `${names[idx]}${y}`;
  return ym;
}

export async function generateIndividualReportXLSX(
  report: IndividualReportExportInput,
  filename: string,
) {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Individual Report");

  sheet.columns = [
    { width: 7 },  // 1 Sl.No.
    { width: 12 }, // 2 Month
    { width: 9 },  // 3 Personal Pmd
    { width: 9 },  // 4 Personal Points
    { width: 9 },  // 5 Personal Cust.
    { width: 9 },  // 6 Groups
    { width: 12 }, // 7 Group Points
    { width: 13 }, // 8 Revenue
    { width: 14 }, // 9 Avg Selling Price P/P
    { width: 11 }, // 10 Avg PMD P/G
    { width: 11 }, // 11 Points P/G
    { width: 11 }, // 12 Plants P/G
    { width: 12 }, // 13 Growmin P/G
    { width: 11 }, // 14 Others P/G
    { width: 9 },  // 15 Ratios DC
    { width: 9 },  // 16 Ratios PC
    { width: 10 }, // 17 Prod Demos
    { width: 10 }, // 18 Prod Points
    { width: 9 },  // 19 Prod Cust
    { width: 13 }, // 20 Prod Revenue
  ];

  const thinBorder: Partial<ExcelJS.Borders> = {
    top: { style: "thin", color: { argb: "0F172A" } },
    left: { style: "thin", color: { argb: "0F172A" } },
    bottom: { style: "thin", color: { argb: "0F172A" } },
    right: { style: "thin", color: { argb: "0F172A" } },
  };

  sheet.mergeCells("A1:T1");
  const titleCell = sheet.getCell("A1");
  titleCell.value = "EMPLOYEE INDIVIDUAL PERFORMANCE REPORT";
  titleCell.font = { bold: true, size: 13, color: { argb: "0F172A" } };
  titleCell.alignment = { horizontal: "center", vertical: "middle" };
  sheet.getRow(1).height = 24;

  const fmtD = (d: Date | string | null | undefined) =>
    d
      ? new Date(d).toLocaleDateString("en-GB", {
          day: "2-digit",
          month: "short",
          year: "numeric",
        })
      : "—";

  const dispName = report.profile.employeeCode
    ? `${report.profile.employeeCode} - ${report.profile.name.toUpperCase()}`
    : report.profile.name.toUpperCase();

  const periodStr = `${fmtMonLabel(report.dateRange.start.slice(0, 7))} to ${fmtMonLabel(report.dateRange.end.slice(0, 7))}`;

  const infoGrid: [string, string, string, string, string, string][] = [
    [
      "Name",
      dispName,
      "Father name",
      (report.profile.fatherName ?? "—").toUpperCase(),
      "Designation",
      report.profile.designation.toUpperCase(),
    ],
    [
      "Company",
      report.profile.company.toUpperCase(),
      "Branch",
      report.profile.branchName.toUpperCase(),
      "Account Code",
      report.profile.employeeCode ?? "—",
    ],
    [
      "Date Of Join",
      fmtD(report.profile.joiningDate),
      "Date Of Birth",
      fmtD(report.profile.dob),
      "Last Promotion Date",
      fmtD(report.profile.promotionDate),
    ],
  ];

  infoGrid.forEach((vals, idx) => {
    const r = sheet.getRow(idx + 2);
    sheet.mergeCells(idx + 2, 1, idx + 2, 6);
    r.getCell(1).value = `${vals[0]}: ${vals[1]}`;
    sheet.mergeCells(idx + 2, 7, idx + 2, 13);
    r.getCell(7).value = `${vals[2]}: ${vals[3]}`;
    sheet.mergeCells(idx + 2, 14, idx + 2, 20);
    r.getCell(14).value = `${vals[4]}: ${vals[5]}`;
    for (let c = 1; c <= 20; c++) {
      r.getCell(c).border = thinBorder;
      r.getCell(c).font = { size: 10, bold: true };
    }
  });

  sheet.mergeCells("A5:T5");
  sheet.getCell("A5").value = `Report Period: ${periodStr} (${report.dateRange.start} to ${report.dateRange.end})`;
  sheet.getCell("A5").font = { bold: true, size: 10 };
  sheet.getCell("A5").alignment = { horizontal: "right" };

  // Row 6: Group Headers
  const r6 = sheet.getRow(6);
  const r7 = sheet.getRow(7);
  sheet.mergeCells("A6:A7");
  r6.getCell(1).value = "SL.No.";
  sheet.mergeCells("B6:B7");
  r6.getCell(2).value = "Month";
  sheet.mergeCells("C6:E6");
  r6.getCell(3).value = "Personal";
  sheet.mergeCells("F6:F7");
  r6.getCell(6).value = "Groups";
  sheet.mergeCells("G6:G7");
  r6.getCell(7).value = "Group Points";
  sheet.mergeCells("H6:H7");
  r6.getCell(8).value = "Revenue";
  sheet.mergeCells("I6:I7");
  r6.getCell(9).value = "Avg Selling Price P/P";
  sheet.mergeCells("J6:J7");
  r6.getCell(10).value = "Avg PMD P/G";
  sheet.mergeCells("K6:K7");
  r6.getCell(11).value = "Points P/G";
  sheet.mergeCells("L6:L7");
  r6.getCell(12).value = "Plants P/G";
  sheet.mergeCells("M6:M7");
  r6.getCell(13).value = "Growmin P/G";
  sheet.mergeCells("N6:N7");
  r6.getCell(14).value = "Others P/G";
  sheet.mergeCells("O6:P6");
  r6.getCell(15).value = "Ratios";
  sheet.mergeCells("Q6:T6");
  r6.getCell(17).value = "Productivity Per Head";

  r7.getCell(3).value = "Pmd";
  r7.getCell(4).value = "Points";
  r7.getCell(5).value = "Cust.";
  r7.getCell(15).value = "DC";
  r7.getCell(16).value = "PC";
  r7.getCell(17).value = "Demos";
  r7.getCell(18).value = "Points";
  r7.getCell(19).value = "Cust";
  r7.getCell(20).value = "Revenue";

  for (const row of [r6, r7]) {
    for (let c = 1; c <= 20; c++) {
      const cell = row.getCell(c);
      cell.font = { bold: true, size: 10, color: { argb: "991B1B" } };
      cell.border = thinBorder;
      cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    }
  }

  const rowToValues = (
    sl: number | string,
    label: string,
    d: Omit<IndividualReportMonthRow, "month">,
  ) => [
    sl,
    label,
    d.personalPmd ? Number(d.personalPmd.toFixed(1)) : "-",
    d.personalPoints ? Number(d.personalPoints.toFixed(1)) : "-",
    d.personalCust ? Number(d.personalCust.toFixed(1)) : "-",
    Number(d.groups.toFixed(d.groups % 1 === 0 ? 0 : 1)),
    Math.round(d.groupPoints),
    Math.round(d.revenue),
    Math.round(d.avgSellingPricePP),
    Number(d.avgPmdPG.toFixed(2)),
    Number(d.pointsPG.toFixed(1)),
    Number(d.plantsPG.toFixed(1)),
    d.growminPG ? Number(d.growminPG.toFixed(1)) : "-",
    Number(d.othersPG.toFixed(1)),
    Number(d.dc.toFixed(2)),
    Number(d.pc.toFixed(2)),
    Math.round(d.prodDemos),
    Math.round(d.prodPoints),
    Math.round(d.prodCust),
    Math.round(d.prodRevenue),
  ];

  let nextRowIdx = 8;
  report.months.forEach((m, idx) => {
    const r = sheet.getRow(nextRowIdx++);
    r.values = rowToValues(idx + 1, fmtMonLabel(m.month), m);
    for (let c = 1; c <= 20; c++) {
      r.getCell(c).border = thinBorder;
      r.getCell(c).alignment = { horizontal: c <= 2 ? "center" : "right" };
    }
  });

  const gtRow = sheet.getRow(nextRowIdx++);
  gtRow.values = rowToValues("", "GRAND TOTAL", report.grandTotal);
  for (let c = 1; c <= 20; c++) {
    gtRow.getCell(c).font = { bold: true, color: { argb: "0F766E" } };
    gtRow.getCell(c).border = thinBorder;
    gtRow.getCell(c).alignment = { horizontal: c <= 2 ? "center" : "right" };
  }

  const gaRow = sheet.getRow(nextRowIdx++);
  gaRow.values = rowToValues("", "GRAND AVG", report.grandAvg);
  for (let c = 1; c <= 20; c++) {
    gaRow.getCell(c).font = { bold: true, color: { argb: "0F766E" } };
    gaRow.getCell(c).border = thinBorder;
    gaRow.getCell(c).alignment = { horizontal: c <= 2 ? "center" : "right" };
  }

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  saveAs(blob, `${filename}.xlsx`);
}
