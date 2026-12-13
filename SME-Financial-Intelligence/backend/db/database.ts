import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  computeAgeingReport,
  computeCurrencyForecast,
  computeDashboardSummary,
  evaluateReminderPolicy,
} from '../../model/analytics';
import {
  inspectAndCleanDataset,
  parseCsvBuffer,
  parseUploadedDatasetBuffer,
} from '../../model/preprocessing';
import {
  DEFAULT_MODEL_PATH,
  loadSavedModel,
  scoreInvoices,
  trainAndCompareModels,
} from '../../model/train';
import type {
  Currency,
  ModelEvaluation,
  PreprocessingSummary,
  RiskCategory,
  ScoredInvoice,
  TrainedModelArtifact,
} from '../../model/types';

export interface StoredDatasetMeta {
  datasetId: string;
  userId: string;
  fileName: string;
  referenceDate: string;
  summary: PreprocessingSummary;
  evaluations: ModelEvaluation[];
  bestModelName: string;
  createdAt: string;
}

export interface ReminderRecord {
  id: string;
  userId: string;
  datasetId: string;
  invoiceId: string;
  customerId: string;
  customerName: string;
  recipientEmail: string;
  amount: number;
  currency: Currency;
  riskCategory: RiskCategory;
  riskScore: number;
  dueDate: string;
  expectedPaymentDate: string;
  scheduledDate: string;
  policyLabel: string;
  status: 'scheduled' | 'pending_approval' | 'sent' | 'rejected';
  subject: string;
  body: string;
  sentVia: string | null;
  sentAt: string | null;
  gmailMessageId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ChatMessageEntry {
  id: string;
  userId: string;
  datasetId: string;
  role: 'user' | 'assistant';
  content: string;
  payloadJson: string | null;
  createdAt: string;
}

const DB_DIR = path.resolve(process.cwd(), 'SME-Financial-Intelligence', 'backend', 'db', 'data');
const DB_PATH = path.join(DB_DIR, 'ledgerpulse.sqlite');
export const BUNDLED_DATASET_PATH = path.resolve(
  process.cwd(),
  'public',
  'assets',
  'aistudio',
  'dataset__1__3409441a.csv'
);

let dbInstance: DatabaseSync | null = null;

// In-memory LRU cache per (userId:datasetId) for instant analytics over 50k rows
const scoredCache = new Map<
  string,
  {
    meta: StoredDatasetMeta;
    invoices: ScoredInvoice[];
  }
>();

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;
  fs.mkdirSync(DB_DIR, { recursive: true });
  const db = new DatabaseSync(DB_PATH);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS datasets (
      dataset_id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      file_name TEXT NOT NULL,
      reference_date TEXT NOT NULL,
      summary_json TEXT NOT NULL,
      evaluations_json TEXT NOT NULL,
      best_model_name TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_datasets_user ON datasets(user_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS invoices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL,
      dataset_id TEXT NOT NULL,
      invoice_id TEXT NOT NULL,
      doc_id TEXT NOT NULL,
      business_code TEXT NOT NULL,
      customer_id TEXT NOT NULL,
      customer_name TEXT NOT NULL,
      business_year INTEGER NOT NULL,
      posting_date TEXT NOT NULL,
      document_create_date TEXT NOT NULL,
      due_date TEXT NOT NULL,
      baseline_create_date TEXT NOT NULL,
      clear_date TEXT,
      currency TEXT NOT NULL,
      document_type TEXT NOT NULL,
      total_open_amount REAL NOT NULL,
      payment_terms TEXT NOT NULL,
      term_days INTEGER NOT NULL,
      is_open INTEGER NOT NULL,
      actual_delay_days INTEGER,
      is_delayed INTEGER,
      delay_probability REAL NOT NULL,
      risk_score REAL NOT NULL,
      risk_category TEXT NOT NULL,
      predicted_delay_days INTEGER NOT NULL,
      expected_payment_date TEXT NOT NULL,
      days_overdue INTEGER NOT NULL,
      ageing_bucket TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_invoices_scope ON invoices(user_id, dataset_id, is_open, currency, risk_category);
    CREATE INDEX IF NOT EXISTS idx_invoices_lookup ON invoices(user_id, dataset_id, invoice_id);

    CREATE TABLE IF NOT EXISTS reminders (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      dataset_id TEXT NOT NULL,
      invoice_id TEXT NOT NULL,
      customer_id TEXT NOT NULL,
      customer_name TEXT NOT NULL,
      recipient_email TEXT NOT NULL,
      amount REAL NOT NULL,
      currency TEXT NOT NULL,
      risk_category TEXT NOT NULL,
      risk_score REAL NOT NULL,
      due_date TEXT NOT NULL,
      expected_payment_date TEXT NOT NULL,
      scheduled_date TEXT NOT NULL,
      policy_label TEXT NOT NULL,
      status TEXT NOT NULL,
      subject TEXT NOT NULL,
      body TEXT NOT NULL,
      sent_via TEXT,
      sent_at TEXT,
      gmail_message_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_reminders_user ON reminders(user_id, dataset_id, status);
    CREATE INDEX IF NOT EXISTS idx_reminders_dedup ON reminders(user_id, dataset_id, invoice_id, status);

    CREATE TABLE IF NOT EXISTS chat_history (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      dataset_id TEXT NOT NULL,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      payload_json TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_chat_user ON chat_history(user_id, dataset_id, created_at ASC);
  `);

  dbInstance = db;
  return db;
}

export function listUserDatasets(userId: string): StoredDatasetMeta[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT dataset_id, user_id, file_name, reference_date, summary_json, evaluations_json, best_model_name, created_at
       FROM datasets WHERE user_id = ? ORDER BY created_at DESC LIMIT 25`
    )
    .all(userId) as Array<Record<string, unknown>>;

  return rows.map((r) => ({
    datasetId: String(r.dataset_id),
    userId: String(r.user_id),
    fileName: String(r.file_name),
    referenceDate: String(r.reference_date),
    summary: JSON.parse(String(r.summary_json)) as PreprocessingSummary,
    evaluations: JSON.parse(String(r.evaluations_json)) as ModelEvaluation[],
    bestModelName: String(r.best_model_name),
    createdAt: String(r.created_at),
  }));
}

export function getActiveDatasetMeta(userId: string): StoredDatasetMeta | null {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT dataset_id, user_id, file_name, reference_date, summary_json, evaluations_json, best_model_name, created_at
       FROM datasets WHERE user_id = ? AND is_active = 1 ORDER BY created_at DESC LIMIT 1`
    )
    .get(userId) as Record<string, unknown> | undefined;

  if (!row) return null;
  return {
    datasetId: String(row.dataset_id),
    userId: String(row.user_id),
    fileName: String(row.file_name),
    referenceDate: String(row.reference_date),
    summary: JSON.parse(String(row.summary_json)) as PreprocessingSummary,
    evaluations: JSON.parse(String(row.evaluations_json)) as ModelEvaluation[],
    bestModelName: String(row.best_model_name),
    createdAt: String(row.created_at),
  };
}

export function setActiveDataset(userId: string, datasetId: string): StoredDatasetMeta | null {
  const db = getDb();
  const existing = db
    .prepare(`SELECT dataset_id FROM datasets WHERE user_id = ? AND dataset_id = ?`)
    .get(userId, datasetId);
  if (!existing) return null;

  db.prepare(`UPDATE datasets SET is_active = 0 WHERE user_id = ?`).run(userId);
  db.prepare(`UPDATE datasets SET is_active = 1 WHERE user_id = ? AND dataset_id = ?`).run(
    userId,
    datasetId
  );
  return getActiveDatasetMeta(userId);
}

/**
 * Ingests a CSV/Excel buffer for a specific user, cleans data, trains & compares ML models
 * (or reuses saved best model when loading the bundled baseline dataset quickly),
 * scores all invoices, and persists everything into SQLite isolated strictly to `userId`.
 */
function ingestParsedDatasetForUser(
  userId: string,
  parsed: { headers: string[]; rows: Record<string, unknown>[] },
  fileName: string,
  options: { reuseSavedModelIfMatching?: boolean } = {}
): { meta: StoredDatasetMeta; invoices: ScoredInvoice[]; artifact: TrainedModelArtifact } {
  if (parsed.rows.length === 0) {
    throw new Error('Uploaded file contains no data rows.');
  }

  const { invoices: cleaned, summary } = inspectAndCleanDataset(
    parsed.headers,
    parsed.rows,
    fileName
  );
  if (cleaned.length === 0) {
    throw new Error(
      'No valid invoice rows remained after cleaning. Please verify columns (cust_number, due_in_date, total_open_amount, invoice_currency).'
    );
  }

  let artifact: TrainedModelArtifact | null = null;
  if (options.reuseSavedModelIfMatching) {
    const saved = loadSavedModel(DEFAULT_MODEL_PATH);
    if (saved && saved.datasetName === fileName) {
      artifact = saved;
    }
  }
  if (!artifact) {
    artifact = trainAndCompareModels(cleaned, fileName, DEFAULT_MODEL_PATH);
  }

  const scored = scoreInvoices(cleaned, artifact, summary.referenceDate);
  const datasetId = `ds_${crypto.randomBytes(6).toString('hex')}`;
  const createdAt = new Date().toISOString();

  const db = getDb();
  db.exec('BEGIN IMMEDIATE;');
  try {
    db.prepare(`UPDATE datasets SET is_active = 0 WHERE user_id = ?`).run(userId);
    db.prepare(
      `INSERT INTO datasets (dataset_id, user_id, file_name, reference_date, summary_json, evaluations_json, best_model_name, is_active, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`
    ).run(
      datasetId,
      userId,
      fileName,
      summary.referenceDate,
      JSON.stringify(summary),
      JSON.stringify(artifact.evaluations),
      artifact.bestModelName,
      createdAt
    );

    const insertInv = db.prepare(`
      INSERT INTO invoices (
        user_id, dataset_id, invoice_id, doc_id, business_code, customer_id, customer_name,
        business_year, posting_date, document_create_date, due_date, baseline_create_date,
        clear_date, currency, document_type, total_open_amount, payment_terms, term_days,
        is_open, actual_delay_days, is_delayed, delay_probability, risk_score, risk_category,
        predicted_delay_days, expected_payment_date, days_overdue, ageing_bucket
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const inv of scored) {
      insertInv.run(
        userId,
        datasetId,
        inv.invoiceId,
        inv.docId,
        inv.businessCode,
        inv.customerId,
        inv.customerName,
        inv.businessYear,
        inv.postingDate,
        inv.documentCreateDate,
        inv.dueDate,
        inv.baselineCreateDate,
        inv.clearDate,
        inv.currency,
        inv.documentType,
        inv.totalOpenAmount,
        inv.paymentTerms,
        inv.termDays,
        inv.isOpen ? 1 : 0,
        inv.actualDelayDays,
        inv.isDelayed,
        inv.delayProbability,
        inv.riskScore,
        inv.riskCategory,
        inv.predictedDelayDays,
        inv.expectedPaymentDate,
        inv.daysOverdue,
        inv.ageingBucket
      );
    }

    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }

  const meta: StoredDatasetMeta = {
    datasetId,
    userId,
    fileName,
    referenceDate: summary.referenceDate,
    summary,
    evaluations: artifact.evaluations,
    bestModelName: artifact.bestModelName,
    createdAt,
  };

  scoredCache.set(`${userId}:${datasetId}`, { meta, invoices: scored });
  return { meta, invoices: scored, artifact };
}

/**
 * Async wrapper for CSV/Excel (.xlsx) uploads using ExcelJS for workbook parsing.
 */
export async function ingestDatasetForUser(
  userId: string,
  buffer: Buffer,
  fileName: string,
  options: { reuseSavedModelIfMatching?: boolean } = {}
): Promise<{ meta: StoredDatasetMeta; invoices: ScoredInvoice[]; artifact: TrainedModelArtifact }> {
  const parsed = await parseUploadedDatasetBuffer(buffer, fileName);
  return ingestParsedDatasetForUser(userId, parsed, fileName, options);
}

/**
 * Ensures every user starts with the uploaded 50,000-row receivables dataset pre-loaded
 * and scored into their own isolated workspace on first access.
 */
export function ensureUserHasDataset(userId: string): {
  meta: StoredDatasetMeta;
  invoices: ScoredInvoice[];
} {
  let meta = getActiveDatasetMeta(userId);
  if (!meta) {
    if (!fs.existsSync(BUNDLED_DATASET_PATH)) {
      throw new Error('Default uploaded dataset file is missing on server.');
    }
    const buf = fs.readFileSync(BUNDLED_DATASET_PATH);
    const parsed = parseCsvBuffer(buf);
    const ingested = ingestParsedDatasetForUser(userId, parsed, 'dataset__1__3409441a.csv', {
      reuseSavedModelIfMatching: true,
    });
    return { meta: ingested.meta, invoices: ingested.invoices };
  }

  const cacheKey = `${userId}:${meta.datasetId}`;
  const cached = scoredCache.get(cacheKey);
  if (cached) return cached;

  const db = getDb();
  const rows = db
    .prepare(
      `SELECT invoice_id, doc_id, business_code, customer_id, customer_name, business_year,
              posting_date, document_create_date, due_date, baseline_create_date, clear_date,
              currency, document_type, total_open_amount, payment_terms, term_days, is_open,
              actual_delay_days, is_delayed, delay_probability, risk_score, risk_category,
              predicted_delay_days, expected_payment_date, days_overdue, ageing_bucket
       FROM invoices WHERE user_id = ? AND dataset_id = ?`
    )
    .all(userId, meta.datasetId) as Array<Record<string, unknown>>;

  const invoices: ScoredInvoice[] = rows.map((r) => ({
    invoiceId: String(r.invoice_id),
    docId: String(r.doc_id),
    businessCode: String(r.business_code),
    customerId: String(r.customer_id),
    customerName: String(r.customer_name),
    businessYear: Number(r.business_year),
    postingDate: String(r.posting_date),
    documentCreateDate: String(r.document_create_date),
    dueDate: String(r.due_date),
    baselineCreateDate: String(r.baseline_create_date),
    clearDate: r.clear_date ? String(r.clear_date) : null,
    currency: String(r.currency) as Currency,
    documentType: String(r.document_type),
    totalOpenAmount: Number(r.total_open_amount),
    paymentTerms: String(r.payment_terms),
    termDays: Number(r.term_days),
    isOpen: Number(r.is_open) === 1,
    actualDelayDays: r.actual_delay_days !== null ? Number(r.actual_delay_days) : null,
    isDelayed: r.is_delayed !== null ? Number(r.is_delayed) : null,
    delayProbability: Number(r.delay_probability),
    riskScore: Number(r.risk_score),
    riskCategory: String(r.risk_category) as RiskCategory,
    predictedDelayDays: Number(r.predicted_delay_days),
    expectedPaymentDate: String(r.expected_payment_date),
    daysOverdue: Number(r.days_overdue),
    ageingBucket: String(r.ageing_bucket) as ScoredInvoice['ageingBucket'],
  }));

  const bundle = { meta, invoices };
  scoredCache.set(cacheKey, bundle);
  return bundle;
}

export function getAnalyticsBundle(userId: string) {
  const { meta, invoices } = ensureUserHasDataset(userId);
  const dashboard = computeDashboardSummary(invoices, meta.referenceDate);
  const forecastUSD = computeCurrencyForecast(
    invoices,
    'USD',
    meta.referenceDate,
    meta.summary.hasExpenseData,
    meta.summary.hasCashBalanceData
  );
  const forecastCAD = computeCurrencyForecast(
    invoices,
    'CAD',
    meta.referenceDate,
    meta.summary.hasExpenseData,
    meta.summary.hasCashBalanceData
  );
  const ageing = computeAgeingReport(invoices, meta.referenceDate);
  return { meta, invoices, dashboard, forecastUSD, forecastCAD, ageing };
}

// --- Reminder CRUD with Duplicate Prevention ---

function rowToReminder(r: Record<string, unknown>): ReminderRecord {
  return {
    id: String(r.id),
    userId: String(r.user_id),
    datasetId: String(r.dataset_id),
    invoiceId: String(r.invoice_id),
    customerId: String(r.customer_id),
    customerName: String(r.customer_name),
    recipientEmail: String(r.recipient_email),
    amount: Number(r.amount),
    currency: String(r.currency) as Currency,
    riskCategory: String(r.risk_category) as RiskCategory,
    riskScore: Number(r.risk_score),
    dueDate: String(r.due_date),
    expectedPaymentDate: String(r.expected_payment_date),
    scheduledDate: String(r.scheduled_date),
    policyLabel: String(r.policy_label),
    status: String(r.status) as ReminderRecord['status'],
    subject: String(r.subject),
    body: String(r.body),
    sentVia: r.sent_via ? String(r.sent_via) : null,
    sentAt: r.sent_at ? String(r.sent_at) : null,
    gmailMessageId: r.gmail_message_id ? String(r.gmail_message_id) : null,
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

export function listReminders(userId: string, datasetId: string): ReminderRecord[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT * FROM reminders WHERE user_id = ? AND dataset_id = ? ORDER BY updated_at DESC LIMIT 300`
    )
    .all(userId, datasetId) as Array<Record<string, unknown>>;
  return rows.map(rowToReminder);
}

export function findActiveReminderForInvoice(
  userId: string,
  datasetId: string,
  invoiceId: string
): ReminderRecord | null {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT * FROM reminders
       WHERE user_id = ? AND dataset_id = ? AND invoice_id = ? AND status IN ('scheduled', 'pending_approval', 'sent')
       ORDER BY created_at DESC LIMIT 1`
    )
    .get(userId, datasetId, invoiceId) as Record<string, unknown> | undefined;
  return row ? rowToReminder(row) : null;
}

export function createReminder(
  input: Omit<ReminderRecord, 'id' | 'createdAt' | 'updatedAt'>
): { reminder: ReminderRecord; duplicate: boolean } {
  const existing = findActiveReminderForInvoice(input.userId, input.datasetId, input.invoiceId);
  if (existing) {
    return { reminder: existing, duplicate: true };
  }

  const id = `rem_${crypto.randomBytes(6).toString('hex')}`;
  const now = new Date().toISOString();
  const db = getDb();
  db.prepare(
    `INSERT INTO reminders (
      id, user_id, dataset_id, invoice_id, customer_id, customer_name, recipient_email,
      amount, currency, risk_category, risk_score, due_date, expected_payment_date,
      scheduled_date, policy_label, status, subject, body, sent_via, sent_at, gmail_message_id,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    input.userId,
    input.datasetId,
    input.invoiceId,
    input.customerId,
    input.customerName,
    input.recipientEmail,
    input.amount,
    input.currency,
    input.riskCategory,
    input.riskScore,
    input.dueDate,
    input.expectedPaymentDate,
    input.scheduledDate,
    input.policyLabel,
    input.status,
    input.subject,
    input.body,
    input.sentVia,
    input.sentAt,
    input.gmailMessageId,
    now,
    now
  );

  const created = db.prepare(`SELECT * FROM reminders WHERE id = ?`).get(id) as Record<
    string,
    unknown
  >;
  return { reminder: rowToReminder(created), duplicate: false };
}

export function getReminderById(userId: string, reminderId: string): ReminderRecord | null {
  const db = getDb();
  const row = db
    .prepare(`SELECT * FROM reminders WHERE id = ? AND user_id = ?`)
    .get(reminderId, userId) as Record<string, unknown> | undefined;
  return row ? rowToReminder(row) : null;
}

export function updateReminder(
  userId: string,
  reminderId: string,
  patch: Partial<
    Pick<
      ReminderRecord,
      'recipientEmail' | 'subject' | 'body' | 'status' | 'scheduledDate' | 'sentVia' | 'sentAt' | 'gmailMessageId'
    >
  >
): ReminderRecord | null {
  const existing = getReminderById(userId, reminderId);
  if (!existing) return null;
  if (existing.status === 'sent') {
    throw new Error('Cannot modify a reminder that has already been sent (duplicate protection).');
  }

  const now = new Date().toISOString();
  const db = getDb();
  db.prepare(
    `UPDATE reminders
     SET recipient_email = ?, subject = ?, body = ?, status = ?, scheduled_date = ?,
         sent_via = ?, sent_at = ?, gmail_message_id = ?, updated_at = ?
     WHERE id = ? AND user_id = ?`
  ).run(
    patch.recipientEmail ?? existing.recipientEmail,
    patch.subject ?? existing.subject,
    patch.body ?? existing.body,
    patch.status ?? existing.status,
    patch.scheduledDate ?? existing.scheduledDate,
    patch.sentVia !== undefined ? patch.sentVia : existing.sentVia,
    patch.sentAt !== undefined ? patch.sentAt : existing.sentAt,
    patch.gmailMessageId !== undefined ? patch.gmailMessageId : existing.gmailMessageId,
    now,
    reminderId,
    userId
  );

  return getReminderById(userId, reminderId);
}

export function autoScheduleRemindersForDataset(
  userId: string,
  defaultRecipientEmail: string,
  maxToSchedule = 25
): { created: ReminderRecord[]; skippedDuplicates: number; monitoredLowRisk: number } {
  const { meta, invoices } = ensureUserHasDataset(userId);
  const open = invoices.filter((i) => i.isOpen);

  let monitoredLowRisk = 0;
  let skippedDuplicates = 0;
  const eligible: Array<{ inv: ScoredInvoice; scheduledDate: string; policyLabel: string }> = [];

  for (const inv of open) {
    const decision = evaluateReminderPolicy(inv, meta.referenceDate);
    if (!decision.shouldSchedule || !decision.scheduledDate) {
      monitoredLowRisk++;
      continue;
    }
    eligible.push({
      inv,
      scheduledDate: decision.scheduledDate,
      policyLabel: decision.policyLabel,
    });
  }

  // Prioritize highest risk score and largest exposure
  eligible.sort((a, b) => {
    if (a.inv.riskCategory !== b.inv.riskCategory) {
      return a.inv.riskCategory === 'High' ? -1 : 1;
    }
    return b.inv.totalOpenAmount - a.inv.totalOpenAmount;
  });

  const created: ReminderRecord[] = [];
  for (const item of eligible) {
    if (created.length >= maxToSchedule) break;
    const inv = item.inv;
    const amountFmt = `${inv.currency} ${inv.totalOpenAmount.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
    const isHigh = inv.riskCategory === 'High';
    const subject = isHigh
      ? `Action Required: Upcoming Payment Reminder — Invoice #${inv.invoiceId} (${amountFmt})`
      : `Friendly Payment Reminder — Invoice #${inv.invoiceId} Due ${inv.dueDate}`;
    const body = isHigh
      ? `Dear ${inv.customerName} Accounts Payable Team,\n\nWe are reaching out ahead of the upcoming due date (${inv.dueDate}) regarding Invoice #${inv.invoiceId} for ${amountFmt} (Terms: ${inv.paymentTerms}).\n\nOur receivables review indicates this invoice requires early confirmation to ensure timely settlement. Could you please confirm the scheduled payment date or share remittance details?\n\nIf payment has already been initiated, please reply with the reference number so we can update our records.\n\nBest regards,\nAccounts Receivable Team`
      : `Dear ${inv.customerName} Accounts Payable Team,\n\nThis is a courtesy reminder that Invoice #${inv.invoiceId} in the amount of ${amountFmt} is scheduled for payment on ${inv.dueDate} (Terms: ${inv.paymentTerms}).\n\nPlease let us know if you need a copy of the invoice or any supporting documentation to facilitate on-time processing.\n\nThank you for your partnership,\nAccounts Receivable Team`;

    const res = createReminder({
      userId,
      datasetId: meta.datasetId,
      invoiceId: inv.invoiceId,
      customerId: inv.customerId,
      customerName: inv.customerName,
      recipientEmail: defaultRecipientEmail,
      amount: inv.totalOpenAmount,
      currency: inv.currency,
      riskCategory: inv.riskCategory,
      riskScore: inv.riskScore,
      dueDate: inv.dueDate,
      expectedPaymentDate: inv.expectedPaymentDate,
      scheduledDate: item.scheduledDate,
      policyLabel: item.policyLabel,
      status: 'pending_approval',
      subject,
      body,
      sentVia: null,
      sentAt: null,
      gmailMessageId: null,
    });

    if (res.duplicate) skippedDuplicates++;
    else created.push(res.reminder);
  }

  return { created, skippedDuplicates, monitoredLowRisk };
}

// --- Copilot Chat Persistence ---

export function listChatHistory(userId: string, datasetId: string): ChatMessageEntry[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, user_id, dataset_id, role, content, payload_json, created_at
       FROM chat_history WHERE user_id = ? AND dataset_id = ? ORDER BY created_at ASC LIMIT 80`
    )
    .all(userId, datasetId) as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    userId: String(r.user_id),
    datasetId: String(r.dataset_id),
    role: String(r.role) as 'user' | 'assistant',
    content: String(r.content),
    payloadJson: r.payload_json ? String(r.payload_json) : null,
    createdAt: String(r.created_at),
  }));
}

export function saveChatMessage(
  userId: string,
  datasetId: string,
  role: 'user' | 'assistant',
  content: string,
  payload: unknown | null = null
): ChatMessageEntry {
  const id = `msg_${crypto.randomBytes(6).toString('hex')}`;
  const createdAt = new Date().toISOString();
  const payloadJson = payload ? JSON.stringify(payload) : null;
  const db = getDb();
  db.prepare(
    `INSERT INTO chat_history (id, user_id, dataset_id, role, content, payload_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(id, userId, datasetId, role, content, payloadJson, createdAt);

  return { id, userId, datasetId, role, content, payloadJson, createdAt };
}

export function clearChatHistory(userId: string, datasetId: string): void {
  const db = getDb();
  db.prepare(`DELETE FROM chat_history WHERE user_id = ? AND dataset_id = ?`).run(
    userId,
    datasetId
  );
}
