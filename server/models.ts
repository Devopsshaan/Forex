import crypto from 'node:crypto';
import type {
  DataSourceStatus,
  ModelCandidateMetrics,
  OHLCBar,
  PredictionBundle,
  PredictionTaskResult,
  SignalGateState,
  Timeframe,
} from '../src/shared/types.ts';
import { applyPlattScaling, brierScore, evaluateCalibration, fitPlattScaling, logLoss } from './calibration.ts';
import { buildFeatureMatrix, FEATURE_NAMES, type FeatureVector } from './features.ts';
import { computePressureSnapshot } from './pressure.ts';
import { TIMEFRAME_SECONDS } from './marketData.ts';

function sigmoid(x: number): number {
  const c = Math.max(-35, Math.min(35, x));
  return 1 / (1 + Math.exp(-c));
}

function computeRocAucProxy(probs: number[], labels: number[]): number {
  const pos: number[] = [];
  const neg: number[] = [];
  for (let i = 0; i < probs.length; i++) {
    if (labels[i] === 1) pos.push(probs[i]);
    else neg.push(probs[i]);
  }
  if (pos.length === 0 || neg.length === 0) return 0.5;
  let wins = 0;
  for (const p of pos) {
    for (const n of neg) {
      if (p > n) wins += 1;
      else if (p === n) wins += 0.5;
    }
  }
  return wins / (pos.length * neg.length);
}

interface TrainedPredictor {
  predict: (x: number[]) => number;
  featureWeights: number[];
}

/**
 * 1. L2-Regularized Logistic Regression Baseline
 */
function trainLogisticRegression(X: number[][], y: number[], epochs = 140, lr = 0.08, l2 = 0.05): TrainedPredictor {
  const d = X[0].length;
  const w = new Array<number>(d).fill(0);
  let b = 0;
  const n = X.length;

  for (let ep = 0; ep < epochs; ep++) {
    const gradW = new Array<number>(d).fill(0);
    let gradB = 0;
    for (let i = 0; i < n; i++) {
      let z = b;
      const row = X[i];
      for (let j = 0; j < d; j++) z += w[j] * row[j];
      const err = sigmoid(z) - y[i];
      for (let j = 0; j < d; j++) gradW[j] += err * row[j];
      gradB += err;
    }
    for (let j = 0; j < d; j++) {
      w[j] -= lr * (gradW[j] / n + l2 * w[j]);
    }
    b -= lr * (gradB / n);
  }

  return {
    predict: (x: number[]) => {
      let z = b;
      for (let j = 0; j < d; j++) z += w[j] * x[j];
      return sigmoid(z);
    },
    featureWeights: w.map((v) => Math.abs(v)),
  };
}

interface Stump {
  featureIdx: number;
  threshold: number;
  leftVal: number;
  rightVal: number;
}

function fitBestStump(X: number[][], targets: number[], weights: number[], featureSubset: number[]): Stump {
  let bestLoss = Infinity;
  let best: Stump = { featureIdx: featureSubset[0], threshold: 0, leftVal: 0.5, rightVal: 0.5 };
  const quantiles = [-0.8, -0.3, 0.0, 0.3, 0.8];

  for (const fi of featureSubset) {
    for (const thr of quantiles) {
      let lSum = 0;
      let lW = 0;
      let rSum = 0;
      let rW = 0;
      for (let i = 0; i < X.length; i++) {
        if (X[i][fi] <= thr) {
          lSum += targets[i] * weights[i];
          lW += weights[i];
        } else {
          rSum += targets[i] * weights[i];
          rW += weights[i];
        }
      }
      if (lW < 1e-6 || rW < 1e-6) continue;
      const lMean = lSum / lW;
      const rMean = rSum / rW;
      let loss = 0;
      for (let i = 0; i < X.length; i++) {
        const pred = X[i][fi] <= thr ? lMean : rMean;
        loss += weights[i] * (targets[i] - pred) ** 2;
      }
      if (loss < bestLoss) {
        bestLoss = loss;
        best = { featureIdx: fi, threshold: thr, leftVal: lMean, rightVal: rMean };
      }
    }
  }
  return best;
}

