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
  referenceDate: string; // YYYY-MM-DD (latest posting_date in dataset)
  minPostingDate: string;
  maxPostingDate: string;
  hasExpenseData: boolean;
  hasCashBalanceData: boolean;
  columns: ColumnInspection[];
}

export interface CleanedInvoice {
  invoiceId: string;
  docId: string;
  businessCode: string;
  customerId: string;
  customerName: string;
  businessYear: number;
  postingDate: string; // YYYY-MM-DD
  documentCreateDate: string; // YYYY-MM-DD
  dueDate: string; // YYYY-MM-DD
  baselineCreateDate: string; // YYYY-MM-DD
  clearDate: string | null; // YYYY-MM-DD or null if open
  currency: Currency;
  documentType: string;
  totalOpenAmount: number;
  paymentTerms: string;
  termDays: number;
  isOpen: boolean;
  actualDelayDays: number | null; // clearDate - dueDate in days (null if open)
  isDelayed: number | null; // 1 if actualDelayDays > 0, 0 otherwise, null if open
}

export interface ScoredInvoice extends CleanedInvoice {
  delayProbability: number; // 0 to 1
  riskScore: number; // 0 to 100 rounded to 1 decimal
  riskCategory: RiskCategory;
  predictedDelayDays: number;
  expectedPaymentDate: string; // YYYY-MM-DD
  daysOverdue: number; // relative to referenceDate (<=0 means Current)
  ageingBucket: AgeingBucket;
}

export interface FeatureStats {
  featureNames: string[];
  means: number[];
  stds: number[];
  globalDelayRate: number;
  globalAvgDelayDays: number;
  customerStats: Record<
    string,
    {
      count: number;
      delayRate: number;
      avgDelayDays: number;
      avgAmount: number;
      maxDelayDays: number;
    }
  >;
  termsStats: Record<string, { count: number; delayRate: number; avgDelayDays: number }>;
  businessCodeStats: Record<string, { count: number; delayRate: number; avgDelayDays: number }>;
}

export interface ModelEvaluation {
  modelName: 'Logistic Regression' | 'Random Forest' | 'Gradient Boosted Trees';
  accuracy: number;
  precision: number;
  recall: number;
  f1: number;
  rocAuc: number;
  trainSamples: number;
  testSamples: number;
  trainingTimeMs: number;
  confusionMatrix: {
    tp: number;
    fp: number;
    tn: number;
    fn: number;
  };
  isBest: boolean;
}

export interface DecisionTreeNode {
  isLeaf: boolean;
  value?: number; // probability or leaf residual
  featureIndex?: number;
  threshold?: number;
  left?: DecisionTreeNode;
  right?: DecisionTreeNode;
}

export interface SerializedLogisticModel {
  type: 'Logistic Regression';
  weights: number[];
  bias: number;
}

export interface SerializedRandomForestModel {
  type: 'Random Forest';
  trees: DecisionTreeNode[];
}

export interface SerializedGBDTModel {
  type: 'Gradient Boosted Trees';
  baseLogOdds: number;
  learningRate: number;
  trees: DecisionTreeNode[];
}

export type SerializedClassifier =
  | SerializedLogisticModel
  | SerializedRandomForestModel
  | SerializedGBDTModel;

export interface TrainedModelArtifact {
  version: string;
  trainedAt: string;
  datasetName: string;
  bestModelName: ModelEvaluation['modelName'];
  evaluations: ModelEvaluation[];
  featureStats: FeatureStats;
  bestModel: SerializedClassifier;
}
