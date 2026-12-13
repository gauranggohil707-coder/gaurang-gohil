import { addDays, diffDays } from './preprocessing';
import type {
  AgeingBucket,
  Currency,
  RiskCategory,
  ScoredInvoice,
} from './types';

export interface DashboardSummary {
  referenceDate: string;
  nextMonthKey: string; // YYYY-MM
  nextMonthLabel: string;
  outstandingUSD: number;
  outstandingCAD: number;
  pendingInvoicesCount: number;
  pendingUSDCount: number;
  pendingCADCount: number;
  highRiskInvoicesCount: number;
  mediumRiskInvoicesCount: number;
  lowRiskInvoicesCount: number;
  expectedCollectionsUSD: number; // risk-adjusted expected collections
  expectedCollectionsCAD: number;
  nextMonthForecastUSD: number;
  nextMonthForecastCAD: number;
  overdueInvoicesCount: number;
  overdueAmountUSD: number;
  overdueAmountCAD: number;
  riskSplitUSD: RiskSlice[];
  riskSplitCAD: RiskSlice[];
}

export interface RiskSlice {
  riskCategory: RiskCategory;
  label: string;
  count: number;
  amount: number;
  percentage: number;
}

export interface MonthlyForecastPoint {
  month: string; // YYYY-MM
  label: string;
  historicalCollections: number;
  expectedCollections: number; // by due_date
  predictedCollections: number; // by ML expected_payment_date
  invoiceDemandAmount: number;
  invoiceDemandCount: number;
  isForecastMonth: boolean;
}

export interface CurrencyForecastReport {
  currency: Currency;
  referenceDate: string;
  receivablesOnlyNotice: string;
  monthly: MonthlyForecastPoint[];
  peakDemandMonth: { month: string; label: string; amount: number; count: number } | null;
  lowestDemandMonth: { month: string; label: string; amount: number; count: number } | null;
  nextMonthPredicted: number;
  nextMonthExpected: number;
  avgMonthlyHistorical: number;
}

export interface AgeingBucketSummary {
  bucket: AgeingBucket;
  usdCount: number;
  usdAmount: number;
  cadCount: number;
  cadAmount: number;
}

export interface CustomerAgeingRow {
  customerId: string;
  customerName: string;
  currency: Currency;
  totalBalance: number;
  invoiceCount: number;
  avgRiskScore: number;
  highestRiskCategory: RiskCategory;
  current: number;
  days1to30: number;
  days31to60: number;
  days61to90: number;
  days90Plus: number;
}

export interface AgeingMonthOption {
  month: string; // YYYY-MM
  label: string;
  invoiceCount: number;
  usdAmount: number;
  cadAmount: number;
}

export interface AgeingReportData {
  generatedAt: string;
  referenceDate: string;
  selectedMonth: string | null;
  selectedMonthLabel: string;
  availableMonths: AgeingMonthOption[];
  buckets: AgeingBucketSummary[];
  usdTotals: {
    totalAmount: number;
    invoiceCount: number;
    current: number;
    days1to30: number;
    days31to60: number;
    days61to90: number;
    days90Plus: number;
  };
  cadTotals: {
    totalAmount: number;
    invoiceCount: number;
    current: number;
    days1to30: number;
    days31to60: number;
    days61to90: number;
    days90Plus: number;
  };
  customerBalances: CustomerAgeingRow[];
}

export interface ReminderPolicyDecision {
  shouldSchedule: boolean;
  policyLabel: string;
  daysBeforeDue: number | null;
  scheduledDate: string | null;
  urgency: 'Immediate' | 'Scheduled' | 'Monitor Only';
}

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatMonthLabel(ym: string): string {
  const [y, m] = ym.split('-');
  const idx = Number(m) - 1;
  return `${MONTH_SHORT[idx] ?? m} ${y}`;
}

