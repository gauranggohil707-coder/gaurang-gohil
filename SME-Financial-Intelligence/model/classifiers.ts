import type {
  DecisionTreeNode,
  SerializedClassifier,
  SerializedGBDTModel,
  SerializedLogisticModel,
  SerializedRandomForestModel,
} from './types';

function sigmoid(z: number): number {
  if (z >= 0) {
    const ez = Math.exp(-z);
    return 1 / (1 + ez);
  }
  const ez = Math.exp(z);
  return ez / (1 + ez);
}

/** Deterministic PRNG (Mulberry32) for reproducible splits and forests */
export function createSeededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 1. L2-Regularized Logistic Regression (Batch Gradient Descent with momentum) */
export function trainLogisticRegression(
  X: number[][],
  y: number[],
  epochs = 120,
  learningRate = 0.25,
  l2 = 0.002
): SerializedLogisticModel {
  const n = X.length;
  const d = X[0]?.length ?? 0;
  const weights = new Array(d).fill(0);
  let bias = 0;

  // Initialize bias to log-odds of positive class
  let pos = 0;
  for (let i = 0; i < n; i++) pos += y[i];
  const p0 = Math.max(0.01, Math.min(0.99, pos / Math.max(1, n)));
  bias = Math.log(p0 / (1 - p0));

  const velW = new Array(d).fill(0);
  let velB = 0;
  const momentum = 0.85;

  for (let ep = 0; ep < epochs; ep++) {
    const gradW = new Array(d).fill(0);
    let gradB = 0;

    for (let i = 0; i < n; i++) {
      const xi = X[i];
      let z = bias;
      for (let j = 0; j < d; j++) z += weights[j] * xi[j];
      const err = sigmoid(z) - y[i];
      gradB += err;
      for (let j = 0; j < d; j++) gradW[j] += err * xi[j];
    }

    const invN = 1 / Math.max(1, n);
    gradB *= invN;
    velB = momentum * velB + learningRate * gradB;
    bias -= velB;

    for (let j = 0; j < d; j++) {
      const g = gradW[j] * invN + l2 * weights[j];
      velW[j] = momentum * velW[j] + learningRate * g;
      weights[j] -= velW[j];
    }
  }

  return {
    type: 'Logistic Regression',
    weights: weights.map((w) => Math.round(w * 1e6) / 1e6),
    bias: Math.round(bias * 1e6) / 1e6,
  };
}

function predictLogistic(model: SerializedLogisticModel, x: number[]): number {
  let z = model.bias;
  for (let j = 0; j < model.weights.length; j++) z += model.weights[j] * x[j];
  return sigmoid(z);
}

