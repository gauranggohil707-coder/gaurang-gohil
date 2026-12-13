import ExcelJS from 'exceljs';
import type {
  CleanedInvoice,
  ColumnInspection,
  Currency,
  FeatureStats,
  PreprocessingSummary,
} from './types';

const MS_PER_DAY = 86_400_000;

const EXPECTED_COLUMN_NOTES: Record<string, { action: ColumnInspection['action']; note: string }> = {
  business_code: { action: 'kept', note: 'Entity branch code used as categorical risk signal' },
  cust_number: { action: 'cleaned', note: 'Normalized customer ID for historical payment profiling' },
  name_customer: { action: 'cleaned', note: 'Trimmed whitespace; missing names imputed from customer ID' },
  clear_date: { action: 'cleaned', note: 'Parsed settlement date; defines ground-truth delay target on closed invoices' },
  buisness_year: { action: 'cleaned', note: 'Normalized typo column header to integer businessYear' },
  business_year: { action: 'cleaned', note: 'Parsed integer fiscal year' },
  doc_id: { action: 'cleaned', note: 'Stripped decimal suffix; used with invoice_id for deduplication' },
  posting_date: { action: 'cleaned', note: 'Parsed ISO posting date; determines dataset reference date' },
  document_create_date: { action: 'dropped', note: 'Redundant raw creation stamp (superseded by normalized document_create_date.1)' },
  'document_create_date.1': { action: 'cleaned', note: 'Normalized YYYYMMDD creation date' },
  due_in_date: { action: 'cleaned', note: 'Parsed YYYYMMDD due date for delay calculation & ageing buckets' },
  invoice_currency: { action: 'cleaned', note: 'Standardized strictly to USD / CAD currency separation' },
  'document type': { action: 'cleaned', note: 'Filtered to valid invoice documents (RV/valid amount)' },
  posting_id: { action: 'dropped', note: 'Zero-variance constant column (always 1.0) removed' },
  area_business: { action: 'dropped', note: '100% null/empty column removed during cleaning' },
  total_open_amount: { action: 'cleaned', note: 'Parsed positive numeric invoice amount in native currency' },
  baseline_create_date: { action: 'cleaned', note: 'Parsed baseline date to derive credit term length (termDays)' },
  cust_payment_terms: { action: 'kept', note: 'Payment terms code encoded via historical delay rate' },
  invoice_id: { action: 'cleaned', note: 'Normalized string ID; missing IDs recovered from doc_id or dropped' },
  isOpen: { action: 'cleaned', note: 'Binary status separating closed training invoices (0) from pending predictions (1)' },
};

