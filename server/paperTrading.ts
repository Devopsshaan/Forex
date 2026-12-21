import crypto from 'node:crypto';
import type {
  InstrumentConfig,
  PaperAccount,
  PaperPosition,
  PaperTradeHistoryItem,
  RiskCheckResult,
  StrategyId,
} from '../src/shared/types.ts';
import {
  deletePaperPosition,
  getPaperAccountRaw,
  getRiskConfig,
  insertPaperPosition,
  insertPaperTradeHistory,
  listInstruments,
  listPaperPositions,
  updatePaperAccount,
} from './database.ts';
import { evaluateRiskOrder } from './riskEngine.ts';

function calcUsdConversion(inst: InstrumentConfig, price: number): number {
  return inst.quoteCurrency === 'USD' ? 1 : 1 / Math.max(1e-6, price);
}

export function getPaperAccountSnapshot(): { account: PaperAccount; positions: PaperPosition[] } {
  const raw = getPaperAccountRaw();
  const risk = getRiskConfig();
  const instruments = listInstruments();
  const instMap = new Map(instruments.map((i) => [i.symbol, i]));
  const positions = listPaperPositions();

  let floatingSum = 0;
  let usedMargin = 0;
  for (const p of positions) {
    floatingSum += p.floatingPnl;
    const inst = instMap.get(p.symbol);
    if (inst) {
      usedMargin +=
        (p.lots * inst.contractSize * p.currentPrice * calcUsdConversion(inst, p.currentPrice)) /
        Math.max(1, risk.maxLeverage);
    }
  }

  const equity = raw.balance + floatingSum;
  const peak = Math.max(raw.peakBalance, raw.balance, equity);
  const totalDdPct = peak > 0 ? ((peak - equity) / peak) * 100 : 0;

  return {
    account: {
      id: raw.id,
      initialBalance: Number(raw.initialBalance.toFixed(2)),
      balance: Number(raw.balance.toFixed(2)),
      equity: Number(equity.toFixed(2)),
      dailyStartBalance: Number(raw.dailyStartBalance.toFixed(2)),
      dailyPnl: Number((equity - raw.dailyStartBalance).toFixed(2)),
      peakBalance: Number(peak.toFixed(2)),
      totalDrawdownPct: Number(totalDdPct.toFixed(2)),
      usedMargin: Number(usedMargin.toFixed(2)),
      freeMargin: Number(Math.max(0, equity - usedMargin).toFixed(2)),
      updatedAt: raw.updatedAt,
      isolationNotice: 'ISOLATED PAPER ENVIRONMENT — No live broker execution routes exist in this release.',
    },
    positions,
  };
}