/** Fast quantile-binned CART tree builder supporting classification (Gini) and regression (MSE for GBDT) */
function buildTree(
  X: number[][],
  targets: number[],
  indices: number[],
  depth: number,
  maxDepth: number,
  minSamplesLeaf: number,
  featureSubsetSize: number,
  mode: 'classification' | 'regression',
  rng: () => number
): DecisionTreeNode {
  const n = indices.length;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += targets[indices[i]];
  const mean = sum / Math.max(1, n);

  if (depth >= maxDepth || n < minSamplesLeaf * 2) {
    return { isLeaf: true, value: Math.round(mean * 1e5) / 1e5 };
  }
  if (mode === 'classification' && (mean <= 0.001 || mean >= 0.999)) {
    return { isLeaf: true, value: Math.round(mean * 1e5) / 1e5 };
  }

  const numFeatures = X[0].length;
  // Choose random subset of features
  const featIndices = Array.from({ length: numFeatures }, (_, i) => i);
  if (featureSubsetSize < numFeatures) {
    for (let i = 0; i < featureSubsetSize; i++) {
      const swapIdx = i + Math.floor(rng() * (numFeatures - i));
      const tmp = featIndices[i];
      featIndices[i] = featIndices[swapIdx];
      featIndices[swapIdx] = tmp;
    }
    featIndices.length = featureSubsetSize;
  }

  let bestScore = Infinity;
  let bestFeature = -1;
  let bestThreshold = 0;

  // Sample thresholds using 12 candidate quantiles for speed on 30k+ rows
  const numBins = 12;
  const sampleSize = Math.min(n, 256);

  for (const f of featIndices) {
    const sampleVals = new Array<number>(sampleSize);
    const step = n / sampleSize;
    for (let k = 0; k < sampleSize; k++) {
      sampleVals[k] = X[indices[Math.floor(k * step)]][f];
    }
    sampleVals.sort((a, b) => a - b);

    const thresholds: number[] = [];
    for (let b = 1; b < numBins; b++) {
      const v = sampleVals[Math.floor((b * sampleSize) / numBins)];
      if (thresholds.length === 0 || v > thresholds[thresholds.length - 1] + 1e-7) {
        thresholds.push(v);
      }
    }

    for (const thr of thresholds) {
      let leftCount = 0;
      let leftSum = 0;
      let leftSq = 0;
      let rightCount = 0;
      let rightSum = 0;
      let rightSq = 0;

      for (let i = 0; i < n; i++) {
        const idx = indices[i];
        const yVal = targets[idx];
        if (X[idx][f] <= thr) {
          leftCount++;
          leftSum += yVal;
          if (mode === 'regression') leftSq += yVal * yVal;
        } else {
          rightCount++;
          rightSum += yVal;
          if (mode === 'regression') rightSq += yVal * yVal;
        }
      }

      if (leftCount < minSamplesLeaf || rightCount < minSamplesLeaf) continue;

      let score: number;
      if (mode === 'classification') {
        const pL = leftSum / leftCount;
        const pR = rightSum / rightCount;
        const giniL = 1 - pL * pL - (1 - pL) * (1 - pL);
        const giniR = 1 - pR * pR - (1 - pR) * (1 - pR);
        score = (leftCount * giniL + rightCount * giniR) / n;
      } else {
        const sseL = leftSq - (leftSum * leftSum) / leftCount;
        const sseR = rightSq - (rightSum * rightSum) / rightCount;
        score = (sseL + sseR) / n;
      }

      if (score < bestScore) {
        bestScore = score;
        bestFeature = f;
        bestThreshold = thr;
      }
    }
  }

  if (bestFeature === -1) {
    return { isLeaf: true, value: Math.round(mean * 1e5) / 1e5 };
  }

  const leftIdx: number[] = [];
  const rightIdx: number[] = [];
  for (let i = 0; i < n; i++) {
    const idx = indices[i];
    if (X[idx][bestFeature] <= bestThreshold) leftIdx.push(idx);
    else rightIdx.push(idx);
  }

  return {
    isLeaf: false,
    featureIndex: bestFeature,
    threshold: Math.round(bestThreshold * 1e5) / 1e5,
    left: buildTree(
      X,
      targets,
      leftIdx,
      depth + 1,
      maxDepth,
      minSamplesLeaf,
      featureSubsetSize,
      mode,
      rng
    ),
    right: buildTree(
      X,
      targets,
      rightIdx,
      depth + 1,
      maxDepth,
      minSamplesLeaf,
      featureSubsetSize,
      mode,
      rng
    ),
  };
}

function evalTree(node: DecisionTreeNode, x: number[]): number {
  let curr = node;
  while (!curr.isLeaf) {
    curr = x[curr.featureIndex!] <= curr.threshold! ? curr.left! : curr.right!;
  }
  return curr.value ?? 0;
}