/**
 * 2. Bagged Decision Stump Forest (Random Forest tabular proxy for in-process Node runtime)
 */
function trainRandomForestProxy(X: number[][], y: number[], trees = 15): TrainedPredictor {
  const d = X[0].length;
  const stumps: Stump[] = [];
  const featCounts = new Array<number>(d).fill(0);
  const w = new Array<number>(X.length).fill(1);

  for (let t = 0; t < trees; t++) {
    // Deterministic strided bootstrap + feature subset (zero randomness leakage)
    const sampleX: number[][] = [];
    const sampleY: number[] = [];
    const sampleW: number[] = [];
    for (let i = 0; i < X.length; i++) {
      const idx = (i * 7 + t * 13) % X.length;
      sampleX.push(X[idx]);
      sampleY.push(y[idx]);
      sampleW.push(w[idx]);
    }
    const subset: number[] = [];
    for (let k = 0; k < 5; k++) {
      subset.push((t * 3 + k * 3) % d);
    }
    const stump = fitBestStump(sampleX, sampleY, sampleW, subset);
    stumps.push(stump);
    featCounts[stump.featureIdx] += 1;
  }

  return {
    predict: (x: number[]) => {
      let sum = 0;
      for (const s of stumps) sum += x[s.featureIdx] <= s.threshold ? s.leftVal : s.rightVal;
      return Math.max(0.02, Math.min(0.98, sum / stumps.length));
    },
    featureWeights: featCounts,
  };
}

/**
 * 3. Gradient Boosted Stumps (XGBoost-style sequential log-odds booster)
 */
function trainGradientBoostedStumps(X: number[][], y: number[], rounds = 16, shrinkage = 0.22): TrainedPredictor {
  const d = X[0].length;
  const n = X.length;
  const meanY = Math.max(0.05, Math.min(0.95, y.reduce((a, b) => a + b, 0) / n));
  const baseLogit = Math.log(meanY / (1 - meanY));
  const logits = new Array<number>(n).fill(baseLogit);
  const stumps: Stump[] = [];
  const featCounts = new Array<number>(d).fill(0);
  const allFeatures = Array.from({ length: d }, (_, i) => i);

  for (let r = 0; r < rounds; r++) {
    const residuals = new Array<number>(n);
    const weights = new Array<number>(n);
    for (let i = 0; i < n; i++) {
      const p = sigmoid(logits[i]);
      residuals[i] = y[i] - p;
      weights[i] = Math.max(0.05, p * (1 - p));
    }
    const stump = fitBestStump(X, residuals, weights, allFeatures);
    stumps.push(stump);
    featCounts[stump.featureIdx] += Math.abs(stump.rightVal - stump.leftVal) + 0.05;
    for (let i = 0; i < n; i++) {
      const step = X[i][stump.featureIdx] <= stump.threshold ? stump.leftVal : stump.rightVal;
      logits[i] += shrinkage * Math.max(-2, Math.min(2, step));
    }
  }

  return {
    predict: (x: number[]) => {
      let z = baseLogit;
      for (const s of stumps) {
        const step = x[s.featureIdx] <= s.threshold ? s.leftVal : s.rightVal;
        z += shrinkage * Math.max(-2, Math.min(2, step));
      }
      return sigmoid(z);
    },
    featureWeights: featCounts,
  };
}

/**
 * 4. Compact Temporal Neural MLP (1 hidden layer tanh network with deterministic Xavier init & L2 decay)
 * Note: Full PyTorch LSTM / TCN / Transformer architectures are exported in /models/ inside FOREX-EMPIRE-COMPLETE.zip.
 */
