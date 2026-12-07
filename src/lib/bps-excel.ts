import ExcelJS from "exceljs";
import type { BpsStatementData } from "@/server/lib/services/bpsService";

function colLetter(colIdx1Based: number): string {
  let n = colIdx1Based;
  let s = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    s = String.fromCharCode(65 + rem) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

/**
 * Generates the 2-sheet Branch Performance Statement workbook (`SRs ` + `BPS`)
 * using ExcelJS, matching the Virat Bio grouped header, tier pricing, points,
 * ratios, productivity per head, and BOM item-wise stock reconciliation layout.
 */
export async function generateBpsWorkbookXLSX(
  bps: BpsStatementData,
): Promise<void> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Virat CRM";
  wb.created = new Date();

  // =========================================================================
  // SHEET 1: SRs  (Individual Sales Representative Monthly Breakdown)
  // =========================================================================
  const srSheet = wb.addWorksheet("SRs ", {
    views: [{ state: "frozen", xSplit: 4, ySplit: 4 }],
  });

  srSheet.mergeCells("A1:H1");
  srSheet.getCell("A1").value = "SALES REPRESENTATIVES MONTHLY PERFORMANCE";
  srSheet.getCell("A1").font = { bold: true, size: 13 };
  srSheet.getCell("A2").value = `BRANCH: ${bps.branchName}`;
  srSheet.getCell("D2").value = `MONTH: ${bps.month}`;

  const srHeaders: string[] = [
    "Sl",
    "SR Name",
    "E-Code",
    "Manager",
    "Role",
    "PMD",
    "Demos",
    ...bps.catalog.plants.flatMap((p) => [
      `${p.name} (Single)`,
      `${p.name} (Disc)`,
      `${p.name} (Bulk)`,
      `${p.name} (Free)`,
    ]),
    ...bps.catalog.singles.map((p) => p.name),
    ...bps.catalog.combos.map((p) => p.name),
    "Total Units",
    "Free Units",
    "Plants Rev",
    "Others Rev",
    "Total Revenue",
    "Points",
    "Cust.",
  ];

  const srHeaderRow = srSheet.getRow(4);
  srHeaderRow.values = srHeaders;
  srHeaderRow.font = { bold: true, size: 10 };
  srHeaderRow.eachCell((cell) => {
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FFC3D69B" },
    };
    cell.border = {
      top: { style: "thin" },
      left: { style: "thin" },
      bottom: { style: "thin" },
      right: { style: "thin" },
    };
    cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
  });

  bps.srRows.forEach((sr, idx) => {
    const r = srSheet.getRow(5 + idx);
    r.values = [
      sr.sl,
      sr.srName,
      sr.employeeCode ?? "-",
      sr.managerName,
      sr.role,
      sr.pmd,
      sr.demos,
      ...bps.catalog.plants.flatMap((p) => {
        const t = sr.plantsByProduct[p.id];
        return [t?.single ?? 0, t?.disc ?? 0, t?.bulk ?? 0, t?.free ?? 0];
      }),
      ...bps.catalog.singles.map((p) => sr.singlesByProduct[p.id] ?? 0),
      ...bps.catalog.combos.map((p) => sr.combosByProduct[p.id] ?? 0),
      sr.totalUnits,
      sr.freeUnits,
      sr.plantsRevenue,
      sr.othersRevenue,
      sr.totalRevenue,
      sr.totalPoints,
      sr.customersCount,
    ];
  });

  srSheet.columns.forEach((col, i) => {
    col.width = i < 4 ? 18 : 13;
  });

  // =========================================================================
  // SHEET 2: BPS  (Branch Performance Statement)
  // =========================================================================
  const bpsSheet = wb.addWorksheet("BPS", {
    views: [{ state: "frozen", xSplit: 6, ySplit: 6 }],
  });

  bpsSheet.mergeCells("A1:K1");
  bpsSheet.getCell("A1").value = "BRANCH PERFORMANCE STATEMENT";
  bpsSheet.getCell("A1").font = { bold: true, size: 14 };
  bpsSheet.getCell("A2").value = `BRANCH: ${bps.branchName}`;
  bpsSheet.getCell("E2").value = `MONTH: ${bps.month}`;

  // Build dynamic column map
  const headersRow4: string[] = [
    "Sl",
    "Name of GC/GL",
    "NAME OF MANAGER",
    "Group",
    "SRs",
    "PMD",
    "Avg. PMD P/G",
    "Demos",
  ];
  const headersRow5: string[] = ["", "", "", "", "", "", "", ""];

  // Plants: 5 cols per plant (Single, Disc, Bulk, Total, Free)
  for (const p of bps.catalog.plants) {
    headersRow4.push(p.name, "", "", "", "");
    headersRow5.push("Single", "Disc", "Bulk", "Total", "Free");
  }

  // Plants Totals (6 cols)
  headersRow4.push("Plants Summary", "", "", "", "", "");
  headersRow5.push(
    "Total Single",
    "Total Disc",
    "Total Bulk",
    "Total Plants",
    "Free Plants",
    "Others/Free",
  );

  // Singles
  for (const p of bps.catalog.singles) {
    headersRow4.push("Single Products");
    headersRow5.push(p.unitLabel ? `${p.name} (${p.unitLabel})` : p.name);
  }

  // Combos
  for (const p of bps.catalog.combos) {
    headersRow4.push("Combination Products");
    headersRow5.push(p.name);
  }

  // Totals, Revenue, Points, Cust
  const totalUnitsCol = headersRow4.length + 1;
  headersRow4.push("Total Units", "Free Units", "Plants Rev", "Others Rev", "Total Revenue", "Points", "Cust.");
  headersRow5.push("Units", "Free", "Plants", "Others", "Total", "Pts", "Cust");
  const totalRevCol = totalUnitsCol + 4;
  const totalPtsCol = totalUnitsCol + 5;
  const custCol = totalUnitsCol + 6;

  // Ratios
  headersRow4.push("RATIOS", "", "");
  headersRow5.push("D/C", "D/S", "P/C");

  // Productivity per head
  headersRow4.push("PRODUCTIVITY PER HEAD", "", "", "");
  headersRow5.push("Demos", "Points", "Revenue", "Cust.");

  // Closing Stock + Item-wise BOM Stock Reconciliation
  headersRow4.push("Closing Stock");
  headersRow5.push("Total");
  for (const sku of bps.catalog.physicalSkus) {
    headersRow4.push("BOM Stock Reconciliation");
    headersRow5.push(sku.unitLabel ? `${sku.name} (${sku.unitLabel})` : sku.name);
  }

  const r4 = bpsSheet.getRow(4);
  const r5 = bpsSheet.getRow(5);
  r4.values = headersRow4;
  r5.values = headersRow5;

  [r4, r5].forEach((row) => {
    row.font = { bold: true, size: 9 };
    row.eachCell((cell) => {
      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FFC3D69B" },
      };
      cell.border = {
        top: { style: "thin" },
        left: { style: "thin" },
        bottom: { style: "thin" },
        right: { style: "thin" },
      };
      cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    });
  });

  // Data rows start at row 7
  const dataStartRow = 7;
  bps.rows.forEach((row, idx) => {
    const excelRowNum = dataStartRow + idx;
    const xlRow = bpsSheet.getRow(excelRowNum);

    const vals: (string | number | { formula: string; result?: number })[] = [
      row.isOfficeSales ? "OFFICE SALES" : row.sl,
      row.gcName,
      row.managerName,
      row.groupHeadcount,
      row.srCount,
      row.pmd,
      {
        formula: `IFERROR(F${excelRowNum}/30/D${excelRowNum},0)`,
        result: Number(row.avgPmdPerGroup.toFixed(2)),
      },
      row.demos,
    ];

    // Plants
    for (const p of bps.catalog.plants) {
      const t = row.plantsByProduct[p.id];
      const s = t?.single ?? 0;
      const d = t?.disc ?? 0;
      const b = t?.bulk ?? 0;
      const f = t?.free ?? 0;
      vals.push(s, d, b, s + d + b, f);
    }

    vals.push(
      row.totalSinglePlants,
      row.totalDiscPlants,
      row.totalBulkPlants,
      row.totalPlants,
      row.freePlants,
      row.freeUnits - row.freePlants,
    );

    for (const p of bps.catalog.singles) {
      vals.push(row.singlesByProduct[p.id] ?? 0);
    }
    for (const p of bps.catalog.combos) {
      vals.push(row.combosByProduct[p.id] ?? 0);
    }

    const uL = colLetter(totalUnitsCol);
    const revL = colLetter(totalRevCol);
    const ptsL = colLetter(totalPtsCol);
    const cL = colLetter(custCol);

    vals.push(
      row.totalUnits,
      row.freeUnits,
      row.plantsRevenue,
      row.othersRevenue,
      row.totalRevenue,
      row.totalPoints,
      row.customersCount,
      // Ratios
      { formula: `IFERROR(H${excelRowNum}/${cL}${excelRowNum},0)`, result: row.ratios.dToC },
      { formula: `IFERROR(H${excelRowNum}/${uL}${excelRowNum},0)`, result: row.ratios.dToS },
      { formula: `IFERROR(${uL}${excelRowNum}/${cL}${excelRowNum},0)`, result: row.ratios.pToC },
      // Productivity per head
      { formula: `IFERROR(H${excelRowNum}/G${excelRowNum},0)`, result: row.productivityPerHead.demos },
      { formula: `IFERROR(${ptsL}${excelRowNum}/G${excelRowNum},0)`, result: row.productivityPerHead.points },
      { formula: `IFERROR(${revL}${excelRowNum}/G${excelRowNum},0)`, result: row.productivityPerHead.revenue },
      { formula: `IFERROR(${cL}${excelRowNum}/G${excelRowNum},0)`, result: row.productivityPerHead.cust },
      // Closing Stock
      row.closingStockTotal,
      // BOM Reconciliation
      ...bps.catalog.physicalSkus.map((sku) => row.bomQuantities[sku.id] ?? 0),
    );

    xlRow.values = vals;
  });

  // Total Branch row
  const totalRowNum = dataStartRow + bps.rows.length;
  const totalRow = bpsSheet.getRow(totalRowNum);
  const t = bps.totals;
  totalRow.values = [
    "Total Branch",
    "",
    "",
    t.groupHeadcount,
    t.srCount,
    t.pmd,
    Number(t.avgPmdPerGroup.toFixed(2)),
    t.demos,
    ...bps.catalog.plants.flatMap((p) => {
      const pt = t.plantsByProduct[p.id];
      return [
        pt?.single ?? 0,
        pt?.disc ?? 0,
        pt?.bulk ?? 0,
        pt?.total ?? 0,
        pt?.free ?? 0,
      ];
    }),
    t.totalSinglePlants,
    t.totalDiscPlants,
    t.totalBulkPlants,
    t.totalPlants,
    t.freePlants,
    t.freeUnits - t.freePlants,
    ...bps.catalog.singles.map((p) => t.singlesByProduct[p.id] ?? 0),
    ...bps.catalog.combos.map((p) => t.combosByProduct[p.id] ?? 0),
    t.totalUnits,
    t.freeUnits,
    t.plantsRevenue,
    t.othersRevenue,
    t.totalRevenue,
    t.totalPoints,
    t.customersCount,
    Number(t.ratios.dToC.toFixed(2)),
    Number(t.ratios.dToS.toFixed(2)),
    Number(t.ratios.pToC.toFixed(2)),
    Number(t.productivityPerHead.demos.toFixed(1)),
    Number(t.productivityPerHead.points.toFixed(1)),
    Number(t.productivityPerHead.revenue.toFixed(0)),
    Number(t.productivityPerHead.cust.toFixed(1)),
    t.closingStockTotal,
    ...bps.catalog.physicalSkus.map((sku) => t.bomQuantities[sku.id] ?? 0),
  ];
  totalRow.font = { bold: true };
  totalRow.eachCell((cell) => {
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF92D050" },
    };
  });

  bpsSheet.columns.forEach((col, i) => {
    col.width = i < 3 ? 20 : 12;
  });

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `BPS_${bps.branchName.replace(/\s+/g, "_")}_${bps.month}.xlsx`;
  a.click();
  URL.revokeObjectURL(url);
}
