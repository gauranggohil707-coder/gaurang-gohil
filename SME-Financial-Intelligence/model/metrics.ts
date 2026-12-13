import type { AgeingBucket, ModelEvaluation, RiskCategory } from './types';

export function classifyRisk(probability: number): RiskCategory {
  const pct = probability * 100;
  if (pct >= 70) return 'High';
  if (pct >= 30) return 'Medium';
  return 'Low';
}

export function classifyAgeingBucket(daysOverdue: number): AgeingBucket {
  if (daysOverdue <= 0) return 'Current';
  if (daysOverdue <= 30) return '1-30';
  if (daysOverdue <= 60) return '31-60';
  if (daysOverdue <= 90) return '61-90';
  return '90+';
}

export function computeRocAuc(yTrue: number[], yProb: number[]): number {
  const n = yTrue.length;
  if (n === 0) return 0.5;

  const pairs = new Array<{ p: number; y: number }>(n);
  let totalPos = 0;
  let totalNeg = 0;
  for (let i = 0; i < n; i++) {
    pairs[i] = { p: yProb[i], y: yTrue[i] };
    if (yTrue[i] === 1) totalPos++;
    else totalNeg++;
  }
  if (totalPos === 0 || totalNeg === 0) return 0.5;

  // Sort descending by predicted probability
  pairs.sort((a, b) => b.p - a.p);

  let tp = 0;
  let fp = 0;
  let prevTp = 0;
  let prevFp = 0;
  let auc = 0;

  let i = 0;
  while (i < n) {
    let j = i;
    while (j < n && pairs[j].p === pairs[i].p) {
      if (pairs[j].y === 1) tp++;
      else fp++;
      j++;
    }
    // Trapezoidal rule across tied score groups
    auc += ((fp - prevFp) * (tp + prevTp)) / 2;
    prevTp = tp;
    prevFp = fp;
    i = j;
  }

  return Math.max(0, Math.min(1, auc / (totalPos * totalNeg)));
}

export function evaluatePredictions(
  modelName: ModelEvaluation['modelName'],
  yTrue: number[],
  yProb: number[],
  trainSamples: number,
  trainingTimeMs: number,
  threshold = 0.5
): ModelEvaluation {
  let tp = 0;
  let fp = 0;
  let tn = 0;
  let fn = 0;

  for (let i = 0; i < yTrue.length; i++) {
    const pred = yProb[i] >= threshold ? 1 : 0;
    const actual = yTrue[i];
    if (pred === 1 && actual === 1) tp++;
    else if (pred === 1 && actual === 0) fp++;
    else if (pred === 0 && actual === 0) tn++;
    else fn++;
  }

  const total = Math.max(1, tp + fp + tn + fn);
  const accuracy = (tp + tn) / total;
  const precision = tp + fp > 0 ? tp / (tp + fp) : 0;
  const recall = tp + fn > 0 ? tp / (tp + fn) : 0;
  const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;
  const rocAuc = computeRocAuc(yTrue, yProb);

  return {
    modelName,
    accuracy: round4(accuracy),
    precision: round4(precision),
    recall: round4(recall),
    f1: round4(f1),
    rocAuc: round4(rocAuc),
    trainSamples,
    testSamples: yTrue.length,
    trainingTimeMs: Math.round(trainingTimeMs),
    confusionMatrix: { tp, fp, tn, fn },
    isBest: false,
  };
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}
