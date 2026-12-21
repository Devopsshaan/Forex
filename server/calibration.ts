import type { CalibrationBin, CalibrationReport } from '../src/shared/types.ts';

function sigmoid(x: number): number {
  const c = Math.max(-35, Math.min(35, x));
  return 1 / (1 + Math.exp(-c));
}

function logit(p: number): number {
  const c = Math.max(1e-6, Math.min(1 - 1e-6, p));
  return Math.log(c / (1 - c));
}

export function brierScore(probs: number[], labels: number[]): number {
  if (probs.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < probs.length; i++) {
    sum += (probs[i] - labels[i]) ** 2;
  }
  return sum / probs.length;
}

export function logLoss(probs: number[], labels: number[]): number {
  if (probs.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < probs.length; i++) {
    const p = Math.max(1e-6, Math.min(1 - 1e-6, probs[i]));
    sum += -(labels[i] * Math.log(p) + (1 - labels[i]) * Math.log(1 - p));
  }
  return sum / probs.length;
}

/**
 * Platt Scaling: fits P(y=1|f) = sigmoid(A * logit(f) + B) using Newton/gradient descent with L2 regularization.
 */
export function fitPlattScaling(probs: number[], labels: number[]): { a: number; b: number } {
  if (probs.length < 15) return { a: 1, b: 0 };
  let a = 1.0;
  let b = 0.0;
  const lr = 0.08;
  const lambda = 0.02;
  const logits = probs.map(logit);

  for (let iter = 0; iter < 180; iter++) {
    let gradA = 0;
    let gradB = 0;
    for (let i = 0; i < logits.length; i++) {
      const pred = sigmoid(a * logits[i] + b);
      const err = pred - labels[i];
      gradA += err * logits[i];
      gradB += err;
    }
    gradA = gradA / logits.length + lambda * (a - 1);
    gradB = gradB / logits.length + lambda * b;
    a -= lr * gradA;
    b -= lr * gradB;
  }
  return { a: Number(a.toFixed(4)), b: Number(b.toFixed(4)) };
}

export function applyPlattScaling(prob: number, a: number, b: number): number {
  return sigmoid(a * logit(prob) + b);
}

/**
 * Isotonic Regression using the Pool Adjacent Violators Algorithm (PAVA).
 */
export function fitIsotonicPav(probs: number[], labels: number[]): Array<{ x: number; y: number }> {
  if (probs.length === 0) return [];
  const pairs = probs.map((x, i) => ({ x, y: labels[i], w: 1 })).sort((a, b) => a.x - b.x);

  const blocks: Array<{ sumY: number; sumW: number; minX: number; maxX: number }> = [];
  for (const p of pairs) {
    blocks.push({ sumY: p.y, sumW: p.w, minX: p.x, maxX: p.x });
    while (blocks.length >= 2) {
      const b2 = blocks[blocks.length - 1];
      const b1 = blocks[blocks.length - 2];
      if (b1.sumY / b1.sumW > b2.sumY / b2.sumW) {
        b1.sumY += b2.sumY;
        b1.sumW += b2.sumW;
        b1.maxX = b2.maxX;
        blocks.pop();
      } else {
        break;
      }
    }
  }
  return blocks.map((b) => ({
    x: (b.minX + b.maxX) / 2,
    y: Math.max(0.01, Math.min(0.99, b.sumY / b.sumW)),
  }));
}

export function applyIsotonic(prob: number, knots: Array<{ x: number; y: number }>): number {
  if (knots.length === 0) return prob;
  if (prob <= knots[0].x) return knots[0].y;
  if (prob >= knots[knots.length - 1].x) return knots[knots.length - 1].y;
  for (let i = 1; i < knots.length; i++) {
    if (prob <= knots[i].x) {
      const t = (prob - knots[i - 1].x) / Math.max(1e-9, knots[i].x - knots[i - 1].x);
      return knots[i - 1].y + t * (knots[i].y - knots[i - 1].y);
    }
  }
  return knots[knots.length - 1].y;
}

function wilsonInterval(k: number, n: number, z = 1.96): [number, number] {
  if (n === 0) return [0, 1];
  const p = k / n;
  const denom = 1 + (z * z) / n;
  const center = (p + (z * z) / (2 * n)) / denom;
  const margin = (z * Math.sqrt((p * (1 - p) + (z * z) / (4 * n)) / n)) / denom;
  return [Math.max(0, center - margin), Math.min(1, center + margin)];
}

