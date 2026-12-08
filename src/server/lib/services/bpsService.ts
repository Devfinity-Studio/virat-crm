import {
  explodeSaleItemsToPhysicalSkus,
  resolvePricingTier,
  type BomComponentEntry,
} from "./bomService";

export interface BpsProductCol {
  id: number;
  name: string;
  sku: string;
  productType: string;
  unitLabel: string | null;
  price: number;
  discPrice: number | null;
  bulkPrice: number | null;
  pointsPerQty: number;
}

export interface BpsPlantTiers {
  single: number;
  disc: number;
  bulk: number;
  free: number;
  total: number;
}

export interface BpsGroupRow {
  sl: number;
  key: string;
  gcName: string;
  managerName: string;
  isOfficeSales?: boolean;
  groupHeadcount: number;
  srCount: number;
  pmd: number;
  avgPmdPerGroup: number;
  demos: number;
  plantsByProduct: Record<number, BpsPlantTiers>;
  singlesByProduct: Record<number, number>;
  combosByProduct: Record<number, number>;
  totalSinglePlants: number;
  totalDiscPlants: number;
  totalBulkPlants: number;
  totalPlants: number;
  freePlants: number;
  totalUnits: number;
  freeUnits: number;
  plantsRevenue: number;
  othersRevenue: number;
  totalRevenue: number;
  totalPoints: number;
  customersCount: number;
  ratios: {
    dToC: number;
    dToS: number;
    pToC: number;
  };
  productivityPerHead: {
    demos: number;
    points: number;
    revenue: number;
    cust: number;
  };
  bomQuantities: Record<number, number>;
  closingStockTotal: number;
  advanceAmount: number;
  receivedAmount: number;
  pendingBalance: number;
  replacementsCount: number;
  replacedUnits: number;
}

export interface BpsSrRow {
  sl: number;
  userId: string;
  srName: string;
  employeeCode: string | null;
  managerName: string;
  role: string;
  pmd: number;
  demos: number;
  plantsByProduct: Record<number, BpsPlantTiers>;
  singlesByProduct: Record<number, number>;
  combosByProduct: Record<number, number>;
  totalUnits: number;
  freeUnits: number;
  plantsRevenue: number;
  othersRevenue: number;
  totalRevenue: number;
  totalPoints: number;
  customersCount: number;
  advanceAmount: number;
  receivedAmount: number;
  pendingBalance: number;
  replacementsCount: number;
  replacedUnits: number;
  avgPmdPerGroup: number;
  ratios: {
    dToC: number;
    dToS: number;
    pToC: number;
  };
  productivityPerHead: {
    demos: number;
    points: number;
    revenue: number;
    cust: number;
  };
}

export interface BpsStatementData {
  month: string;
  branchId: number | null;
  branchName: string;
  catalog: {
    plants: BpsProductCol[];
    singles: BpsProductCol[];
    combos: BpsProductCol[];
    physicalSkus: BpsProductCol[];
  };
  rows: BpsGroupRow[];
  srRows: BpsSrRow[];
  totals: BpsGroupRow;
  stockReconciliation: {
    productId: number;
    name: string;
    sku: string;
    unitLabel: string | null;
    soldPhysicalQty: number;
    replacedQty: number;
    closingStock: number;
  }[];
}

export interface ComputeBpsInput {
  month: string;
  branchId: number | null;
  branchName: string;
  users: {
    id: string;
    firstName: string;
    lastName: string;
    role: string;
    employeeCode: string | null;
    isActive: boolean;
  }[];
  managerLinks: { userId: string; managerId: string }[];
  products: {
    id: number;
    name: string;
    sku: string;
    productType: string;
    unitLabel: string | null;
    price: string | number;
    discPrice: string | number | null;
    bulkPrice: string | number | null;
    pointsPerQty: string | number | null;
  }[];
  componentRows: {
    comboProductId: number;
    componentProductId: number;
    quantityPerPack: number;
  }[];
  sales: {
    id: number;
    userId: string;
    managerId: string | null;
    customerId: string | null;
    customerName: string | null;
    status: string;
    cmrId?: string | null;
    registerType?: string;
    invoiceAmount?: string | number;
    advancePaymentAmount?: string | number;
    receivedAmount?: string | number;
    balanceAmount?: string | number;
  }[];
  saleItems: {
    saleId: number;
    productId: number;
    quantity: number;
    rate: string | number;
    totalAmount: string | number;
    ptsPerQty: string | number | null;
    totalPts: string | number | null;
    isFree: boolean;
    pricingTier: string | null;
  }[];
  dailyReports: { userId: string; reportDate: Date | string }[];
  customerVisits: { userId: string }[];
  closingStockByProduct: Map<number, number>;
  replacements?: {
    id: number;
    userId: string;
    status: string;
  }[];
  replacementItems?: {
    replacementId: number;
    productId: number;
    quantity: number;
  }[];
}

