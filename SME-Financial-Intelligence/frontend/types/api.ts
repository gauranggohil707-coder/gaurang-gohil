export type Currency = 'USD' | 'CAD';
export type RiskCategory = 'High' | 'Medium' | 'Low';
export type AgeingBucket = 'Current' | '1-30' | '31-60' | '61-90' | '90+';

export interface ColumnInspection {
  name: string;
  nonEmptyCount: number;
  missingCount: number;
  uniqueCount: number;
  sampleValues: string[];
  action: 'kept' | 'cleaned' | 'dropped';
  note: string;
}

export interface PreprocessingSummary {
  fileName: string;
  rawRowCount: number;
  cleanedRowCount: number;
  duplicatesRemoved: number;
  invalidRowsDropped: number;
  closedInvoiceCount: number;
  openInvoiceCount: number;
  delayedClosedCount: number;
  onTimeClosedCount: number;
  usdCount: number;
  cadCount: number;
  referenceDate: string;
  minPostingDate: string;
  maxPostingDate: string;
  hasExpenseData: boolean;
  hasCashBalanceData: boolean;
  columns: ColumnInspection[];
}

export interface ModelEvaluation {
  modelName: string;
  accuracy: number;
  precision: number;
  recall: number;
  f1: number;
  rocAuc: number;
  trainSamples: number;
  testSamples: number;
  trainingTimeMs: number;
  confusionMatrix: { tp: number; fp: number; tn: number; fn: number };
  isBest: boolean;
}

export interface DatasetMeta {
  datasetId: string;
  userId: string;
  fileName: string;
  referenceDate: string;
  summary: PreprocessingSummary;
  evaluations: ModelEvaluation[];
  bestModelName: string;
  createdAt: string;
}

export interface RiskSlice {
  riskCategory: RiskCategory;
  label: string;
  count: number;
  amount: number;
  percentage: number;
}

export interface DashboardSummary {
  referenceDate: string;
  nextMonthKey: string;
  nextMonthLabel: string;
  outstandingUSD: number;
  outstandingCAD: number;
  pendingInvoicesCount: number;
  pendingUSDCount: number;
  pendingCADCount: number;
  highRiskInvoicesCount: number;
  mediumRiskInvoicesCount: number;
  lowRiskInvoicesCount: number;
  expectedCollectionsUSD: number;
  expectedCollectionsCAD: number;
  nextMonthForecastUSD: number;
  nextMonthForecastCAD: number;
  overdueInvoicesCount: number;
  overdueAmountUSD: number;
  overdueAmountCAD: number;
  riskSplitUSD: RiskSlice[];
  riskSplitCAD: RiskSlice[];
}

export interface MonthlyForecastPoint {
  month: string;
  label: string;
  historicalCollections: number;
  expectedCollections: number;
  predictedCollections: number;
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
  month: string;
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

export interface DashboardPayload {
  dataset: DatasetMeta;
  dashboard: DashboardSummary;
  forecastUSD: CurrencyForecastReport;
  forecastCAD: CurrencyForecastReport;
  ageing: AgeingReportData;
  reminderCounts: {
    total: number;
    pendingApproval: number;
    scheduled: number;
    sent: number;
  };
}

export interface ReminderPolicyDecision {
  shouldSchedule: boolean;
  policyLabel: string;
  daysBeforeDue: number | null;
  scheduledDate: string | null;
  urgency: 'Immediate' | 'Scheduled' | 'Monitor Only';
}

export interface InvoiceRow {
  invoiceId: string;
  docId: string;
  businessCode: string;
  customerId: string;
  customerName: string;
  postingDate: string;
  dueDate: string;
  clearDate: string | null;
  currency: Currency;
  totalOpenAmount: number;
  paymentTerms: string;
  termDays: number;
  isOpen: boolean;
  delayProbability: number;
  riskScore: number;
  riskCategory: RiskCategory;
  predictedDelayDays: number;
  expectedPaymentDate: string;
  daysOverdue: number;
  ageingBucket: AgeingBucket;
  reminderStatus?: string | null;
  reminderPolicy?: ReminderPolicyDecision;
}

export interface InvoicesPageResponse {
  items: InvoiceRow[];
  total: number;
  totalAmount: number;
  page: number;
  pageSize: number;
  totalPages: number;
  referenceDate: string;
}

export interface InvoiceDetailResponse {
  invoice: InvoiceRow;
  referenceDate: string;
  policy: ReminderPolicyDecision;
  existingReminder: ReminderItem | null;
  customerProfile: {
    customerId: string;
    customerName: string;
    totalHistoricalClosed: number;
    historicalDelayedCount: number;
    historicalDelayRatePct: number | null;
    avgHistoricalDelayDays: number | null;
    openInvoiceCountSameCurrency: number;
    openBalanceSameCurrency: number;
  };
}

export interface ReminderItem {
  id: string;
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

export interface CopilotTable {
  title: string;
  columns: string[];
  rows: Array<Array<string | number>>;
}

export interface CopilotChart {
  title: string;
  type: 'bar' | 'line' | 'pie';
  xKey: string;
  yKeys: Array<{ key: string; label: string; color: string }>;
  currency?: string;
  data: Array<Record<string, string | number>>;
}

export interface CopilotMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  payload: {
    table: CopilotTable | null;
    chart: CopilotChart | null;
    dataScopeNote: string;
    suggestedFollowUps?: string[];
  } | null;
  createdAt: string;
}