/** 2. Random Forest Classifier (Bagged CART ensemble with feature subsampling) */
export function trainRandomForest(
  X: number[][],
  y: number[],
  numTrees = 24,
  maxDepth = 6,
  minSamplesLeaf = 25,
  seed = 42
): SerializedRandomForestModel {
  const rng = createSeededRng(seed);
  const n = X.length;
  const d = X[0]?.length ?? 1;
  const featureSubset = Math.max(2, Math.round(Math.sqrt(d)));
  const subsampleSize = Math.min(n, Math.max(500, Math.floor(n * 0.7)));
  const trees: DecisionTreeNode[] = [];

  for (let t = 0; t < numTrees; t++) {
    const bootIndices = new Array<number>(subsampleSize);
    for (let i = 0; i < subsampleSize; i++) {
      bootIndices[i] = Math.floor(rng() * n);
    }
    trees.push(
      buildTree(X, y, bootIndices, 0, maxDepth, minSamplesLeaf, featureSubset, 'classification', rng)
    );
  }

  return { type: 'Random Forest', trees };
}

function predictRandomForest(model: SerializedRandomForestModel, x: number[]): number {
  let sum = 0;
  for (let i = 0; i < model.trees.length; i++) {
    sum += evalTree(model.trees[i], x);
  }
  return sum / Math.max(1, model.trees.length);
}

/** 3. Gradient Boosted Decision Trees (Log-loss additive boosting) */
export function trainGradientBoosting(
  X: number[][],
  y: number[],
  numEstimators = 30,
  learningRate = 0.14,
  maxDepth = 4,
  minSamplesLeaf = 30,
  seed = 1337
): SerializedGBDTModel {
  const rng = createSeededRng(seed);
  const n = X.length;
  const d = X[0]?.length ?? 1;

  let pos = 0;
  for (let i = 0; i < n; i++) pos += y[i];
  const p0 = Math.max(0.01, Math.min(0.99, pos / Math.max(1, n)));
  const baseLogOdds = Math.log(p0 / (1 - p0));

  const rawScores = new Array<number>(n).fill(baseLogOdds);
  const residuals = new Array<number>(n);
  const trees: DecisionTreeNode[] = [];

  // Stochastic GBDT (75% subsample per iteration prevents overfitting & speeds up 32k rows)
  const subsampleSize = Math.min(n, Math.max(600, Math.floor(n * 0.75)));
  const allIndices = Array.from({ length: n }, (_, i) => i);

  for (let m = 0; m < numEstimators; m++) {
    for (let i = 0; i < n; i++) {
      const p = sigmoid(rawScores[i]);
      // Newton-style clipped pseudo-residual for binary log-loss
      const grad = y[i] - p;
      const hess = Math.max(0.08, p * (1 - p));
      residuals[i] = Math.max(-4, Math.min(4, grad / hess));
    }

    let stepIndices: number[];
    if (subsampleSize < n) {
      stepIndices = new Array<number>(subsampleSize);
      for (let i = 0; i < subsampleSize; i++) {
        stepIndices[i] = Math.floor(rng() * n);
      }
    } else {
      stepIndices = allIndices;
    }

    const tree = buildTree(
      X,
      residuals,
      stepIndices,
      0,
      maxDepth,
      minSamplesLeaf,
      Math.max(4, Math.ceil(d * 0.8)),
      'regression',
      rng
    );
    trees.push(tree);

    for (let i = 0; i < n; i++) {
      rawScores[i] += learningRate * evalTree(tree, X[i]);
    }
  }

  return {
    type: 'Gradient Boosted Trees',
    baseLogOdds: Math.round(baseLogOdds * 1e6) / 1e6,
    learningRate,
    trees,
  };
}

function predictGBDT(model: SerializedGBDTModel, x: number[]): number {
  let score = model.baseLogOdds;
  for (let i = 0; i < model.trees.length; i++) {
    score += model.learningRate * evalTree(model.trees[i], x);
  }
  return sigmoid(score);
}

export function predictProbability(model: SerializedClassifier, x: number[]): number {
  if (model.type === 'Logistic Regression') return predictLogistic(model, x);
  if (model.type === 'Random Forest') return predictRandomForest(model, x);
  return predictGBDT(model, x);
}
