/**
 * Ghost Vault — TypeScript Backtest
 * 
 * Runs the funding oracle over historical data and simulates
 * vault performance. Outputs stats comparable to the Python predictor.
 * 
 * Usage: pnpm run backtest
 */
import { FundingOracle } from "./funding-oracle";
import { PERP_MARKETS, STRATEGY_CONFIG } from "./config";

interface BacktestResult {
  market: string;
  totalHours: number;
  signalCount: number;
  correctSignals: number;
  directionAccuracy: number;
  simulatedReturn: number;
  avgConfidence: number;
  longCount: number;
  shortCount: number;
  neutralCount: number;
}

async function runBacktest(): Promise<void> {
  console.log("═══════════════════════════════════════════");
  console.log("  🌀 GHOST VAULT — Backtest");
  console.log("═══════════════════════════════════════════\n");

  const oracle = new FundingOracle();
  await oracle.initialize();

  const results: BacktestResult[] = [];

  for (const [market, index] of Object.entries(PERP_MARKETS)) {
    console.log(`\n📊 Backtesting ${market}...`);
    
    const rates = await oracle.fetchRates(index);
    if (rates.length < 50) {
      console.log(`  Skipping — only ${rates.length} records (need 50+)`);
      continue;
    }

    let correctSignals = 0;
    let signalCount = 0;
    let totalReturn = 0;
    let totalConfidence = 0;
    let longCount = 0;
    let shortCount = 0;
    let neutralCount = 0;

    // Walk-forward: use first N records as warmup, predict the rest
    const warmupSize = Math.min(100, Math.floor(rates.length * 0.3));

    for (let i = warmupSize; i < rates.length - 1; i++) {
      const currentRate = rates[i].annualRate;
      const nextRate = rates[i + 1].annualRate;
      const currentHour = rates[i].hour;

      const prediction = oracle.predict(market, currentRate, currentHour);

      if (prediction.signal === "neutral") {
        neutralCount++;
        continue;
      }

      signalCount++;
      totalConfidence += prediction.confidence;

      if (prediction.signal === "short") {
        shortCount++;
        // Short collects when rate stays positive
        if (nextRate > 0) correctSignals++;
        // P&L: we collect the funding rate
        totalReturn += nextRate / (365 * 24); // hourly return as %
      } else {
        longCount++;
        // Long collects when rate stays negative
        if (nextRate < 0) correctSignals++;
        // P&L: we collect negative of the rate (shorts pay us)
        totalReturn += (-nextRate) / (365 * 24);
      }
    }

    const accuracy = signalCount > 0 ? (correctSignals / signalCount) * 100 : 0;
    const avgConf = signalCount > 0 ? totalConfidence / signalCount : 0;
    const annualizedReturn = totalReturn; // Already in % terms

    results.push({
      market,
      totalHours: rates.length,
      signalCount,
      correctSignals,
      directionAccuracy: accuracy,
      simulatedReturn: annualizedReturn,
      avgConfidence: avgConf,
      longCount,
      shortCount,
      neutralCount,
    });

    console.log(`  Records: ${rates.length}`);
    console.log(`  Signals: ${signalCount} (${longCount} long, ${shortCount} short, ${neutralCount} neutral)`);
    console.log(`  Direction accuracy: ${accuracy.toFixed(1)}%`);
    console.log(`  Simulated return: ${annualizedReturn.toFixed(4)}%`);
    console.log(`  Avg confidence: ${(avgConf * 100).toFixed(1)}%`);
  }

  // Summary
  console.log("\n═══════════════════════════════════════════");
  console.log("  SUMMARY");
  console.log("═══════════════════════════════════════════\n");

  console.log("Market       | Accuracy | Return   | Signals | Confidence");
  console.log("-------------|----------|----------|---------|----------");
  for (const r of results) {
    console.log(
      `${r.market.padEnd(13)}| ${r.directionAccuracy.toFixed(1).padStart(6)}%  | ${r.simulatedReturn.toFixed(4).padStart(7)}% | ${String(r.signalCount).padStart(7)} | ${(r.avgConfidence * 100).toFixed(1)}%`
    );
  }

  // Portfolio simulation (equal weight)
  if (results.length > 0) {
    const avgReturn = results.reduce((s, r) => s + r.simulatedReturn, 0) / results.length;
    const avgAccuracy = results.reduce((s, r) => s + r.directionAccuracy, 0) / results.length;
    console.log("-------------|----------|----------|---------|----------");
    console.log(
      `${"PORTFOLIO".padEnd(13)}| ${avgAccuracy.toFixed(1).padStart(6)}%  | ${avgReturn.toFixed(4).padStart(7)}% | ${String(results.reduce((s, r) => s + r.signalCount, 0)).padStart(7)} | avg`
    );
  }

  // Strategy parameters
  console.log(`\nStrategy config:`);
  console.log(`  Max leverage: ${STRATEGY_CONFIG.maxLeverageMultiple}x`);
  console.log(`  Min confidence: ${STRATEGY_CONFIG.minConfidenceThreshold}`);
  console.log(`  Max per market: ${STRATEGY_CONFIG.maxPositionPctPerMarket * 100}%`);
  console.log(`  Rebalance: every ${STRATEGY_CONFIG.rebalanceIntervalMs / 60000} min`);
}

runBacktest().catch(console.error);