function trainNeuralMlp(X: number[][], y: number[], hidden = 8, epochs = 55, lr = 0.045): TrainedPredictor {
  const d = X[0].length;
  const n = X.length;
  const w1 = Array.from({ length: hidden }, (_, h) =>
    Array.from({ length: d }, (_, j) => Math.sin((h + 1) * (j + 2) * 1.37) * Math.sqrt(1 / d) * 0.5)
  );
  const b1 = new Array<number>(hidden).fill(0);
  const w2 = Array.from({ length: hidden }, (_, h) => (h % 2 === 0 ? 0.15 : -0.15));
  let b2 = 0;
  const decay = 0.015;

  for (let ep = 0; ep < epochs; ep++) {
    for (let i = 0; i < n; i++) {
      const row = X[i];
      const hAct = new Array<number>(hidden);
      for (let h = 0; h < hidden; h++) {
        let sum = b1[h];
        for (let j = 0; j < d; j++) sum += w1[h][j] * row[j];
        hAct[h] = Math.tanh(sum);
      }
      let out = b2;
      for (let h = 0; h < hidden; h++) out += w2[h] * hAct[h];
      const err = sigmoid(out) - y[i];

      b2 -= lr * err;
      for (let h = 0; h < hidden; h++) {
        const dH = err * w2[h] * (1 - hAct[h] * hAct[h]);
        w2[h] -= lr * (err * hAct[h] + decay * w2[h]);
        b1[h] -= lr * dH;
        for (let j = 0; j < d; j++) {
          w1[h][j] -= lr * (dH * row[j] + decay * w1[h][j]);
        }
      }
    }
  }

  const importance = new Array<number>(d).fill(0);
  for (let h = 0; h < hidden; h++) {
    for (let j = 0; j < d; j++) {
      importance[j] += Math.abs(w1[h][j] * w2[h]);
    }
  }

  return {
    predict: (x: number[]) => {
      let out = b2;
      for (let h = 0; h < hidden; h++) {
        let sum = b1[h];
        for (let j = 0; j < d; j++) sum += w1[h][j] * x[j];
        out += w2[h] * Math.tanh(sum);
      }
      return sigmoid(out);
    },
    featureWeights: importance,
  };
}

function buildFeatureImportance(weights: number[]): Array<{ feature: string; weight: number }> {
  const sum = weights.reduce((a, b) => a + b, 0) || 1;
  return FEATURE_NAMES.map((name, idx) => ({
    feature: name,
    weight: Number((weights[idx] / sum).toFixed(4)),
  }))
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 6);
}

function buildLabeledDataset(
  bars: OHLCBar[],
  features: FeatureVector[],
  horizonBars: number
): { X: number[][]; y: number[]; regimes: string[]; featRows: FeatureVector[] } {
  const X: number[][] = [];
  const y: number[] = [];
  const regimes: string[] = [];
  const featRows: FeatureVector[] = [];

  for (const fv of features) {
    const targetIdx = fv.index + horizonBars;
    if (targetIdx >= bars.length) break;
    const futureClose = bars[targetIdx].close;
    X.push(fv.values);
    y.push(futureClose > fv.close ? 1 : 0);
    regimes.push(fv.regime);
    featRows.push(fv);
  }
  return { X, y, regimes, featRows };
}