function emptyGroupRow(
  sl: number,
  key: string,
  gcName: string,
  managerName: string,
  isOfficeSales = false,
): BpsGroupRow {
  return {
    sl,
    key,
    gcName,
    managerName,
    isOfficeSales,
    groupHeadcount: 0,
    srCount: 0,
    pmd: 0,
    avgPmdPerGroup: 0,
    demos: 0,
    plantsByProduct: {},
    singlesByProduct: {},
    combosByProduct: {},
    totalSinglePlants: 0,
    totalDiscPlants: 0,
    totalBulkPlants: 0,
    totalPlants: 0,
    freePlants: 0,
    totalUnits: 0,
    freeUnits: 0,
    plantsRevenue: 0,
    othersRevenue: 0,
    totalRevenue: 0,
    totalPoints: 0,
    customersCount: 0,
    ratios: { dToC: 0, dToS: 0, pToC: 0 },
    productivityPerHead: { demos: 0, points: 0, revenue: 0, cust: 0 },
    bomQuantities: {},
    closingStockTotal: 0,
    advanceAmount: 0,
    receivedAmount: 0,
    pendingBalance: 0,
    replacementsCount: 0,
    replacedUnits: 0,
  };
}

function finalizeRowMetrics(row: BpsGroupRow): BpsGroupRow {
  row.avgPmdPerGroup =
    row.groupHeadcount > 0 ? row.pmd / 30 / row.groupHeadcount : 0;
  row.totalRevenue = row.plantsRevenue + row.othersRevenue;
  row.ratios = {
    dToC: row.customersCount > 0 ? row.demos / row.customersCount : 0,
    dToS: row.totalUnits > 0 ? row.demos / row.totalUnits : 0,
    pToC: row.customersCount > 0 ? row.totalUnits / row.customersCount : 0,
  };
  const headBase = row.avgPmdPerGroup;
  row.productivityPerHead = {
    demos: headBase > 0 ? row.demos / headBase : 0,
    points: headBase > 0 ? row.totalPoints / headBase : 0,
    revenue: headBase > 0 ? row.totalRevenue / headBase : 0,
    cust: headBase > 0 ? row.customersCount / headBase : 0,
  };
  return row;
}