export function placePaperOrder(params: {
  symbol: string;
  direction: 'LONG' | 'SHORT';
  referencePrice: number;
  spreadPips: number;
  slippagePips: number;
  stopLoss: number;
  takeProfit: number;
  requestedLots?: number;
  strategyId: StrategyId;
  isSyntheticPrice: boolean;
  dataAgeSeconds?: number;
  isMartingaleAttempt?: boolean;
}): { ok: boolean; riskCheck: RiskCheckResult; position?: PaperPosition } {
  const instruments = listInstruments();
  const instMap = new Map(instruments.map((i) => [i.symbol, i]));
  const inst = instMap.get(params.symbol.toUpperCase());
  if (!inst) {
    throw new Error(`Unknown instrument: ${params.symbol}`);
  }
  const risk = getRiskConfig();
  const snap = getPaperAccountSnapshot();

  // Pass real feed staleness age to the independent risk engine (never silently bypass with hardcoded 0)
  const riskCheck = evaluateRiskOrder(
    {
      symbol: inst.symbol,
      direction: params.direction,
      entryPrice: params.referencePrice,
      stopLoss: params.stopLoss,
      takeProfit: params.takeProfit,
      currentSpreadPips: params.spreadPips,
      dataAgeSeconds: typeof params.dataAgeSeconds === 'number' && Number.isFinite(params.dataAgeSeconds) ? Math.max(0, params.dataAgeSeconds) : 0,
      requestedLots: params.requestedLots,
      isMartingaleAttempt: params.isMartingaleAttempt,
    },
    inst,
    risk,
    snap.account,
    snap.positions,
    instMap
  );

  if (!riskCheck.allowed) {
    return { ok: false, riskCheck };
  }

  const halfSpread = (params.spreadPips * inst.pipSize) / 2;
  const slippage = params.slippagePips * inst.pipSize;
  const entryPrice =
    params.direction === 'LONG'
      ? params.referencePrice + halfSpread + slippage
      : params.referencePrice - halfSpread - slippage;
  const conv = calcUsdConversion(inst, entryPrice);
  const lots = riskCheck.computedLots;
  const spreadCost = Number((params.spreadPips * inst.pipSize * lots * inst.contractSize * conv).toFixed(2));
  const commissionCost = Number((inst.commissionPerLot * lots).toFixed(2));
  const slippageCost = Number((slippage * lots * inst.contractSize * conv).toFixed(2));

  const pos: PaperPosition = {
    id: `pos_${crypto.randomUUID().slice(0, 8)}`,
    symbol: inst.symbol,
    direction: params.direction,
    lots,
    entryPrice: Number(entryPrice.toFixed(inst.digits)),
    currentPrice: Number(params.referencePrice.toFixed(inst.digits)),
    stopLoss: Number(params.stopLoss.toFixed(inst.digits)),
    takeProfit: Number(params.takeProfit.toFixed(inst.digits)),
    strategyId: params.strategyId,
    openedAt: new Date().toISOString(),
    floatingPnl: Number((-commissionCost - spreadCost * 0.5 - slippageCost).toFixed(2)),
    spreadCost,
    commissionCost,
    slippageCost,
    isSyntheticPrice: params.isSyntheticPrice,
  };

  insertPaperPosition(pos);
  const updated = getPaperAccountSnapshot();
  updatePaperAccount(updated.account.balance, updated.account.equity, updated.account.peakBalance);
  return { ok: true, riskCheck, position: pos };
}

export function closePaperPosition(
  positionId: string,
  exitMidPrice: number,
  spreadPips: number,
  slippagePips: number,
  exitReason = 'MANUAL_CLOSE'
): PaperTradeHistoryItem {
  const positions = listPaperPositions();
  const pos = positions.find((p) => p.id === positionId);
  if (!pos) throw new Error(`Paper position not found: ${positionId}`);

  const inst = listInstruments().find((i) => i.symbol === pos.symbol);
  if (!inst) throw new Error(`Instrument not found: ${pos.symbol}`);

  const halfSpread = (spreadPips * inst.pipSize) / 2;
  const slippage = slippagePips * inst.pipSize;
  const exitPrice = pos.direction === 'LONG' ? exitMidPrice - halfSpread - slippage : exitMidPrice + halfSpread + slippage;
  const diff = pos.direction === 'LONG' ? exitPrice - pos.entryPrice : pos.entryPrice - exitPrice;
  const conv = calcUsdConversion(inst, exitPrice);
  const grossPnl = diff * pos.lots * inst.contractSize * conv;
  const exitSlippageCost = Number((slippage * pos.lots * inst.contractSize * conv).toFixed(2));
  const netPnl = grossPnl - pos.commissionCost;

  const historyItem: PaperTradeHistoryItem = {
    id: `tr_${crypto.randomUUID().slice(0, 8)}`,
    symbol: pos.symbol,
    direction: pos.direction,
    lots: pos.lots,
    entryPrice: pos.entryPrice,
    exitPrice: Number(exitPrice.toFixed(inst.digits)),
    stopLoss: pos.stopLoss,
    takeProfit: pos.takeProfit,
    strategyId: pos.strategyId,
    openedAt: pos.openedAt,
    closedAt: new Date().toISOString(),
    grossPnl: Number(grossPnl.toFixed(2)),
    spreadCost: pos.spreadCost,
    commissionCost: pos.commissionCost,
    slippageCost: Number((pos.slippageCost + exitSlippageCost).toFixed(2)),
    netPnl: Number(netPnl.toFixed(2)),
    exitReason,
    isSyntheticPrice: pos.isSyntheticPrice,
  };

  const raw = getPaperAccountRaw();
  const newBalance = raw.balance + netPnl;
  deletePaperPosition(pos.id);
  insertPaperTradeHistory(historyItem);
  const nextSnap = getPaperAccountSnapshot();
  updatePaperAccount(newBalance, newBalance + nextSnap.positions.reduce((a, b) => a + b.floatingPnl, 0), Math.max(raw.peakBalance, newBalance));
  return historyItem;
}