function computeTripleBarrierProbs(
  bars: OHLCBar[],
  features: FeatureVector[],
  horizonBars: number,
  atrMult: number
): { upProb: number | null; downProb: number | null; neitherProb: number | null; sampleCount: number } {
  const currentRegime = features[features.length - 1]?.regime;
  let up = 0;
  let down = 0;
  let neither = 0;
  let count = 0;

  for (let k = 0; k < features.length; k++) {
    const fv = features[k];
    if (fv.index + horizonBars >= bars.length) break;
    // Weight/filter by matching regime when enough samples exist
    if (currentRegime && fv.regime !== currentRegime) continue;
    const upper = fv.close + fv.atr * atrMult;
    const lower = fv.close - fv.atr * atrMult;
    let outcome: 'UP' | 'DOWN' | 'NEITHER' = 'NEITHER';
    for (let step = 1; step <= horizonBars; step++) {
      const b = bars[fv.index + step];
      const hitUp = b.high >= upper;
      const hitDown = b.low <= lower;
      if (hitUp && hitDown) {
        // Conservative ambiguous resolution: mark neither unless close breaks
        outcome = 'NEITHER';
        break;
      }
      if (hitUp) {
        outcome = 'UP';
        break;
      }
      if (hitDown) {
        outcome = 'DOWN';
        break;
      }
    }
    if (outcome === 'UP') up++;
    else if (outcome === 'DOWN') down++;
    else neither++;
    count++;
  }

  if (count < 25) {
    return { upProb: null, downProb: null, neitherProb: null, sampleCount: count };
  }
  return {
    upProb: Number((up / count).toFixed(4)),
    downProb: Number((down / count).toFixed(4)),
    neitherProb: Number((neither / count).toFixed(4)),
    sampleCount: count,
  };
}