export function getNextMonthKey(referenceDate: string): string {
  const y = Number(referenceDate.slice(0, 4));
  const m = Number(referenceDate.slice(5, 7));
  if (m === 12) return `${y + 1}-01`;
  return `${y}-${String(m + 1).padStart(2, '0')}`;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Computes reminder scheduling policy per specification:
 * - High Risk (>=70%): 10 days before due date
 * - Medium Risk (30-69%): 5 days before due date
 * - Low Risk (<30%): Monitored only (no automated reminder)
 */
export function evaluateReminderPolicy(
  invoice: Pick<ScoredInvoice, 'riskCategory' | 'dueDate' | 'isOpen'>,
  referenceDate: string
): ReminderPolicyDecision {
  if (!invoice.isOpen) {
    return {
      shouldSchedule: false,
      policyLabel: 'Settled invoice',
      daysBeforeDue: null,
      scheduledDate: null,
      urgency: 'Monitor Only',
    };
  }

  if (invoice.riskCategory === 'High') {
    const targetDate = addDays(invoice.dueDate, -10);
    const isImmediate = diffDays(referenceDate, targetDate) >= 0;
    return {
      shouldSchedule: true,
      policyLabel: 'High Risk (≥70%): Reminder 10 days prior to due date',
      daysBeforeDue: 10,
      scheduledDate: isImmediate ? referenceDate : targetDate,
      urgency: isImmediate ? 'Immediate' : 'Scheduled',
    };
  }

  if (invoice.riskCategory === 'Medium') {
    const targetDate = addDays(invoice.dueDate, -5);
    const isImmediate = diffDays(referenceDate, targetDate) >= 0;
    return {
      shouldSchedule: true,
      policyLabel: 'Medium Risk (30–69%): Reminder 5 days prior to due date',
      daysBeforeDue: 5,
      scheduledDate: isImmediate ? referenceDate : targetDate,
      urgency: isImmediate ? 'Immediate' : 'Scheduled',
    };
  }

  return {
    shouldSchedule: false,
    policyLabel: 'Low Risk (<30%): Monitored only',
    daysBeforeDue: null,
    scheduledDate: null,
    urgency: 'Monitor Only',
  };
}

export function computeDashboardSummary(
  invoices: ScoredInvoice[],
  referenceDate: string
): DashboardSummary {
  const open = invoices.filter((i) => i.isOpen);
  const nextMonthKey = getNextMonthKey(referenceDate);

  let outstandingUSD = 0;
  let outstandingCAD = 0;
  let pendingUSDCount = 0;
  let pendingCADCount = 0;
  let highRiskInvoicesCount = 0;
  let mediumRiskInvoicesCount = 0;
  let lowRiskInvoicesCount = 0;
  let expectedCollectionsUSD = 0;
  let expectedCollectionsCAD = 0;
  let nextMonthForecastUSD = 0;
  let nextMonthForecastCAD = 0;
  let overdueInvoicesCount = 0;
  let overdueAmountUSD = 0;
  let overdueAmountCAD = 0;

  const usdByRisk: Record<RiskCategory, { count: number; amount: number }> = {
    High: { count: 0, amount: 0 },
    Medium: { count: 0, amount: 0 },
    Low: { count: 0, amount: 0 },
  };
  const cadByRisk: Record<RiskCategory, { count: number; amount: number }> = {
    High: { count: 0, amount: 0 },
    Medium: { count: 0, amount: 0 },
    Low: { count: 0, amount: 0 },
  };

  for (const inv of open) {
    // Risk-weighted expected near-term collection factor based on delay probability
    const collectionWeight = Math.max(0.25, 1 - inv.delayProbability * 0.45);
    const expectedAmt = inv.totalOpenAmount * collectionWeight;

    if (inv.riskCategory === 'High') highRiskInvoicesCount++;
    else if (inv.riskCategory === 'Medium') mediumRiskInvoicesCount++;
    else lowRiskInvoicesCount++;

    if (inv.daysOverdue > 0) {
      overdueInvoicesCount++;
      if (inv.currency === 'USD') overdueAmountUSD += inv.totalOpenAmount;
      else overdueAmountCAD += inv.totalOpenAmount;
    }

    if (inv.currency === 'USD') {
      outstandingUSD += inv.totalOpenAmount;
      pendingUSDCount++;
      expectedCollectionsUSD += expectedAmt;
      usdByRisk[inv.riskCategory].count++;
      usdByRisk[inv.riskCategory].amount += inv.totalOpenAmount;
      if (inv.expectedPaymentDate.startsWith(nextMonthKey)) {
        nextMonthForecastUSD += inv.totalOpenAmount;
      }
    } else {
      outstandingCAD += inv.totalOpenAmount;
      pendingCADCount++;
      expectedCollectionsCAD += expectedAmt;
      cadByRisk[inv.riskCategory].count++;
      cadByRisk[inv.riskCategory].amount += inv.totalOpenAmount;
      if (inv.expectedPaymentDate.startsWith(nextMonthKey)) {
        nextMonthForecastCAD += inv.totalOpenAmount;
      }
    }
  }

  const buildSlices = (
    map: Record<RiskCategory, { count: number; amount: number }>,
    total: number
  ): RiskSlice[] => {
    const order: Array<{ cat: RiskCategory; label: string }> = [
      { cat: 'High', label: 'High Risk (≥70%)' },
      { cat: 'Medium', label: 'Medium Risk (30–69%)' },
      { cat: 'Low', label: 'Low Risk (<30%)' },
    ];
    return order.map(({ cat, label }) => ({
      riskCategory: cat,
      label,
      count: map[cat].count,
      amount: round2(map[cat].amount),
      percentage: total > 0 ? round2((map[cat].amount / total) * 100) : 0,
    }));
  };

  return {
    referenceDate,
    nextMonthKey,
    nextMonthLabel: formatMonthLabel(nextMonthKey),
    outstandingUSD: round2(outstandingUSD),
    outstandingCAD: round2(outstandingCAD),
    pendingInvoicesCount: open.length,
    pendingUSDCount,
    pendingCADCount,
    highRiskInvoicesCount,
    mediumRiskInvoicesCount,
    lowRiskInvoicesCount,
    expectedCollectionsUSD: round2(expectedCollectionsUSD),
    expectedCollectionsCAD: round2(expectedCollectionsCAD),
    nextMonthForecastUSD: round2(nextMonthForecastUSD),
    nextMonthForecastCAD: round2(nextMonthForecastCAD),
    overdueInvoicesCount,
    overdueAmountUSD: round2(overdueAmountUSD),
    overdueAmountCAD: round2(overdueAmountCAD),
    riskSplitUSD: buildSlices(usdByRisk, outstandingUSD),
    riskSplitCAD: buildSlices(cadByRisk, outstandingCAD),
  };
}

export function computeCurrencyForecast(
  invoices: ScoredInvoice[],
  currency: Currency,
  referenceDate: string,
  hasExpenseData = false,
  hasCashBalanceData = false
): CurrencyForecastReport {
  const filtered = invoices.filter((inv) => inv.currency === currency);
  const refMonth = referenceDate.slice(0, 7);
  const nextMonthKey = getNextMonthKey(referenceDate);

  const monthMap = new Map<
    string,
    {
      historicalCollections: number;
      expectedCollections: number;
      predictedCollections: number;
      invoiceDemandAmount: number;
      invoiceDemandCount: number;
    }
  >();

  const ensure = (ym: string) => {
    let row = monthMap.get(ym);
    if (!row) {
      row = {
        historicalCollections: 0,
        expectedCollections: 0,
        predictedCollections: 0,
        invoiceDemandAmount: 0,
        invoiceDemandCount: 0,
      };
      monthMap.set(ym, row);
    }
    return row;
  };

  for (const inv of filtered) {
    // Invoice demand tracked by posting month
    const postYm = inv.postingDate.slice(0, 7);
    const postBucket = ensure(postYm);
    postBucket.invoiceDemandAmount += inv.totalOpenAmount;
    postBucket.invoiceDemandCount += 1;

    if (!inv.isOpen && inv.clearDate) {
      const clearYm = inv.clearDate.slice(0, 7);
      ensure(clearYm).historicalCollections += inv.totalOpenAmount;
    } else if (inv.isOpen) {
      const dueYm = inv.dueDate.slice(0, 7);
      const predYm = inv.expectedPaymentDate.slice(0, 7);
      ensure(dueYm).expectedCollections += inv.totalOpenAmount;
      ensure(predYm).predictedCollections += inv.totalOpenAmount;
    }
  }

  const sortedMonths = Array.from(monthMap.keys()).sort();

  // Historical baseline average across completed full months with historical collections
  const histVals = sortedMonths
    .filter((m) => m < refMonth)
    .map((m) => monthMap.get(m)!.historicalCollections)
    .filter((v) => v > 0);
  const avgMonthlyHistorical =
    histVals.length > 0 ? histVals.reduce((a, b) => a + b, 0) / histVals.length : 0;

  const monthly: MonthlyForecastPoint[] = sortedMonths.map((ym) => {
    const entry = monthMap.get(ym)!;
    const isForecastMonth = ym >= refMonth;
    const expected = round2(entry.expectedCollections);
    const predicted = round2(entry.predictedCollections);
    const historical = round2(entry.historicalCollections);

    return {
      month: ym,
      label: formatMonthLabel(ym),
      historicalCollections: historical,
      expectedCollections: expected,
      predictedCollections: predicted,
      invoiceDemandAmount: round2(entry.invoiceDemandAmount),
      invoiceDemandCount: entry.invoiceDemandCount,
      isForecastMonth,
    };
  });

  // Identify peak & lowest demand months (among months with at least 5 invoices to exclude partial boundary outliers)
  const demandCandidates = monthly.filter((m) => m.invoiceDemandCount >= 5);
  const pool = demandCandidates.length > 0 ? demandCandidates : monthly.filter((m) => m.invoiceDemandCount > 0);

  let peakDemandMonth: CurrencyForecastReport['peakDemandMonth'] = null;
  let lowestDemandMonth: CurrencyForecastReport['lowestDemandMonth'] = null;

  if (pool.length > 0) {
    const peak = pool.reduce((best, cur) =>
      cur.invoiceDemandAmount > best.invoiceDemandAmount ? cur : best
    );
    const low = pool.reduce((best, cur) =>
      cur.invoiceDemandAmount < best.invoiceDemandAmount ? cur : best
    );
    peakDemandMonth = {
      month: peak.month,
      label: peak.label,
      amount: peak.invoiceDemandAmount,
      count: peak.invoiceDemandCount,
    };
    lowestDemandMonth = {
      month: low.month,
      label: low.label,
      amount: low.invoiceDemandAmount,
      count: low.invoiceDemandCount,
    };
  }

  const nextMonthEntry = monthly.find((m) => m.month === nextMonthKey);

  const receivablesOnlyNotice =
    !hasExpenseData && !hasCashBalanceData
      ? 'Receivables-Only Forecast: Expense outflows and opening cash balance data are absent from the uploaded dataset. Projections reflect accounts receivable inflows only.'
      : 'Full cash flow scope active based on uploaded ledger columns.';

  return {
    currency,
    referenceDate,
    receivablesOnlyNotice,
    monthly,
    peakDemandMonth,
    lowestDemandMonth,
    nextMonthPredicted: nextMonthEntry?.predictedCollections ?? 0,
    nextMonthExpected: nextMonthEntry?.expectedCollections ?? 0,
    avgMonthlyHistorical: round2(avgMonthlyHistorical),
  };
}

export function filterOpenInvoicesByMonth(
  invoices: ScoredInvoice[],
  month?: string | null
): ScoredInvoice[] {
  const open = invoices.filter((i) => i.isOpen);
  if (!month || month === 'all') return open;
  return open.filter((i) => i.dueDate.slice(0, 7) === month);
}

export function getAvailableAgeingMonths(invoices: ScoredInvoice[]): AgeingMonthOption[] {
  const open = invoices.filter((i) => i.isOpen);
  const byMonth = new Map<string, { invoiceCount: number; usdAmount: number; cadAmount: number }>();

  for (const inv of open) {
    const ym = inv.dueDate.slice(0, 7);
    let entry = byMonth.get(ym);
    if (!entry) {
      entry = { invoiceCount: 0, usdAmount: 0, cadAmount: 0 };
      byMonth.set(ym, entry);
    }
    entry.invoiceCount++;
    if (inv.currency === 'USD') entry.usdAmount += inv.totalOpenAmount;
    else entry.cadAmount += inv.totalOpenAmount;
  }

  return Array.from(byMonth.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([month, data]) => ({
      month,
      label: formatMonthLabel(month),
      invoiceCount: data.invoiceCount,
      usdAmount: round2(data.usdAmount),
      cadAmount: round2(data.cadAmount),
    }));
}

export function computeAgeingReport(
  invoices: ScoredInvoice[],
  referenceDate: string,
  month?: string | null
): AgeingReportData {
  const normalizedMonth = month && /^\d{4}-\d{2}$/.test(month) ? month : null;
  const availableMonths = getAvailableAgeingMonths(invoices);
  const open = filterOpenInvoicesByMonth(invoices, normalizedMonth);
  const bucketOrder: AgeingBucket[] = ['Current', '1-30', '31-60', '61-90', '90+'];

  const bucketMap: Record<AgeingBucket, AgeingBucketSummary> = {
    Current: { bucket: 'Current', usdCount: 0, usdAmount: 0, cadCount: 0, cadAmount: 0 },
    '1-30': { bucket: '1-30', usdCount: 0, usdAmount: 0, cadCount: 0, cadAmount: 0 },
    '31-60': { bucket: '31-60', usdCount: 0, usdAmount: 0, cadCount: 0, cadAmount: 0 },
    '61-90': { bucket: '61-90', usdCount: 0, usdAmount: 0, cadCount: 0, cadAmount: 0 },
    '90+': { bucket: '90+', usdCount: 0, usdAmount: 0, cadCount: 0, cadAmount: 0 },
  };

  const custMap = new Map<
    string,
    {
      customerId: string;
      customerName: string;
      currency: Currency;
      totalBalance: number;
      invoiceCount: number;
      riskScoreSum: number;
      maxRiskRank: number;
      current: number;
      days1to30: number;
      days31to60: number;
      days61to90: number;
      days90Plus: number;
    }
  >();

  const riskRank = (r: RiskCategory) => (r === 'High' ? 3 : r === 'Medium' ? 2 : 1);

  for (const inv of open) {
    const b = bucketMap[inv.ageingBucket];
    if (inv.currency === 'USD') {
      b.usdCount++;
      b.usdAmount += inv.totalOpenAmount;
    } else {
      b.cadCount++;
      b.cadAmount += inv.totalOpenAmount;
    }

    const key = `${inv.customerId}|${inv.currency}`;
    let c = custMap.get(key);
    if (!c) {
      c = {
        customerId: inv.customerId,
        customerName: inv.customerName,
        currency: inv.currency,
        totalBalance: 0,
        invoiceCount: 0,
        riskScoreSum: 0,
        maxRiskRank: 1,
        current: 0,
        days1to30: 0,
        days31to60: 0,
        days61to90: 0,
        days90Plus: 0,
      };
      custMap.set(key, c);
    }
    c.totalBalance += inv.totalOpenAmount;
    c.invoiceCount++;
    c.riskScoreSum += inv.riskScore;
    c.maxRiskRank = Math.max(c.maxRiskRank, riskRank(inv.riskCategory));

    if (inv.ageingBucket === 'Current') c.current += inv.totalOpenAmount;
    else if (inv.ageingBucket === '1-30') c.days1to30 += inv.totalOpenAmount;
    else if (inv.ageingBucket === '31-60') c.days31to60 += inv.totalOpenAmount;
    else if (inv.ageingBucket === '61-90') c.days61to90 += inv.totalOpenAmount;
    else c.days90Plus += inv.totalOpenAmount;
  }

  const buckets = bucketOrder.map((bk) => ({
    ...bucketMap[bk],
    usdAmount: round2(bucketMap[bk].usdAmount),
    cadAmount: round2(bucketMap[bk].cadAmount),
  }));

  const usdTotals = {
    totalAmount: round2(buckets.reduce((s, b) => s + b.usdAmount, 0)),
    invoiceCount: buckets.reduce((s, b) => s + b.usdCount, 0),
    current: bucketMap['Current'].usdAmount,
    days1to30: bucketMap['1-30'].usdAmount,
    days31to60: bucketMap['31-60'].usdAmount,
    days61to90: bucketMap['61-90'].usdAmount,
    days90Plus: bucketMap['90+'].usdAmount,
  };
  usdTotals.current = round2(usdTotals.current);
  usdTotals.days1to30 = round2(usdTotals.days1to30);
  usdTotals.days31to60 = round2(usdTotals.days31to60);
  usdTotals.days61to90 = round2(usdTotals.days61to90);
  usdTotals.days90Plus = round2(usdTotals.days90Plus);

  const cadTotals = {
    totalAmount: round2(buckets.reduce((s, b) => s + b.cadAmount, 0)),
    invoiceCount: buckets.reduce((s, b) => s + b.cadCount, 0),
    current: round2(bucketMap['Current'].cadAmount),
    days1to30: round2(bucketMap['1-30'].cadAmount),
    days31to60: round2(bucketMap['31-60'].cadAmount),
    days61to90: round2(bucketMap['61-90'].cadAmount),
    days90Plus: round2(bucketMap['90+'].cadAmount),
  };

  const customerBalances: CustomerAgeingRow[] = Array.from(custMap.values())
    .map((c) => ({
      customerId: c.customerId,
      customerName: c.customerName,
      currency: c.currency,
      totalBalance: round2(c.totalBalance),
      invoiceCount: c.invoiceCount,
      avgRiskScore: Math.round((c.riskScoreSum / Math.max(1, c.invoiceCount)) * 10) / 10,
      highestRiskCategory: (c.maxRiskRank === 3
        ? 'High'
        : c.maxRiskRank === 2
          ? 'Medium'
          : 'Low') as RiskCategory,
      current: round2(c.current),
      days1to30: round2(c.days1to30),
      days31to60: round2(c.days31to60),
      days61to90: round2(c.days61to90),
      days90Plus: round2(c.days90Plus),
    }))
    .sort((a, b) => b.totalBalance - a.totalBalance);

  return {
    generatedAt: new Date().toISOString(),
    referenceDate,
    selectedMonth: normalizedMonth,
    selectedMonthLabel: normalizedMonth
      ? formatMonthLabel(normalizedMonth)
      : 'All Months (Full Portfolio)',
    availableMonths,
    buckets,
    usdTotals,
    cadTotals,
    customerBalances,
  };
}