export function computeBpsMatrix(input: ComputeBpsInput): BpsStatementData {
  const catalogProducts: BpsProductCol[] = input.products.map((p) => ({
    id: p.id,
    name: p.name,
    sku: p.sku,
    productType: p.productType || "single",
    unitLabel: p.unitLabel,
    price: Number(p.price) || 0,
    discPrice: p.discPrice !== null ? Number(p.discPrice) : null,
    bulkPrice: p.bulkPrice !== null ? Number(p.bulkPrice) : null,
    pointsPerQty: Number(p.pointsPerQty) || 0,
  }));

  const productById = new Map(catalogProducts.map((p) => [p.id, p]));
  const plants = catalogProducts.filter((p) => p.productType === "plant");
  const singles = catalogProducts.filter((p) => p.productType === "single");
  const combos = catalogProducts.filter((p) => p.productType === "combo");
  const physicalSkus = catalogProducts.filter((p) => p.productType !== "combo");

  const compMap = new Map<number, BomComponentEntry[]>();
  for (const c of input.componentRows) {
    const list = compMap.get(c.comboProductId) ?? [];
    list.push({
      componentProductId: c.componentProductId,
      quantityPerPack: c.quantityPerPack,
    });
    compMap.set(c.comboProductId, list);
  }

  const userById = new Map(input.users.map((u) => [u.id, u]));
  const primaryManagerOf = new Map<string, string>();
  for (const link of input.managerLinks) {
    if (!primaryManagerOf.has(link.userId)) {
      primaryManagerOf.set(link.userId, link.managerId);
    }
  }

  // Distinct PMD days per user
  const pmdDaysByUser = new Map<string, Set<string>>();
  for (const r of input.dailyReports) {
    const d =
      typeof r.reportDate === "string"
        ? r.reportDate.slice(0, 10)
        : r.reportDate.toISOString().slice(0, 10);
    let set = pmdDaysByUser.get(r.userId);
    if (!set) {
      set = new Set<string>();
      pmdDaysByUser.set(r.userId, set);
    }
    set.add(d);
  }

  // Demos count per user
  const demosByUser = new Map<string, number>();
  for (const v of input.customerVisits) {
    demosByUser.set(v.userId, (demosByUser.get(v.userId) ?? 0) + 1);
  }

  // Index sales & saleItems
  const activeSales = input.sales.filter((s) => s.status !== "Rejected");
  const itemsBySaleId = new Map<number, ComputeBpsInput["saleItems"]>();
  for (const item of input.saleItems) {
    const list = itemsBySaleId.get(item.saleId) ?? [];
    list.push(item);
    itemsBySaleId.set(item.saleId, list);
  }

  // Group sales by Manager / GC (or OFFICE SALES if no manager)
  const groupRowsMap = new Map<string, BpsGroupRow>();
  const groupCustomers = new Map<string, Set<string>>();
  const groupRawItems = new Map<
    string,
    { productId: number; quantity: number; productType: string }[]
  >();

  // Assign each user to a group key (their manager's ID, or their own ID if Manager/Admin, else OFFICE)
  const membersByGroup = new Map<string, Set<string>>();
  for (const u of input.users) {
    const mgrId =
      primaryManagerOf.get(u.id) ??
      (u.role === "Manager" ? u.id : "__OFFICE__");
    let set = membersByGroup.get(mgrId);
    if (!set) {
      set = new Set<string>();
      membersByGroup.set(mgrId, set);
    }
    set.add(u.id);
  }

  const getOrCreateGroup = (groupKey: string): BpsGroupRow => {
    let row = groupRowsMap.get(groupKey);
    if (!row) {
      const isOffice = groupKey === "__OFFICE__";
      const mgr = isOffice ? undefined : userById.get(groupKey);
      const topMgrId = mgr ? primaryManagerOf.get(mgr.id) : undefined;
      const topMgr = topMgrId ? userById.get(topMgrId) : undefined;
      const managerName = mgr
        ? `${mgr.firstName} ${mgr.lastName}`.trim()
        : "OFFICE SALES";
      const gcName = topMgr
        ? `${topMgr.firstName} ${topMgr.lastName}`.trim()
        : managerName;

      row = emptyGroupRow(
        groupRowsMap.size + 1,
        groupKey,
        gcName,
        managerName,
        isOffice,
      );

      const members = membersByGroup.get(groupKey);
      if (members) {
        row.groupHeadcount = isOffice ? 0 : 1;
        row.srCount = members.size;
        for (const uid of members) {
          row.pmd += pmdDaysByUser.get(uid)?.size ?? 0;
          row.demos += demosByUser.get(uid) ?? 0;
        }
      }

      groupRowsMap.set(groupKey, row);
      groupCustomers.set(groupKey, new Set<string>());
      groupRawItems.set(groupKey, []);
    }
    return row;
  };

  // Track SR-level rows as well
  const srRowsMap = new Map<string, BpsSrRow>();
  const srCustomers = new Map<string, Set<string>>();

  const getOrCreateSr = (userId: string): BpsSrRow => {
    let sr = srRowsMap.get(userId);
    if (!sr) {
      const u = userById.get(userId);
      const mgrId = primaryManagerOf.get(userId);
      const mgr = mgrId ? userById.get(mgrId) : undefined;
      sr = {
        sl: srRowsMap.size + 1,
        userId,
        srName: u ? `${u.firstName} ${u.lastName}`.trim() : userId,
        employeeCode: u?.employeeCode ?? null,
        managerName: mgr ? `${mgr.firstName} ${mgr.lastName}`.trim() : "Office",
        role: u?.role ?? "Employee",
        pmd: pmdDaysByUser.get(userId)?.size ?? 0,
        demos: demosByUser.get(userId) ?? 0,
        plantsByProduct: {},
        singlesByProduct: {},
        combosByProduct: {},
        totalUnits: 0,
        freeUnits: 0,
        plantsRevenue: 0,
        othersRevenue: 0,
        totalRevenue: 0,
        totalPoints: 0,
        customersCount: 0,
        advanceAmount: 0,
        receivedAmount: 0,
        pendingBalance: 0,
        replacementsCount: 0,
        replacedUnits: 0,
        avgPmdPerGroup: 0,
        ratios: { dToC: 0, dToS: 0, pToC: 0 },
        productivityPerHead: { demos: 0, points: 0, revenue: 0, cust: 0 },
      };
      srRowsMap.set(userId, sr);
      srCustomers.set(userId, new Set<string>());
    }
    return sr;
  };

  for (const sale of activeSales) {
    const groupKey =
      sale.managerId ?? primaryManagerOf.get(sale.userId) ?? "__OFFICE__";
    const row = getOrCreateGroup(groupKey);
    const sr = getOrCreateSr(sale.userId);

    const advAmt = Number(sale.advancePaymentAmount ?? 0) || 0;
    const recAmt = Number(sale.receivedAmount ?? 0) || 0;
    const balAmt = Number(sale.balanceAmount ?? 0) || 0;
    row.advanceAmount += advAmt;
    row.receivedAmount += recAmt;
    row.pendingBalance += balAmt;
    sr.advanceAmount += advAmt;
    sr.receivedAmount += recAmt;
    sr.pendingBalance += balAmt;

    const bpsMeta = sale.cmrId
      ? /^BPS:D(\d+):C(\d+)$/.exec(sale.cmrId)
      : null;
    if (bpsMeta) {
      const metaDemos = Number(bpsMeta[1]) || 0;
      const metaCusts = Number(bpsMeta[2]) || 0;
      row.demos += metaDemos;
      sr.demos += metaDemos;
      for (let ci = 0; ci < metaCusts; ci++) {
        const k = `bps-cust-${sale.id}-${ci}`;
        groupCustomers.get(groupKey)!.add(k);
        srCustomers.get(sale.userId)!.add(k);
      }
    } else {
      const custKey =
        sale.customerId ?? sale.customerName?.trim() ?? `sale-${sale.id}`;
      groupCustomers.get(groupKey)!.add(custKey);
      srCustomers.get(sale.userId)!.add(custKey);
    }

    const items = itemsBySaleId.get(sale.id) ?? [];
    if (items.length === 0 && Number(sale.invoiceAmount ?? 0) > 0) {
      const directRev = Number(sale.invoiceAmount);
      row.othersRevenue += directRev;
      sr.othersRevenue += directRev;
    }
    for (const item of items) {
      const prod = productById.get(item.productId);
      if (!prod) continue;

      const qty = item.quantity;
      const rate = Number(item.rate) || prod.price;
      const amount = item.isFree ? 0 : Number(item.totalAmount) || rate * qty;
      const itemPts =
        item.totalPts !== null && Number(item.totalPts) > 0
          ? Number(item.totalPts)
          : item.isFree
            ? 0
            : qty * (Number(item.ptsPerQty) || prod.pointsPerQty);

      const tier = resolvePricingTier({
        isFree: item.isFree,
        pricingTier: item.pricingTier,
        rate,
        discPrice: prod.discPrice,
        bulkPrice: prod.bulkPrice,
      });

      groupRawItems.get(groupKey)!.push({
        productId: prod.id,
        quantity: qty,
        productType: prod.productType,
      });

      if (prod.productType === "plant") {
        const gPlant = (row.plantsByProduct[prod.id] ??= {
          single: 0,
          disc: 0,
          bulk: 0,
          free: 0,
          total: 0,
        });
        const sPlant = (sr.plantsByProduct[prod.id] ??= {
          single: 0,
          disc: 0,
          bulk: 0,
          free: 0,
          total: 0,
        });

        gPlant[tier] += qty;
        sPlant[tier] += qty;

        if (tier === "free") {
          row.freePlants += qty;
          row.freeUnits += qty;
          sr.freeUnits += qty;
        } else {
          gPlant.total += qty;
          sPlant.total += qty;
          if (tier === "single") row.totalSinglePlants += qty;
          if (tier === "disc") row.totalDiscPlants += qty;
          if (tier === "bulk") row.totalBulkPlants += qty;
          row.totalPlants += qty;
          row.totalUnits += qty;
          sr.totalUnits += qty;
        }
        row.plantsRevenue += amount;
        sr.plantsRevenue += amount;
      } else if (prod.productType === "combo") {
        if (tier === "free") {
          row.freeUnits += qty;
          sr.freeUnits += qty;
        } else {
          row.combosByProduct[prod.id] =
            (row.combosByProduct[prod.id] ?? 0) + qty;
          sr.combosByProduct[prod.id] =
            (sr.combosByProduct[prod.id] ?? 0) + qty;
          row.totalUnits += qty;
          sr.totalUnits += qty;
        }
        row.othersRevenue += amount;
        sr.othersRevenue += amount;
      } else {
        if (tier === "free") {
          row.freeUnits += qty;
          sr.freeUnits += qty;
        } else {
          row.singlesByProduct[prod.id] =
            (row.singlesByProduct[prod.id] ?? 0) + qty;
          sr.singlesByProduct[prod.id] =
            (sr.singlesByProduct[prod.id] ?? 0) + qty;
          row.totalUnits += qty;
          sr.totalUnits += qty;
        }
        row.othersRevenue += amount;
        sr.othersRevenue += amount;
      }

      row.totalPoints += itemPts;
      sr.totalPoints += itemPts;
    }
  }

  // Ensure SRs/Groups with dailyReports or customerVisits appear even with 0 sales
  for (const uid of pmdDaysByUser.keys()) {
    const groupKey = primaryManagerOf.get(uid) ?? (userById.get(uid)?.role === "Manager" ? uid : "__OFFICE__");
    getOrCreateGroup(groupKey);
    getOrCreateSr(uid);
  }
  for (const uid of demosByUser.keys()) {
    const groupKey = primaryManagerOf.get(uid) ?? (userById.get(uid)?.role === "Manager" ? uid : "__OFFICE__");
    getOrCreateGroup(groupKey);
    getOrCreateSr(uid);
  }

  // Incorporate Replacements & Replacement Items (excluding Rejected)
  const activeReplacements = (input.replacements ?? []).filter(
    (r) => r.status !== "Rejected",
  );
  const repItemsByRepId = new Map<
    number,
    { productId: number; quantity: number }[]
  >();
  for (const ri of input.replacementItems ?? []) {
    const list = repItemsByRepId.get(ri.replacementId) ?? [];
    list.push({ productId: ri.productId, quantity: ri.quantity });
    repItemsByRepId.set(ri.replacementId, list);
  }
  const replacedPhysicalTotals = new Map<number, number>();
  for (const rep of activeReplacements) {
    const groupKey =
      primaryManagerOf.get(rep.userId) ??
      (userById.get(rep.userId)?.role === "Manager"
        ? rep.userId
        : "__OFFICE__");
    const row = getOrCreateGroup(groupKey);
    const sr = getOrCreateSr(rep.userId);
    row.replacementsCount += 1;
    sr.replacementsCount += 1;

    const rItems = repItemsByRepId.get(rep.id) ?? [];
    const rawRepItems: { productId: number; quantity: number; productType: string }[] = [];
    for (const ri of rItems) {
      row.replacedUnits += ri.quantity;
      sr.replacedUnits += ri.quantity;
      const prod = productById.get(ri.productId);
      if (prod) {
        rawRepItems.push({
          productId: prod.id,
          quantity: ri.quantity,
          productType: prod.productType,
        });
      }
    }
    const explodedRep = explodeSaleItemsToPhysicalSkus(rawRepItems, compMap);
    for (const e of explodedRep) {
      replacedPhysicalTotals.set(
        e.productId,
        (replacedPhysicalTotals.get(e.productId) ?? 0) + e.quantity,
      );
    }
  }

  // Finalize group rows + BOM explosion
  const rows: BpsGroupRow[] = [];
  const globalBomTotals = new Map<number, number>();

  let sl = 1;
  for (const [key, row] of groupRowsMap.entries()) {
    if (key === "__OFFICE__") continue;
    row.sl = sl++;
    row.customersCount = groupCustomers.get(key)?.size ?? 0;

    const exploded = explodeSaleItemsToPhysicalSkus(
      groupRawItems.get(key) ?? [],
      compMap,
    );
    for (const e of exploded) {
      row.bomQuantities[e.productId] = e.quantity;
      globalBomTotals.set(
        e.productId,
        (globalBomTotals.get(e.productId) ?? 0) + e.quantity,
      );
    }

    rows.push(finalizeRowMetrics(row));
  }

  // Append OFFICE SALES row at the end if present
  const officeRow = groupRowsMap.get("__OFFICE__");
  if (officeRow) {
    officeRow.sl = sl++;
    officeRow.customersCount = groupCustomers.get("__OFFICE__")?.size ?? 0;
    const exploded = explodeSaleItemsToPhysicalSkus(
      groupRawItems.get("__OFFICE__") ?? [],
      compMap,
    );
    for (const e of exploded) {
      officeRow.bomQuantities[e.productId] = e.quantity;
      globalBomTotals.set(
        e.productId,
        (globalBomTotals.get(e.productId) ?? 0) + e.quantity,
      );
    }
    rows.push(finalizeRowMetrics(officeRow));
  }

  // Finalize SR rows
  const srRows: BpsSrRow[] = Array.from(srRowsMap.entries()).map(
    ([uid, sr], idx) => {
      const customersCount = srCustomers.get(uid)?.size ?? 0;
      const totalRevenue = sr.plantsRevenue + sr.othersRevenue;
      const avgPmdPerGroup = sr.pmd / 30;
      return {
        ...sr,
        sl: idx + 1,
        customersCount,
        totalRevenue,
        avgPmdPerGroup,
        ratios: {
          dToC: customersCount > 0 ? sr.demos / customersCount : 0,
          dToS: sr.totalUnits > 0 ? sr.demos / sr.totalUnits : 0,
          pToC: customersCount > 0 ? sr.totalUnits / customersCount : 0,
        },
        productivityPerHead: {
          demos: avgPmdPerGroup > 0 ? sr.demos / avgPmdPerGroup : 0,
          points: avgPmdPerGroup > 0 ? sr.totalPoints / avgPmdPerGroup : 0,
          revenue: avgPmdPerGroup > 0 ? totalRevenue / avgPmdPerGroup : 0,
          cust: avgPmdPerGroup > 0 ? customersCount / avgPmdPerGroup : 0,
        },
      };
    },
  );

  // Compute Total Branch row
  const totals = emptyGroupRow(0, "__TOTAL__", "Total Branch", "All Managers");
  for (const r of rows) {
    totals.groupHeadcount += r.groupHeadcount;
    totals.srCount += r.srCount;
    totals.pmd += r.pmd;
    totals.demos += r.demos;
    totals.totalSinglePlants += r.totalSinglePlants;
    totals.totalDiscPlants += r.totalDiscPlants;
    totals.totalBulkPlants += r.totalBulkPlants;
    totals.totalPlants += r.totalPlants;
    totals.freePlants += r.freePlants;
    totals.totalUnits += r.totalUnits;
    totals.freeUnits += r.freeUnits;
    totals.plantsRevenue += r.plantsRevenue;
    totals.othersRevenue += r.othersRevenue;
    totals.totalPoints += r.totalPoints;
    totals.customersCount += r.customersCount;
    totals.advanceAmount += r.advanceAmount;
    totals.receivedAmount += r.receivedAmount;
    totals.pendingBalance += r.pendingBalance;
    totals.replacementsCount += r.replacementsCount;
    totals.replacedUnits += r.replacedUnits;

    for (const [pidStr, tiers] of Object.entries(r.plantsByProduct)) {
      const pid = Number(pidStr);
      const t = (totals.plantsByProduct[pid] ??= {
        single: 0,
        disc: 0,
        bulk: 0,
        free: 0,
        total: 0,
      });
      t.single += tiers.single;
      t.disc += tiers.disc;
      t.bulk += tiers.bulk;
      t.free += tiers.free;
      t.total += tiers.total;
    }
    for (const [pidStr, qty] of Object.entries(r.singlesByProduct)) {
      const pid = Number(pidStr);
      totals.singlesByProduct[pid] = (totals.singlesByProduct[pid] ?? 0) + qty;
    }
    for (const [pidStr, qty] of Object.entries(r.combosByProduct)) {
      const pid = Number(pidStr);
      totals.combosByProduct[pid] = (totals.combosByProduct[pid] ?? 0) + qty;
    }
    for (const [pidStr, qty] of Object.entries(r.bomQuantities)) {
      const pid = Number(pidStr);
      totals.bomQuantities[pid] = (totals.bomQuantities[pid] ?? 0) + qty;
    }
  }

  let closingStockTotal = 0;
  for (const qty of input.closingStockByProduct.values()) {
    closingStockTotal += qty;
  }
  totals.closingStockTotal = closingStockTotal;
  finalizeRowMetrics(totals);

  const stockReconciliation = physicalSkus.map((sku) => ({
    productId: sku.id,
    name: sku.name,
    sku: sku.sku,
    unitLabel: sku.unitLabel,
    soldPhysicalQty: globalBomTotals.get(sku.id) ?? 0,
    replacedQty: replacedPhysicalTotals.get(sku.id) ?? 0,
    closingStock: input.closingStockByProduct.get(sku.id) ?? 0,
  }));

  return {
    month: input.month,
    branchId: input.branchId,
    branchName: input.branchName,
    catalog: {
      plants,
      singles,
      combos,
      physicalSkus,
    },
    rows,
    srRows,
    totals,
    stockReconciliation,
  };
}