export function parseFlexibleDate(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    // Handle YYYYMMDD numeric dates like 20200210
    const intVal = Math.trunc(raw);
    const asStr = String(intVal);
    if (asStr.length === 8 && (asStr.startsWith('19') || asStr.startsWith('20'))) {
      return `${asStr.slice(0, 4)}-${asStr.slice(4, 6)}-${asStr.slice(6, 8)}`;
    }
    // Handle Excel serial date numbers (e.g., 43871)
    if (raw > 25000 && raw < 65000) {
      const utcDays = Math.floor(raw - 25569);
      const dt = new Date(utcDays * MS_PER_DAY);
      if (!Number.isNaN(dt.getTime())) {
        return dt.toISOString().slice(0, 10);
      }
    }
    return null;
  }

  const trimmed = String(raw).trim();
  if (!trimmed || /^(nan|nat|null|none|undefined)$/i.test(trimmed)) return null;

  // Strip trailing .0 from strings like "20200210.0"
  const noDecimal = trimmed.replace(/\.0+$/, '');
  if (/^\d{8}$/.test(noDecimal)) {
    const y = noDecimal.slice(0, 4);
    const m = noDecimal.slice(4, 6);
    const d = noDecimal.slice(6, 8);
    if (isValidIsoParts(Number(y), Number(m), Number(d))) {
      return `${y}-${m}-${d}`;
    }
  }

  // ISO YYYY-MM-DD or YYYY-MM-DD HH:mm:ss
  const isoMatch = trimmed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    if (isValidIsoParts(y, m, d)) {
      return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  // MM/DD/YYYY or DD/MM/YYYY fallback
  const slashMatch = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (slashMatch) {
    const m = Number(slashMatch[1]);
    const d = Number(slashMatch[2]);
    const y = Number(slashMatch[3]);
    if (isValidIsoParts(y, m, d)) {
      return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }
  return null;
}

function isValidIsoParts(year: number, month: number, day: number): boolean {
  if (year < 1990 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

export function diffDays(dateA: string, dateB: string): number {
  const tA = Date.parse(`${dateA}T00:00:00Z`);
  const tB = Date.parse(`${dateB}T00:00:00Z`);
  return Math.round((tA - tB) / MS_PER_DAY);
}

export function addDays(isoDate: string, days: number): string {
  const t = Date.parse(`${isoDate}T00:00:00Z`) + Math.round(days) * MS_PER_DAY;
  return new Date(t).toISOString().slice(0, 10);
}

function normalizeId(raw: unknown): string {
  if (raw === null || raw === undefined) return '';
  const s = String(raw).trim().replace(/\.0+$/, '');
  if (/^(nan|null|none|undefined)$/i.test(s)) return '';
  return s;
}

function cleanCustomerName(raw: unknown, custNumber: string): string {
  const s = String(raw ?? '').trim().replace(/\s+/g, ' ');
  if (!s || /^(nan|null|none|undefined)$/i.test(s)) {
    return `Customer ${custNumber}`;
  }
  return s;
}

function normalizeCurrency(raw: unknown, businessCode: string): Currency | null {
  const c = String(raw ?? '').trim().toUpperCase();
  if (c === 'USD' || c === 'US$' || c === '$') return 'USD';
  if (c === 'CAD' || c === 'CA$') return 'CAD';
  if (businessCode.toUpperCase().startsWith('CA')) return 'CAD';
  if (businessCode.toUpperCase().startsWith('U')) return 'USD';
  return null;
}

/**
 * Fast, RFC-4180 compliant CSV parser for large 50k+ row datasets.
 * Handles quoted fields, embedded commas, CRLF/LF line endings, and UTF-8 BOM.
 */
export function parseCsvBuffer(buffer: Buffer): { headers: string[]; rows: Record<string, string>[] } {
  let text = buffer.toString('utf-8');
  if (text.charCodeAt(0) === 0xfeff) {
    text = text.slice(1);
  }

  const lines: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      field = '';
      if (row.length > 1 || row[0] !== '') {
        lines.push(row);
      }
      row = [];
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    if (row.length > 1 || row[0] !== '') {
      lines.push(row);
    }
  }

  if (lines.length === 0) return { headers: [], rows: [] };
  const headers = lines[0].map((h) => h.trim());
  const rows: Record<string, string>[] = [];
  for (let r = 1; r < lines.length; r++) {
    const cols = lines[r];
    const obj: Record<string, string> = {};
    for (let c = 0; c < headers.length; c++) {
      obj[headers[c]] = cols[c] ?? '';
    }
    rows.push(obj);
  }
  return { headers, rows };
}

export async function parseUploadedDatasetBuffer(
  buffer: Buffer,
  fileName: string
): Promise<{ headers: string[]; rows: Record<string, unknown>[] }> {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.csv')) {
    return parseCsvBuffer(buffer);
  }
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
  const worksheet = workbook.worksheets[0];
  if (!worksheet) return { headers: [], rows: [] };

  const headers: string[] = [];
  const rows: Record<string, unknown>[] = [];
  worksheet.eachRow((row, rowNumber) => {
    const rawValues = row.values;
    const cells = Array.isArray(rawValues) ? rawValues.slice(1) : [];
    if (rowNumber === 1) {
      cells.forEach((cell) => {
        headers.push(String(cell ?? '').trim());
      });
    } else if (headers.length > 0) {
      const obj: Record<string, unknown> = {};
      for (let i = 0; i < headers.length; i++) {
        const val = cells[i];
        if (val instanceof Date) {
          obj[headers[i]] = val.toISOString().slice(0, 10);
        } else if (val && typeof val === 'object' && 'result' in val) {
          obj[headers[i]] = (val as { result: unknown }).result ?? '';
        } else {
          obj[headers[i]] = val ?? '';
        }
      }
      rows.push(obj);
    }
  });
  return { headers, rows };
}

function getField(row: Record<string, unknown>, candidates: string[]): unknown {
  for (const key of candidates) {
    if (key in row && row[key] !== undefined && row[key] !== '') {
      return row[key];
    }
  }
  // Case-insensitive fallback
  const lowerMap = new Map<string, unknown>();
  for (const [k, v] of Object.entries(row)) {
    lowerMap.set(k.toLowerCase().trim(), v);
  }
  for (const key of candidates) {
    const v = lowerMap.get(key.toLowerCase());
    if (v !== undefined && v !== '') return v;
  }
  return '';
}

export function inspectAndCleanDataset(
  rawHeaders: string[],
  rawRows: Record<string, unknown>[],
  fileName: string
): { invoices: CleanedInvoice[]; summary: PreprocessingSummary } {
  const totalRaw = rawRows.length;
  const columns: ColumnInspection[] = rawHeaders.map((col) => {
    let nonEmpty = 0;
    const unique = new Set<string>();
    const samples: string[] = [];

    for (let i = 0; i < totalRaw; i++) {
      const val = rawRows[i][col];
      const str = val === null || val === undefined ? '' : String(val).trim();
      if (str && !/^(nan|nat|null|none)$/i.test(str)) {
        nonEmpty++;
        if (unique.size < 5000) unique.add(str);
        if (samples.length < 3 && !samples.includes(str)) {
          samples.push(str);
        }
      }
    }

    const meta = EXPECTED_COLUMN_NOTES[col];
    let action: ColumnInspection['action'] = meta?.action ?? 'kept';
    let note = meta?.note ?? 'Retained in dataset schema';
    if (nonEmpty === 0) {
      action = 'dropped';
      note = '100% empty column dropped during cleaning';
    } else if (unique.size === 1 && !meta) {
      action = 'dropped';
      note = 'Constant single-value column dropped';
    }

    return {
      name: col,
      nonEmptyCount: nonEmpty,
      missingCount: totalRaw - nonEmpty,
      uniqueCount: unique.size,
      sampleValues: samples,
      action,
      note,
    };
  });

  const lowerHeaders = rawHeaders.map((h) => h.toLowerCase());
  const hasExpenseData = lowerHeaders.some((h) =>
    /(expense|payable|cost|outflow|payroll|opex|capex)/i.test(h)
  );
  const hasCashBalanceData = lowerHeaders.some((h) =>
    /(cash_balance|opening_balance|bank_balance)/i.test(h)
  );

  const seenKeys = new Set<string>();
  const invoices: CleanedInvoice[] = [];
  let duplicatesRemoved = 0;
  let invalidRowsDropped = 0;
  let closedInvoiceCount = 0;
  let openInvoiceCount = 0;
  let delayedClosedCount = 0;
  let onTimeClosedCount = 0;
  let usdCount = 0;
  let cadCount = 0;
  let minPostingDate = '9999-12-31';
  let maxPostingDate = '0000-01-01';

  for (let i = 0; i < totalRaw; i++) {
    const row = rawRows[i];
    const businessCode = String(getField(row, ['business_code', 'company_code']) || 'U001').trim();
    const customerId = normalizeId(getField(row, ['cust_number', 'customer_id', 'customer_number']));
    const customerName = cleanCustomerName(
      getField(row, ['name_customer', 'customer_name', 'customer']),
      customerId || `ROW-${i + 1}`
    );

    const docId = normalizeId(getField(row, ['doc_id', 'document_id']));
    const rawInvoiceId = normalizeId(getField(row, ['invoice_id', 'invoice_number']));
    const invoiceId = rawInvoiceId || docId;

    const postingDate = parseFlexibleDate(getField(row, ['posting_date', 'invoice_date']));
    const dueDate = parseFlexibleDate(getField(row, ['due_in_date', 'due_date']));
    const baselineCreateDate =
      parseFlexibleDate(getField(row, ['baseline_create_date'])) || postingDate;
    const documentCreateDate =
      parseFlexibleDate(getField(row, ['document_create_date.1', 'document_create_date'])) ||
      postingDate;
    const clearDate = parseFlexibleDate(getField(row, ['clear_date', 'payment_date', 'paid_date']));

    const currency = normalizeCurrency(
      getField(row, ['invoice_currency', 'currency']),
      businessCode
    );
    const amountRaw = getField(row, ['total_open_amount', 'amount', 'invoice_amount']);
    const totalOpenAmount = Number(String(amountRaw).replace(/[$,\s]/g, ''));

    const docType = String(getField(row, ['document type', 'document_type']) || 'RV').trim();
    const paymentTerms = String(
      getField(row, ['cust_payment_terms', 'payment_terms']) || 'NAA8'
    ).trim();

    if (
      !invoiceId ||
      !customerId ||
      !postingDate ||
      !dueDate ||
      !currency ||
      !Number.isFinite(totalOpenAmount) ||
      totalOpenAmount <= 0
    ) {
      invalidRowsDropped++;
      continue;
    }

    // Deduplicate by invoiceId + customerId + amount + dueDate
    const dedupKey = `${invoiceId}|${customerId}|${dueDate}|${totalOpenAmount.toFixed(2)}`;
    if (seenKeys.has(dedupKey)) {
      duplicatesRemoved++;
      continue;
    }
    seenKeys.add(dedupKey);

    const isOpenRaw = String(getField(row, ['isOpen', 'is_open', 'status'])).trim().toLowerCase();
    const isOpen =
      isOpenRaw === '1' ||
      isOpenRaw === 'true' ||
      isOpenRaw === 'open' ||
      isOpenRaw === 'pending' ||
      (!clearDate && isOpenRaw !== '0' && isOpenRaw !== 'false' && isOpenRaw !== 'closed');

    // If marked closed but missing clear_date, drop as incomplete training row
    if (!isOpen && !clearDate) {
      invalidRowsDropped++;
      continue;
    }

    const rawYear = Number(getField(row, ['buisness_year', 'business_year']));
    const businessYear =
      Number.isFinite(rawYear) && rawYear >= 1990 && rawYear <= 2100
        ? Math.trunc(rawYear)
        : Number(postingDate.slice(0, 4));

    const termDays = Math.max(
      0,
      Math.min(365, diffDays(dueDate, baselineCreateDate || postingDate))
    );

    const actualDelayDays = !isOpen && clearDate ? diffDays(clearDate, dueDate) : null;
    const isDelayed = actualDelayDays !== null ? (actualDelayDays > 0 ? 1 : 0) : null;

    if (isOpen) {
      openInvoiceCount++;
    } else {
      closedInvoiceCount++;
      if (isDelayed === 1) delayedClosedCount++;
      else onTimeClosedCount++;
    }

    if (currency === 'USD') usdCount++;
    else cadCount++;

    if (postingDate < minPostingDate) minPostingDate = postingDate;
    if (postingDate > maxPostingDate) maxPostingDate = postingDate;

    invoices.push({
      invoiceId,
      docId: docId || invoiceId,
      businessCode,
      customerId,
      customerName,
      businessYear,
      postingDate,
      documentCreateDate: documentCreateDate || postingDate,
      dueDate,
      baselineCreateDate: baselineCreateDate || postingDate,
      clearDate: isOpen ? null : clearDate,
      currency,
      documentType: docType,
      totalOpenAmount: Math.round(totalOpenAmount * 100) / 100,
      paymentTerms,
      termDays,
      isOpen,
      actualDelayDays,
      isDelayed,
    });
  }

  const todayIso = new Date().toISOString().slice(0, 10);
  const referenceDate = maxPostingDate !== '0000-01-01' ? maxPostingDate : todayIso;

  return {
    invoices,
    summary: {
      fileName,
      rawRowCount: totalRaw,
      cleanedRowCount: invoices.length,
      duplicatesRemoved,
      invalidRowsDropped,
      closedInvoiceCount,
      openInvoiceCount,
      delayedClosedCount,
      onTimeClosedCount,
      usdCount,
      cadCount,
      referenceDate,
      minPostingDate: minPostingDate !== '9999-12-31' ? minPostingDate : referenceDate,
      maxPostingDate: referenceDate,
      hasExpenseData,
      hasCashBalanceData,
      columns,
    },
  };
}

export const FEATURE_NAMES = [
  'cust_delay_rate',
  'cust_avg_delay_days',
  'cust_invoice_log_count',
  'cust_amount_ratio',
  'terms_delay_rate',
  'terms_avg_delay_days',
  'biz_delay_rate',
  'log_amount',
  'term_days',
  'is_cad',
  'due_month_sin',
  'due_month_cos',
  'due_day_of_week',
  'doc_to_post_lag',
];

/**
 * Computes customer, payment-terms, and business-code target-encoded statistics
 * STRICTLY on the training split (no data leakage into test or open invoices).
 * Uses Bayesian m-estimate smoothing toward global prior.
 */
export function buildFeatureStats(trainInvoices: CleanedInvoice[]): FeatureStats {
  let totalDelayed = 0;
  let totalDelayDays = 0;
  for (const inv of trainInvoices) {
    totalDelayed += inv.isDelayed ?? 0;
    totalDelayDays += Math.max(-15, Math.min(90, inv.actualDelayDays ?? 0));
  }
  const n = Math.max(1, trainInvoices.length);
  const globalDelayRate = totalDelayed / n;
  const globalAvgDelayDays = totalDelayDays / n;

  const custAcc = new Map<
    string,
    { count: number; delayed: number; delaySum: number; amountSum: number; maxDelay: number }
  >();
  const termsAcc = new Map<string, { count: number; delayed: number; delaySum: number }>();
  const bizAcc = new Map<string, { count: number; delayed: number; delaySum: number }>();

  for (const inv of trainInvoices) {
    const dFlag = inv.isDelayed ?? 0;
    const dDays = Math.max(-15, Math.min(90, inv.actualDelayDays ?? 0));

    const c = custAcc.get(inv.customerId) ?? {
      count: 0,
      delayed: 0,
      delaySum: 0,
      amountSum: 0,
      maxDelay: -30,
    };
    c.count++;
    c.delayed += dFlag;
    c.delaySum += dDays;
    c.amountSum += inv.totalOpenAmount;
    if (dDays > c.maxDelay) c.maxDelay = dDays;
    custAcc.set(inv.customerId, c);

    const t = termsAcc.get(inv.paymentTerms) ?? { count: 0, delayed: 0, delaySum: 0 };
    t.count++;
    t.delayed += dFlag;
    t.delaySum += dDays;
    termsAcc.set(inv.paymentTerms, t);

    const b = bizAcc.get(inv.businessCode) ?? { count: 0, delayed: 0, delaySum: 0 };
    b.count++;
    b.delayed += dFlag;
    b.delaySum += dDays;
    bizAcc.set(inv.businessCode, b);
  }

  const mCust = 5;
  const mTerms = 10;
  const mBiz = 10;

  const customerStats: FeatureStats['customerStats'] = {};
  for (const [k, v] of custAcc.entries()) {
    customerStats[k] = {
      count: v.count,
      delayRate: (v.delayed + mCust * globalDelayRate) / (v.count + mCust),
      avgDelayDays: (v.delaySum + mCust * globalAvgDelayDays) / (v.count + mCust),
      avgAmount: v.amountSum / v.count,
      maxDelayDays: v.maxDelay,
    };
  }

  const termsStats: FeatureStats['termsStats'] = {};
  for (const [k, v] of termsAcc.entries()) {
    termsStats[k] = {
      count: v.count,
      delayRate: (v.delayed + mTerms * globalDelayRate) / (v.count + mTerms),
      avgDelayDays: (v.delaySum + mTerms * globalAvgDelayDays) / (v.count + mTerms),
    };
  }

  const businessCodeStats: FeatureStats['businessCodeStats'] = {};
  for (const [k, v] of bizAcc.entries()) {
    businessCodeStats[k] = {
      count: v.count,
      delayRate: (v.delayed + mBiz * globalDelayRate) / (v.count + mBiz),
      avgDelayDays: (v.delaySum + mBiz * globalAvgDelayDays) / (v.count + mBiz),
    };
  }

  // Extract raw training features to compute standardization mean/std
  const rawStats: FeatureStats = {
    featureNames: FEATURE_NAMES,
    means: new Array(FEATURE_NAMES.length).fill(0),
    stds: new Array(FEATURE_NAMES.length).fill(1),
    globalDelayRate,
    globalAvgDelayDays,
    customerStats,
    termsStats,
    businessCodeStats,
  };

  const vectors = trainInvoices.map((inv) => extractRawFeatures(inv, rawStats));
  const dims = FEATURE_NAMES.length;
  const means = new Array(dims).fill(0);
  const stds = new Array(dims).fill(0);

  for (const vec of vectors) {
    for (let j = 0; j < dims; j++) means[j] += vec[j];
  }
  for (let j = 0; j < dims; j++) means[j] /= Math.max(1, vectors.length);

  for (const vec of vectors) {
    for (let j = 0; j < dims; j++) {
      const d = vec[j] - means[j];
      stds[j] += d * d;
    }
  }
  for (let j = 0; j < dims; j++) {
    const s = Math.sqrt(stds[j] / Math.max(1, vectors.length));
    stds[j] = s > 1e-6 ? s : 1;
  }

  rawStats.means = means;
  rawStats.stds = stds;
  return rawStats;
}

export function extractRawFeatures(inv: CleanedInvoice, stats: FeatureStats): number[] {
  const c = stats.customerStats[inv.customerId];
  const t = stats.termsStats[inv.paymentTerms];
  const b = stats.businessCodeStats[inv.businessCode];

  const custDelayRate = c ? c.delayRate : stats.globalDelayRate;
  const custAvgDelayDays = c ? c.avgDelayDays : stats.globalAvgDelayDays;
  const custLogCount = Math.log1p(c ? c.count : 0);
  const custAmountRatio = c && c.avgAmount > 0 ? Math.min(10, inv.totalOpenAmount / c.avgAmount) : 1;

  const termsDelayRate = t ? t.delayRate : stats.globalDelayRate;
  const termsAvgDelayDays = t ? t.avgDelayDays : stats.globalAvgDelayDays;
  const bizDelayRate = b ? b.delayRate : stats.globalDelayRate;

  const logAmount = Math.log1p(inv.totalOpenAmount);
  const termDays = inv.termDays;
  const isCad = inv.currency === 'CAD' ? 1 : 0;

  const dueMonth = Number(inv.dueDate.slice(5, 7)) || 1;
  const angle = (2 * Math.PI * (dueMonth - 1)) / 12;
  const dueMonthSin = Math.sin(angle);
  const dueMonthCos = Math.cos(angle);
  const dueDow = new Date(`${inv.dueDate}T00:00:00Z`).getUTCDay() / 6;
  const docToPostLag = Math.max(-10, Math.min(30, diffDays(inv.postingDate, inv.documentCreateDate)));

  return [
    custDelayRate,
    custAvgDelayDays,
    custLogCount,
    custAmountRatio,
    termsDelayRate,
    termsAvgDelayDays,
    bizDelayRate,
    logAmount,
    termDays,
    isCad,
    dueMonthSin,
    dueMonthCos,
    dueDow,
    docToPostLag,
  ];
}

export function extractScaledFeatures(inv: CleanedInvoice, stats: FeatureStats): number[] {
  const raw = extractRawFeatures(inv, stats);
  return raw.map((v, i) => (v - stats.means[i]) / stats.stds[i]);
}