export function computeReliabilityBins(probs: number[], labels: number[], numBins = 6): { bins: CalibrationBin[]; ece: number } {
  const buckets = Array.from({ length: numBins }, (_, i) => ({
    lower: i / numBins,
    upper: (i + 1) / numBins,
    sumP: 0,
    sumY: 0,
    count: 0,
  }));

  for (let i = 0; i < probs.length; i++) {
    const idx = Math.min(numBins - 1, Math.max(0, Math.floor(probs[i] * numBins)));
    buckets[idx].sumP += probs[i];
    buckets[idx].sumY += labels[i];
    buckets[idx].count += 1;
  }

  let ece = 0;
  const bins: CalibrationBin[] = buckets.map((b, i) => {
    const meanP = b.count > 0 ? b.sumP / b.count : (b.lower + b.upper) / 2;
    const obsF = b.count > 0 ? b.sumY / b.count : 0;
    const [ciL, ciU] = wilsonInterval(b.sumY, b.count);
    if (b.count > 0 && probs.length > 0) {
      ece += (b.count / probs.length) * Math.abs(obsF - meanP);
    }
    return {
      binIndex: i,
      lower: Number(b.lower.toFixed(2)),
      upper: Number(b.upper.toFixed(2)),
      count: b.count,
      meanPredicted: Number(meanP.toFixed(4)),
      observedFrequency: Number(obsF.toFixed(4)),
      ciLower: Number(ciL.toFixed(4)),
      ciUpper: Number(ciU.toFixed(4)),
    };
  });

  return { bins, ece: Number(ece.toFixed(4)) };
}

export function evaluateCalibration(
  probs: number[],
  labels: number[],
  regimes: string[]
): CalibrationReport {
  if (probs.length < 30 || probs.length !== labels.length) {
    return {
      sampleCount: probs.length,
      status: 'INSUFFICIENT VALIDATION',
      brierScoreRaw: null,
      brierScorePlatt: null,
      brierScoreIsotonic: null,
      logLossRaw: null,
      logLossPlatt: null,
      logLossIsotonic: null,
      expectedCalibrationError: null,
      plattA: null,
      plattB: null,
      reliabilityRaw: [],
      reliabilityPlatt: [],
      reliabilityIsotonic: [],
      byRegime: {},
    };
  }

  // Chronological split inside calibration set: fit Platt/Isotonic on first half, evaluate on second half to prevent leakage
  const split = Math.floor(probs.length * 0.5);
  const fitP = probs.slice(0, split);
  const fitY = labels.slice(0, split);
  const evalP = probs.slice(split);
  const evalY = labels.slice(split);
  const evalR = regimes.slice(split);

  const platt = fitPlattScaling(fitP, fitY);
  const isoKnots = fitIsotonicPav(fitP, fitY);

  const plattEval = evalP.map((p) => applyPlattScaling(p, platt.a, platt.b));
  const isoEval = evalP.map((p) => applyIsotonic(p, isoKnots));

  const relRaw = computeReliabilityBins(evalP, evalY, 5);
  const relPlatt = computeReliabilityBins(plattEval, evalY, 5);
  const relIso = computeReliabilityBins(isoEval, evalY, 5);

  const byRegime: CalibrationReport['byRegime'] = {};
  const uniqueRegimes = Array.from(new Set(evalR));
  for (const reg of uniqueRegimes) {
    const rp: number[] = [];
    const ry: number[] = [];
    for (let i = 0; i < evalR.length; i++) {
      if (evalR[i] === reg) {
        rp.push(plattEval[i]);
        ry.push(evalY[i]);
      }
    }
    if (rp.length < 15) {
      byRegime[reg] = { count: rp.length, brierScore: null, logLoss: null, ece: null, status: 'INSUFFICIENT VALIDATION' };
    } else {
      byRegime[reg] = {
        count: rp.length,
        brierScore: Number(brierScore(rp, ry).toFixed(4)),
        logLoss: Number(logLoss(rp, ry).toFixed(4)),
        ece: computeReliabilityBins(rp, ry, 4).ece,
        status: 'VALIDATED',
      };
    }
  }

  return {
    sampleCount: probs.length,
    status: 'VALIDATED',
    brierScoreRaw: Number(brierScore(evalP, evalY).toFixed(4)),
    brierScorePlatt: Number(brierScore(plattEval, evalY).toFixed(4)),
    brierScoreIsotonic: Number(brierScore(isoEval, evalY).toFixed(4)),
    logLossRaw: Number(logLoss(evalP, evalY).toFixed(4)),
    logLossPlatt: Number(logLoss(plattEval, evalY).toFixed(4)),
    logLossIsotonic: Number(logLoss(isoEval, evalY).toFixed(4)),
    expectedCalibrationError: relPlatt.ece,
    plattA: platt.a,
    plattB: platt.b,
    reliabilityRaw: relRaw.bins,
    reliabilityPlatt: relPlatt.bins,
    reliabilityIsotonic: relIso.bins,
    byRegime,
  };
}
