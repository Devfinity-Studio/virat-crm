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

export interface IndividualReportExportInput {
  profile: {
    name: string;
    employeeCode: string | null;
    designation: string;
    branchName: string;
    joiningDate: Date | string | null;
  };
  dateRange: { start: string; end: string };
  months: {
    month: string;
    personalPmd: number;
    groupPmd: number;
    totalPoints: number;
    totalCustomers: number;
    totalProducts: number;
    perHead: number;
    perHeadRevenue: number;
  }[];
  summary: {
    personalPmd: number;
    groupPmd: number;
    totalPoints: number;
    totalCustomers: number;
    totalProducts: number;
    perHead: number;
    perHeadRevenue: number;
  };
  averages: {
    personalPmd: number;
    groupPmd: number;
    totalPoints: number;
    totalCustomers: number;
    totalProducts: number;
    perHead: number;
    perHeadRevenue: number;
  };
  isMultiMonth: boolean;
}

export async function generateIndividualReportXLSX(
  report: IndividualReportExportInput,
  filename: string,
) {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Individual Report");

  sheet.columns = [
    { width: 8 },
    { width: 18 },
    { width: 16 },
    { width: 14 },
    { width: 15 },
    { width: 16 },
    { width: 16 },
    { width: 16 },
    { width: 18 },
  ];

  const thinBorder: Partial<ExcelJS.Borders> = {
    top: { style: "thin", color: { argb: "CBD5E1" } },
    left: { style: "thin", color: { argb: "CBD5E1" } },
    bottom: { style: "thin", color: { argb: "CBD5E1" } },
    right: { style: "thin", color: { argb: "CBD5E1" } },
  };

  sheet.mergeCells("A1:I1");
  const titleCell = sheet.getCell("A1");
  titleCell.value = "INDIVIDUAL PERFORMANCE REPORT";
  titleCell.font = { bold: true, size: 13, color: { argb: "FFFFFF" } };
  titleCell.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "166534" },
  };
  titleCell.alignment = { horizontal: "center", vertical: "middle" };
  sheet.getRow(1).height = 24;

  const joinStr = report.profile.joiningDate
    ? new Date(report.profile.joiningDate).toLocaleDateString("en-IN")
    : "—";

  const infoRows: [string, string, string, string][] = [
    [
      "Employee Name",
      report.profile.name,
      "E-Code",
      report.profile.employeeCode ?? "—",
    ],
    [
      "Designation",
      report.profile.designation,
      "Branch",
      report.profile.branchName,
    ],
    [
      "Joining Date",
      joinStr,
      "Report Range",
      `${report.dateRange.start} to ${report.dateRange.end}`,
    ],
  ];

  infoRows.forEach((vals, idx) => {
    const r = sheet.getRow(idx + 2);
    r.getCell(1).value = vals[0];
    r.getCell(1).font = { bold: true };
    sheet.mergeCells(idx + 2, 2, idx + 2, 4);
    r.getCell(2).value = vals[1];
    r.getCell(5).value = vals[2];
    r.getCell(5).font = { bold: true };
    sheet.mergeCells(idx + 2, 6, idx + 2, 9);
    r.getCell(6).value = vals[3];
    for (let c = 1; c <= 9; c++) {
      r.getCell(c).border = thinBorder;
    }
  });

  const headers = [
    "Sl",
    "Month / Period",
    "Personal PMD",
    "Group PMD",
    "Total Points",
    "Total Customer",
    "Total Products",
    "Per Head (Pts)",
    "Per Head (Rev ₹)",
  ];
  const hdrRow = sheet.getRow(6);
  headers.forEach((h, i) => {
    const cell = hdrRow.getCell(i + 1);
    cell.value = h;
    cell.font = { bold: true };
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "DCFCE7" },
    };
    cell.border = thinBorder;
    cell.alignment = { horizontal: i >= 2 ? "right" : "left" };
  });

  const dataRows =
    report.months.length > 0
      ? report.months
      : [
          {
            month: `${report.dateRange.start} to ${report.dateRange.end}`,
            ...report.summary,
          },
        ];

  let nextRowIdx = 7;
  dataRows.forEach((m, idx) => {
    const r = sheet.getRow(nextRowIdx++);
    r.values = [
      idx + 1,
      m.month,
      m.personalPmd,
      m.groupPmd,
      Number(m.totalPoints.toFixed(1)),
      m.totalCustomers,
      m.totalProducts,
      Number(m.perHead.toFixed(1)),
      Math.round(m.perHeadRevenue),
    ];
    for (let c = 1; c <= 9; c++) {
      r.getCell(c).border = thinBorder;
      if (c >= 3) r.getCell(c).alignment = { horizontal: "right" };
    }
  });

  if (report.isMultiMonth) {
    const totRow = sheet.getRow(nextRowIdx++);
    totRow.values = [
      "",
      "Total",
      report.summary.personalPmd,
      report.summary.groupPmd,
      Number(report.summary.totalPoints.toFixed(1)),
      report.summary.totalCustomers,
      report.summary.totalProducts,
      Number(report.summary.perHead.toFixed(1)),
      Math.round(report.summary.perHeadRevenue),
    ];
    for (let c = 1; c <= 9; c++) {
      totRow.getCell(c).font = { bold: true };
      totRow.getCell(c).border = thinBorder;
      totRow.getCell(c).fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "F1F5F9" },
      };
      if (c >= 3) totRow.getCell(c).alignment = { horizontal: "right" };
    }

    const avgRow = sheet.getRow(nextRowIdx++);
    avgRow.values = [
      "",
      `Average (${report.months.length} Months)`,
      Number(report.averages.personalPmd.toFixed(1)),
      Number(report.averages.groupPmd.toFixed(1)),
      Number(report.averages.totalPoints.toFixed(1)),
      Number(report.averages.totalCustomers.toFixed(1)),
      Number(report.averages.totalProducts.toFixed(1)),
      Number(report.averages.perHead.toFixed(1)),
      Math.round(report.averages.perHeadRevenue),
    ];
    for (let c = 1; c <= 9; c++) {
      avgRow.getCell(c).font = { bold: true };
      avgRow.getCell(c).border = thinBorder;
      avgRow.getCell(c).fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "DBEAFE" },
      };
      if (c >= 3) avgRow.getCell(c).alignment = { horizontal: "right" };
    }
  }

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  saveAs(blob, `${filename}.xlsx`);
}
