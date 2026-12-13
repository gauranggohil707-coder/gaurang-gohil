import fs from 'node:fs';
import path from 'node:path';
import {
  createSeededRng,
  predictProbability,
  trainGradientBoosting,
  trainLogisticRegression,
  trainRandomForest,
} from './classifiers';
import { classifyAgeingBucket, classifyRisk, evaluatePredictions } from './metrics';
import { addDays, buildFeatureStats, diffDays, extractScaledFeatures } from './preprocessing';
import type {
  CleanedInvoice,
  ModelEvaluation,
  ScoredInvoice,
  SerializedClassifier,
  TrainedModelArtifact,
} from './types';

export const SAVED_MODELS_DIR = path.resolve(
  process.cwd(),
  'SME-Financial-Intelligence',
  'model',
  'saved_models'
);

export const DEFAULT_MODEL_PATH = path.join(SAVED_MODELS_DIR, 'best_model.json');

/**
 * Performs a deterministic stratified 80/20 train/test split on closed invoices.
 */
function stratifiedSplit(
  closedInvoices: CleanedInvoice[],
  testRatio = 0.2,
  seed = 2026
): { train: CleanedInvoice[]; test: CleanedInvoice[] } {
  const rng = createSeededRng(seed);
  const pos: CleanedInvoice[] = [];
  const neg: CleanedInvoice[] = [];
  for (const inv of closedInvoices) {
    if (inv.isDelayed === 1) pos.push(inv);
    else neg.push(inv);
  }

  const shuffle = (arr: CleanedInvoice[]) => {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
  };
  shuffle(pos);
  shuffle(neg);

  const posTestCount = Math.max(1, Math.floor(pos.length * testRatio));
  const negTestCount = Math.max(1, Math.floor(neg.length * testRatio));

  const test = [...pos.slice(0, posTestCount), ...neg.slice(0, negTestCount)];
  const train = [...pos.slice(posTestCount), ...neg.slice(negTestCount)];
  return { train, test };
}

/**
 * Trains Logistic Regression, Random Forest, and Gradient Boosted Trees on closed invoices,
 * evaluates Accuracy, Precision, Recall, F1, and ROC-AUC on the holdout test split,
 * selects the top-performing model by ROC-AUC (F1 tie-breaker), and saves it to model/saved_models/.
 */
export function trainAndCompareModels(
  invoices: CleanedInvoice[],
  datasetName: string,
  savePath: string | null = DEFAULT_MODEL_PATH
): TrainedModelArtifact {
  const closed = invoices.filter((inv) => !inv.isOpen && inv.isDelayed !== null);
  if (closed.length < 20) {
    throw new Error(
      `Need at least 20 closed historical invoices with clear dates to train classifiers (found ${closed.length}).`
    );
  }

  const { train, test } = stratifiedSplit(closed, 0.2, 2026);
  // Fit feature encodings strictly on training split to avoid target leakage
  const splitStats = buildFeatureStats(train);

  const XTrain = train.map((inv) => extractScaledFeatures(inv, splitStats));
  const yTrain = train.map((inv) => inv.isDelayed ?? 0);
  const XTest = test.map((inv) => extractScaledFeatures(inv, splitStats));
  const yTest = test.map((inv) => inv.isDelayed ?? 0);

  const candidates: Array<{ model: SerializedClassifier; evalMetrics: ModelEvaluation }> = [];

  // 1. Logistic Regression
  const t0 = performance.now();
  const lrModel = trainLogisticRegression(XTrain, yTrain);
  const lrMs = performance.now() - t0;
  const lrProbs = XTest.map((x) => predictProbability(lrModel, x));
  candidates.push({
    model: lrModel,
    evalMetrics: evaluatePredictions(
      'Logistic Regression',
      yTest,
      lrProbs,
      train.length,
      lrMs
    ),
  });

  // 2. Random Forest
  const t1 = performance.now();
  const rfModel = trainRandomForest(XTrain, yTrain);
  const rfMs = performance.now() - t1;
  const rfProbs = XTest.map((x) => predictProbability(rfModel, x));
  candidates.push({
    model: rfModel,
    evalMetrics: evaluatePredictions('Random Forest', yTest, rfProbs, train.length, rfMs),
  });

  // 3. Gradient Boosted Trees
  const t2 = performance.now();
  const gbdtModel = trainGradientBoosting(XTrain, yTrain);
  const gbdtMs = performance.now() - t2;
  const gbdtProbs = XTest.map((x) => predictProbability(gbdtModel, x));
  candidates.push({
    model: gbdtModel,
    evalMetrics: evaluatePredictions(
      'Gradient Boosted Trees',
      yTest,
      gbdtProbs,
      train.length,
      gbdtMs
    ),
  });

  // Pick best classifier by ROC-AUC (with F1 tie-breaker)
  candidates.sort((a, b) => {
    const aucDiff = b.evalMetrics.rocAuc - a.evalMetrics.rocAuc;
    if (Math.abs(aucDiff) > 0.0005) return aucDiff;
    return b.evalMetrics.f1 - a.evalMetrics.f1;
  });

  const winner = candidates[0];
  winner.evalMetrics.isBest = true;

  // Refit full feature statistics across all closed invoices for production inference
  const fullStats = buildFeatureStats(closed);
  const XAll = closed.map((inv) => extractScaledFeatures(inv, fullStats));
  const yAll = closed.map((inv) => inv.isDelayed ?? 0);

  let finalBestModel: SerializedClassifier;
  if (winner.model.type === 'Logistic Regression') {
    finalBestModel = trainLogisticRegression(XAll, yAll);
  } else if (winner.model.type === 'Random Forest') {
    finalBestModel = trainRandomForest(XAll, yAll);
  } else {
    finalBestModel = trainGradientBoosting(XAll, yAll);
  }

  const artifact: TrainedModelArtifact = {
    version: '1.0.0',
    trainedAt: new Date().toISOString(),
    datasetName,
    bestModelName: winner.evalMetrics.modelName,
    evaluations: candidates.map((c) => c.evalMetrics),
    featureStats: fullStats,
    bestModel: finalBestModel,
  };

  if (savePath) {
    const dir = path.dirname(savePath);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(savePath, JSON.stringify(artifact, null, 2), 'utf-8');
  }

  return artifact;
}