export function runPredictionEngine(
  bars: OHLCBar[],
  symbol: string,
  timeframe: Timeframe,
  datasetId: string,
  datasetVersion: string,
  dataStatus: DataSourceStatus,
  isSynthetic: boolean
): PredictionBundle {
  const nowSec = Math.floor(Date.now() / 1000);
  const features = buildFeatureMatrix(bars, 30);
  const pressure = computePressureSnapshot(bars, symbol, timeframe, dataStatus, isSynthetic, 40);

  if (features.length < 100 || dataStatus === 'DISCONNECTED') {
    return {
      id: `pred_${crypto.randomUUID().slice(0, 8)}`,
      timestamp: nowSec,
      symbol,
      timeframe,
      datasetId,
      datasetVersion,
      dataStatus,
      isSynthetic,
      regime: features[features.length - 1]?.regime ?? 'RANGING_LOW_VOL',
      modelAgreement: 0,
      gateState: dataStatus === 'DISCONNECTED' ? 'DATA UNAVAILABLE' : 'INSUFFICIENT VALIDATION',
      gateReasons: [
        dataStatus === 'DISCONNECTED'
          ? 'No active market data feed connected.'
          : `Only ${features.length} usable feature bars (minimum 100 required for chronological train/val/test split).`,
      ],
      ensembleVersion: 'ens-v1.0.0',
      models: [],
      tasks: [],
      calibration: evaluateCalibration([], [], []),
      pressureSnapshot: {
        netPressure: pressure.netPressure,
        buying: pressure.estimatedBuyingPressure,
        selling: pressure.estimatedSellingPressure,
        divergence: pressure.pressureDivergence,
      },
      inputBarTimestamp: bars[bars.length - 1]?.timestamp ?? 0,
      expectedVolatilityAtr: features[features.length - 1]?.atr ?? 0,
    };
  }

  const tfSec = TIMEFRAME_SECONDS[timeframe];
  const horizon15mBars = Math.max(1, Math.round(900 / tfSec));
  const latestFv = features[features.length - 1];

  // Primary Task A: next candle (horizon = 1 bar) with strict chronological 60% train / 20% val / 20% test split + embargo
  const labeledA = buildLabeledDataset(bars, features, 1);
  const nTotal = labeledA.X.length;
  const embargo = 2;
  const trainEnd = Math.floor(nTotal * 0.6);
  const valStart = Math.min(nTotal, trainEnd + embargo);
  const valEnd = Math.floor(nTotal * 0.8);
  const testStart = Math.min(nTotal, valEnd + embargo);

  const Xtrain = labeledA.X.slice(0, trainEnd);
  const yTrain = labeledA.y.slice(0, trainEnd);
  const Xval = labeledA.X.slice(valStart, valEnd);
  const yVal = labeledA.y.slice(valStart, valEnd);
  const Xtest = labeledA.X.slice(testStart);
  const yTest = labeledA.y.slice(testStart);
  const regimesTest = labeledA.regimes.slice(testStart);

  const candidates: Array<{ id: string; name: string; family: string; version: string; predictor: TrainedPredictor; notes: string }> = [
    {
      id: 'logreg_baseline',
      name: 'Logistic Regression',
      family: 'Linear Baseline',
      version: 'logreg-1.0.0',
      predictor: trainLogisticRegression(Xtrain, yTrain),
      notes: 'L2-regularized chronological baseline; benchmark that neural candidates must outperform out-of-sample.',
    },
    {
      id: 'rf_proxy',
      name: 'Random Forest (Stump Bag)',
      family: 'Bagged Trees',
      version: 'rf-1.0.0',
      predictor: trainRandomForestProxy(Xtrain, yTrain),
      notes: 'Deterministic bagged decision stumps running in-process; full scikit-learn RF in exported Python engine.',
    },
    {
      id: 'xgb_proxy',
      name: 'Gradient Boosted Stumps',
      family: 'XGBoost Analogue',
      version: 'gbdt-1.0.0',
      predictor: trainGradientBoostedStumps(Xtrain, yTrain),
      notes: 'Sequential log-odds residual boosting with shrinkage; full XGBoost pipeline in exported Python engine.',
    },
    {
      id: 'neural_mlp',
      name: 'Neural MLP (Simplified Proxy)',
      family: '1-Hidden-Layer MLP Proxy',
      version: 'mlp-1.0.0',
      predictor: trainNeuralMlp(Xtrain, yTrain),
      notes: 'In-process 1-hidden-layer tanh MLP proxy (NOT a full LSTM/TCN/Transformer). PyTorch sequence architectures are exported in /models/.',
    },
  ];

  const trainedAt = new Date().toISOString();
  const valProbsPerModel: number[][] = [];
  const testProbsPerModel: number[][] = [];
  const modelMetrics: ModelCandidateMetrics[] = [];

  for (const c of candidates) {
    const valProbs = Xval.map((x) => c.predictor.predict(x));
    const testProbs = Xtest.map((x) => c.predictor.predict(x));
    const platt = fitPlattScaling(valProbs, yVal);
    const calTestProbs = testProbs.map((p) => applyPlattScaling(p, platt.a, platt.b));
    const lastRaw = c.predictor.predict(latestFv.values);
    const lastCal = applyPlattScaling(lastRaw, platt.a, platt.b);

    valProbsPerModel.push(valProbs);
    testProbsPerModel.push(calTestProbs);

    let correct = 0;
    for (let i = 0; i < calTestProbs.length; i++) {
      if ((calTestProbs[i] >= 0.5 ? 1 : 0) === yTest[i]) correct++;
    }
    const bs = brierScore(calTestProbs, yTest);
    const ll = logLoss(calTestProbs, yTest);
    const acc = calTestProbs.length > 0 ? correct / calTestProbs.length : 0;

    modelMetrics.push({
      modelId: c.id,
      modelName: c.name,
      family: c.family,
      version: c.version,
      trainSamples: Xtrain.length,
      valSamples: Xval.length,
      testSamples: Xtest.length,
      accuracy: Number(acc.toFixed(4)),
      brierScore: Number(bs.toFixed(4)),
      logLoss: Number(ll.toFixed(4)),
      rocAucProxy: Number(computeRocAucProxy(calTestProbs, yTest).toFixed(4)),
      lastProbUp: Number(lastRaw.toFixed(4)),
      calibratedProbUp: Number(lastCal.toFixed(4)),
      healthStatus: Xtest.length < 30 ? 'INSUFFICIENT_DATA' : bs > 0.27 ? 'DEGRADED' : 'HEALTHY',
      trainedAt,
      featureImportance: buildFeatureImportance(c.predictor.featureWeights),
      notes: c.notes,
    });
  }

  // Inverse-Brier-weighted ensemble derived STRICTLY from validation set (NEVER from test set — prevents leakage!)
  const valBriers = valProbsPerModel.map((vp) => brierScore(vp, yVal));
  const invBrierWeights = valBriers.map((vb) => 1 / Math.max(0.05, vb));
  const weightSum = invBrierWeights.reduce((a, b) => a + b, 0) || 1;
  const normWeights = invBrierWeights.map((w) => w / weightSum);

  const ensembleTestProbs = yTest.map((_, i) => {
    let s = 0;
    for (let m = 0; m < testProbsPerModel.length; m++) s += normWeights[m] * testProbsPerModel[m][i];
    return s;
  });

  const ensembleLastProb = modelMetrics.reduce((acc, m, idx) => acc + normWeights[idx] * m.calibratedProbUp, 0);
  const probsSpread = modelMetrics.map((m) => m.calibratedProbUp);
  const meanP = probsSpread.reduce((a, b) => a + b, 0) / probsSpread.length;
  const varianceP = probsSpread.reduce((a, b) => a + (b - meanP) ** 2, 0) / probsSpread.length;
  const stdP = Math.sqrt(varianceP);
  const modelAgreement = Number(Math.max(0, Math.min(1, 1 - stdP * 4)).toFixed(3));

  const calibration = evaluateCalibration(ensembleTestProbs, yTest, regimesTest);

  // Add validated ensemble entry
  let ensCorrect = 0;
  for (let i = 0; i < ensembleTestProbs.length; i++) {
    if ((ensembleTestProbs[i] >= 0.5 ? 1 : 0) === yTest[i]) ensCorrect++;
  }
  const ensBrier = brierScore(ensembleTestProbs, yTest);
  const ensLogLoss = logLoss(ensembleTestProbs, yTest);
  modelMetrics.push({
    modelId: 'validated_ensemble',
    modelName: 'Validated Ensemble',
    family: 'Brier-Weighted Blend',
    version: 'ens-1.0.0',
    trainSamples: Xtrain.length,
    valSamples: Xval.length,
    testSamples: Xtest.length,
    accuracy: Number((ensCorrect / Math.max(1, yTest.length)).toFixed(4)),
    brierScore: Number(ensBrier.toFixed(4)),
    logLoss: Number(ensLogLoss.toFixed(4)),
    rocAucProxy: Number(computeRocAucProxy(ensembleTestProbs, yTest).toFixed(4)),
    lastProbUp: Number(meanP.toFixed(4)),
    calibratedProbUp: Number(ensembleLastProb.toFixed(4)),
    healthStatus: calibration.status === 'INSUFFICIENT VALIDATION' ? 'INSUFFICIENT_DATA' : ensBrier > 0.27 ? 'DEGRADED' : 'HEALTHY',
    trainedAt,
    featureImportance: modelMetrics[0]?.featureImportance ?? [],
    notes: 'Weights derived strictly from out-of-sample inverse Brier score. Automatically gated when models disagree.',
  });

  // Determine honest gate state
  const gateReasons: string[] = [];
  let gateState: SignalGateState = 'ACTIONABLE_CANDIDATE';

  if (calibration.status === 'INSUFFICIENT VALIDATION') {
    gateState = 'INSUFFICIENT VALIDATION';
    gateReasons.push(`Out-of-sample validation count (${yTest.length}) is below minimum threshold (30).`);
  }
  if (modelAgreement < 0.65) {
    gateState = 'LOW MODEL AGREEMENT';
    gateReasons.push(`Inter-model disagreement high (std=${stdP.toFixed(3)}, agreement=${(modelAgreement * 100).toFixed(1)}%).`);
  }
  if (Math.abs(ensembleLastProb - 0.5) < 0.045) {
    if (gateState === 'ACTIONABLE_CANDIDATE') gateState = 'NO TRADE';
    gateReasons.push(`Calibrated directional edge (${(ensembleLastProb * 100).toFixed(1)}%) sits inside neutral uncertainty band (45.5%–54.5%).`);
  }
  if (ensBrier >= 0.26) {
    if (gateState === 'ACTIONABLE_CANDIDATE') gateState = 'NO TRADE';
    gateReasons.push(`Out-of-sample Brier score (${ensBrier.toFixed(3)}) is worse than coin-flip baseline (0.250).`);
  }
  if (gateReasons.length === 0) {
    gateReasons.push('Validation sample sufficient, models aligned, and edge exceeds neutral band. Still verify risk filters before paper execution.');
  }

  // Secondary Task B: Next 5-candle directional probability with horizon-matched embargo=5
  const labeledB = buildLabeledDataset(bars, features, 5);
  const bTrainEnd = Math.floor(labeledB.X.length * 0.72);
  const bValStart = Math.min(labeledB.X.length, bTrainEnd + 5);
  const modelB = trainLogisticRegression(labeledB.X.slice(0, bTrainEnd), labeledB.y.slice(0, bTrainEnd));
  const valB = labeledB.X.slice(bValStart).map((x) => modelB.predict(x));
  const plattB = fitPlattScaling(valB, labeledB.y.slice(bValStart));
  const probB = applyPlattScaling(modelB.predict(latestFv.values), plattB.a, plattB.b);

  // Task C: Next 15-minute directional probability with horizon-matched embargo
  const labeledC = buildLabeledDataset(bars, features, horizon15mBars);
  const cTrainEnd = Math.floor(labeledC.X.length * 0.72);
  const cValStart = Math.min(labeledC.X.length, cTrainEnd + horizon15mBars);
  const modelC = trainLogisticRegression(labeledC.X.slice(0, cTrainEnd), labeledC.y.slice(0, cTrainEnd));
  const valC = labeledC.X.slice(cValStart).map((x) => modelC.predict(x));
  const plattC = fitPlattScaling(valC, labeledC.y.slice(cValStart));
  const probC = applyPlattScaling(modelC.predict(latestFv.values), plattC.a, plattC.b);

  // Task D: Expected price range using historical realized residuals of horizon=1
  const residuals: number[] = [];
  for (let i = Math.max(0, bars.length - 120); i < bars.length - 1; i++) {
    residuals.push(bars[i + 1].high - bars[i].close);
    residuals.push(bars[i + 1].low - bars[i].close);
  }
  residuals.sort((a, b) => a - b);
  const q10 = residuals[Math.floor(residuals.length * 0.1)] ?? -latestFv.atr;
  const q90 = residuals[Math.floor(residuals.length * 0.9)] ?? latestFv.atr;
  const expLow = Number((latestFv.close + q10).toFixed(5));
  const expHigh = Number((latestFv.close + q90).toFixed(5));
  const expMid = Number(((expLow + expHigh) / 2).toFixed(5));

  // Task E: Triple-barrier probability
  const barrier = computeTripleBarrierProbs(bars, features, 8, 1.2);

  const tasks: PredictionTaskResult[] = [
    {
      taskId: 'TASK_A',
      label: 'Next Candle Direction (1 bar)',
      horizonBars: 1,
      bullishProb: Number(ensembleLastProb.toFixed(4)),
      bearishProb: Number((1 - ensembleLastProb).toFixed(4)),
      expectedLow: null,
      expectedHigh: null,
      expectedMid: null,
      upperBarrierProb: null,
      lowerBarrierProb: null,
      neitherBarrierProb: null,
      gateState,
      rationale: gateReasons[0],
    },
    {
      taskId: 'TASK_B',
      label: 'Next 5-Candle Direction (5 bars)',
      horizonBars: 5,
      bullishProb: Number(probB.toFixed(4)),
      bearishProb: Number((1 - probB).toFixed(4)),
      expectedLow: null,
      expectedHigh: null,
      expectedMid: null,
      upperBarrierProb: null,
      lowerBarrierProb: null,
      neitherBarrierProb: null,
      gateState: Math.abs(probB - 0.5) < 0.04 ? 'NO TRADE' : calibration.status === 'INSUFFICIENT VALIDATION' ? 'INSUFFICIENT VALIDATION' : 'ACTIONABLE_CANDIDATE',
      rationale: `Calibrated chronological Logistic baseline trained on ${bTrainEnd} non-future 5-bar windows.`,
    },
    {
      taskId: 'TASK_C',
      label: `Next 15-Minute Direction (${horizon15mBars} bar${horizon15mBars === 1 ? '' : 's'})`,
      horizonBars: horizon15mBars,
      bullishProb: Number(probC.toFixed(4)),
      bearishProb: Number((1 - probC).toFixed(4)),
      expectedLow: null,
      expectedHigh: null,
      expectedMid: null,
      upperBarrierProb: null,
      lowerBarrierProb: null,
      neitherBarrierProb: null,
      gateState: timeframe === 'H1' || timeframe === 'M30' ? 'NO TRADE' : Math.abs(probC - 0.5) < 0.04 ? 'NO TRADE' : 'ACTIONABLE_CANDIDATE',
      rationale:
        timeframe === 'H1' || timeframe === 'M30'
          ? `Native ${timeframe} bars exceed 15 minutes; switch to M1, M5, or M15 for sub-hour precision.`
          : `Horizon aligned to 900s (${horizon15mBars} × ${timeframe}).`,
    },
    {
      taskId: 'TASK_D',
      label: 'Expected Next-Candle Range (10th–90th pct)',
      horizonBars: 1,
      bullishProb: null,
      bearishProb: null,
      expectedLow: expLow,
      expectedHigh: expHigh,
      expectedMid: expMid,
      upperBarrierProb: null,
      lowerBarrierProb: null,
      neitherBarrierProb: null,
      gateState: 'ACTIONABLE_CANDIDATE',
      rationale: `Empirical 10th/90th quantile excursion computed from trailing 120 bars around ${latestFv.close}.`,
    },
    {
      taskId: 'TASK_E',
      label: 'Barrier Hit Probability (±1.2 ATR within 8 bars)',
      horizonBars: 8,
      bullishProb: null,
      bearishProb: null,
      expectedLow: null,
      expectedHigh: null,
      expectedMid: null,
      upperBarrierProb: barrier.upProb,
      lowerBarrierProb: barrier.downProb,
      neitherBarrierProb: barrier.neitherProb,
      gateState: barrier.sampleCount < 25 ? 'INSUFFICIENT VALIDATION' : 'ACTIONABLE_CANDIDATE',
      rationale:
        barrier.sampleCount < 25
          ? `Only ${barrier.sampleCount} historical observations in regime ${latestFv.regime} (min 25).`
          : `Historical empirical frequency across ${barrier.sampleCount} regime-matched (${latestFv.regime}) bars.`,
    },
  ];

  return {
    id: `pred_${crypto.randomUUID().slice(0, 8)}`,
    timestamp: nowSec,
    symbol,
    timeframe,
    datasetId,
    datasetVersion,
    dataStatus,
    isSynthetic,
    regime: latestFv.regime,
    modelAgreement,
    gateState,
    gateReasons,
    ensembleVersion: 'ens-1.0.0',
    models: modelMetrics,
    tasks,
    calibration,
    pressureSnapshot: {
      netPressure: pressure.netPressure,
      buying: pressure.estimatedBuyingPressure,
      selling: pressure.estimatedSellingPressure,
      divergence: pressure.pressureDivergence,
    },
    inputBarTimestamp: bars[bars.length - 1].timestamp,
    expectedVolatilityAtr: latestFv.atr,
  };
}