export function loadSavedModel(modelPath = DEFAULT_MODEL_PATH): TrainedModelArtifact | null {
  if (!fs.existsSync(modelPath)) return null;
  const raw = fs.readFileSync(modelPath, 'utf-8');
  return JSON.parse(raw) as TrainedModelArtifact;
}

/**
 * Predicts delay probability, risk category, predicted delay days, expected payment date,
 * and ageing bucket for all invoices using the trained model artifact.
 */
export function scoreInvoices(
  invoices: CleanedInvoice[],
  artifact: TrainedModelArtifact,
  referenceDate: string
): ScoredInvoice[] {
  const { featureStats, bestModel } = artifact;

  return invoices.map((inv) => {
    const x = extractScaledFeatures(inv, featureStats);
    const prob = Math.max(0.001, Math.min(0.999, predictProbability(bestModel, x)));
    const riskScore = Math.round(prob * 1000) / 10;
    const riskCategory = classifyRisk(prob);

    const custHist = featureStats.customerStats[inv.customerId];
    const termsHist = featureStats.termsStats[inv.paymentTerms];

    let predictedDelayDays: number;
    if (!inv.isOpen && inv.actualDelayDays !== null) {
      predictedDelayDays = inv.actualDelayDays;
    } else {
      const baseExpectedDelay =
        custHist && custHist.count >= 3
          ? Math.max(1, custHist.avgDelayDays)
          : termsHist
            ? Math.max(1, termsHist.avgDelayDays)
            : Math.max(2, featureStats.globalAvgDelayDays);

      if (prob >= 0.7) {
        predictedDelayDays = Math.round(Math.max(7, baseExpectedDelay * (1 + (prob - 0.5))));
      } else if (prob >= 0.3) {
        predictedDelayDays = Math.round(Math.max(2, baseExpectedDelay * prob * 1.1));
      } else {
        // Low risk pays on or slightly before due date
        predictedDelayDays = Math.round(Math.min(0, custHist ? Math.max(-5, custHist.avgDelayDays) : 0));
      }
    }

    const expectedPaymentDate =
      !inv.isOpen && inv.clearDate
        ? inv.clearDate
        : addDays(inv.dueDate, predictedDelayDays);

    const daysOverdue = inv.isOpen ? diffDays(referenceDate, inv.dueDate) : 0;
    const ageingBucket = classifyAgeingBucket(daysOverdue);

    return {
      ...inv,
      delayProbability: Math.round(prob * 10000) / 10000,
      riskScore,
      riskCategory,
      predictedDelayDays,
      expectedPaymentDate,
      daysOverdue,
      ageingBucket,
    };
  });
}
