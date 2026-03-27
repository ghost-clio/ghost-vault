/**
 * Ghost Vault — Funding Rate Oracle
 * 
 * Fetches real-time and historical funding rates from Drift,
 * feeds them to the prediction model, and outputs trading signals.
 * 
 * This is the "AI" in our AI-driven vault.
 */

import { PERP_MARKETS, STRATEGY_CONFIG } from "./config";

const DRIFT_DATA_API = "https://data.api.drift.trade";
const FUNDING_RATE_PRECISION = 1e9;
const PRICE_PRECISION = 1e6;

interface FundingRecord {
  ts: number;
  hour: number;
  hourlyRate: number;
  annualRate: number;
}

interface PredictionResult {
  market: string;
  predictedRate: number;
  signal: "short" | "long" | "neutral";
  confidence: number;
  currentRate: number;
  components: {
    momentum: number;
    meanReversion: number;
    timeOfDay: number;
    zScore: number;
  };
}

interface AllocationDecision {
  market: string;
  marketIndex: number;
  action: "deposit" | "withdraw" | "hold";
  amount: number; // as fraction of vault total
  side: "short" | "long";
  confidence: number;
}

export class FundingOracle {
  private history: Map<string, FundingRecord[]> = new Map();
  private todProfiles: Map<string, Map<number, number>> = new Map();

  // Signal weights (tuned from backtest)
  private momentumWeight = 0.5;
  private reversionWeight = 0.3;
  private todWeight = 0.2;

  /**
   * Fetch latest funding rates from Drift Data API
   */
  async fetchRates(marketIndex: number): Promise<FundingRecord[]> {
    const url = `${DRIFT_DATA_API}/fundingRates?marketIndex=${marketIndex}`;
    const resp = await fetch(url);
    const data: any = await resp.json();

    return (data.fundingRates || []).map((r: any) => {
      const ts = parseInt(r.ts);
      const fundingRate = parseInt(r.fundingRate);
      const oracleTwap = parseInt(r.oraclePriceTwap);

      let hourlyRate = 0;
      let annualRate = 0;
      if (oracleTwap > 0) {
        hourlyRate =
          fundingRate / FUNDING_RATE_PRECISION / (oracleTwap / PRICE_PRECISION);
        annualRate = hourlyRate * 24 * 365 * 100;
      }

      return {
        ts,
        hour: new Date(ts * 1000).getUTCHours(),
        hourlyRate,
        annualRate,
      };
    });
  }

  /**
   * Initialize oracle with historical data for all markets
   */
  async initialize(): Promise<void> {
    console.log("👁️ Ghost opening its eyes...");

    for (const [market, index] of Object.entries(PERP_MARKETS)) {
      const rates = await this.fetchRates(index);
      this.history.set(market, rates);
      this.buildTodProfile(market);
      const latest = rates[rates.length - 1];
      const rateStr = latest ? `${latest.annualRate.toFixed(1)}%` : "???";
      console.log(`  👁️ ${market}: ${rates.length} memories absorbed (current: ${rateStr})`);
    }

    console.log("👁️ Ghost sees all.");
  }

  private buildTodProfile(market: string): void {
    const rates = this.history.get(market) || [];
    const hourly = new Map<number, number[]>();

    for (const r of rates) {
      const existing = hourly.get(r.hour) || [];
      existing.push(r.annualRate);
      hourly.set(r.hour, existing);
    }

    const profile = new Map<number, number>();
    for (const [h, vals] of hourly) {
      profile.set(h, vals.reduce((a, b) => a + b, 0) / vals.length);
    }
    this.todProfiles.set(market, profile);
  }

  /**
   * Predict next funding rate for a market
   */
  predict(market: string, currentRate: number, currentHour: number): PredictionResult {
    const rates = this.history.get(market) || [];
    const allRates = rates.map((r) => r.annualRate);

    if (allRates.length < 10) {
      return {
        market,
        predictedRate: 0,
        signal: "neutral",
        confidence: 0,
        currentRate,
        components: { momentum: 0, meanReversion: 0, timeOfDay: 0, zScore: 0 },
      };
    }

    const mean = allRates.reduce((a, b) => a + b, 0) / allRates.length;
    const std = Math.sqrt(
      allRates.reduce((sum, r) => sum + (r - mean) ** 2, 0) / allRates.length
    );

    // Signal 1: Momentum
    const momentumPred = currentRate;

    // Signal 2: Mean Reversion
    const zScore = std > 0 ? (currentRate - mean) / std : 0;
    const revStrength = Math.min(Math.abs(zScore) / 3, 1);
    const reversionPred = currentRate - zScore * std * revStrength * 0.3;

    // Signal 3: Time-of-Day
    const nextHour = (currentHour + 1) % 24;
    const todProfile = this.todProfiles.get(market);
    const todPred = todProfile?.get(nextHour) ?? mean;

    // Weighted combination
    const predicted =
      this.momentumWeight * momentumPred +
      this.reversionWeight * reversionPred +
      this.todWeight * todPred;

    // Confidence
    const signals = [momentumPred, reversionPred, todPred];
    const sigMean = signals.reduce((a, b) => a + b, 0) / signals.length;
    const sigStd = Math.sqrt(
      signals.reduce((sum, s) => sum + (s - sigMean) ** 2, 0) / signals.length
    );
    const confidence = Math.max(0, Math.min(1, 1 - sigStd / (Math.abs(sigMean) + 1)));

    // Signal direction
    // Positive rate = longs pay shorts → go short to collect
    // Negative rate = shorts pay longs → go long to collect
    let signal: "short" | "long" | "neutral" = "neutral";
    if (predicted > 2) signal = "short";   // longs pay us
    else if (predicted < -2) signal = "long"; // shorts pay us

    return {
      market,
      predictedRate: predicted,
      signal,
      confidence,
      currentRate,
      components: {
        momentum: momentumPred,
        meanReversion: reversionPred,
        timeOfDay: todPred,
        zScore,
      },
    };
  }

  /**
   * Generate allocation decisions across all markets
   */
  async generateAllocations(vaultTotalUsdc: number): Promise<AllocationDecision[]> {
    // Refresh latest rates
    for (const [market, index] of Object.entries(PERP_MARKETS)) {
      const rates = await this.fetchRates(index);
      this.history.set(market, rates);
    }

    const predictions: PredictionResult[] = [];
    const now = new Date();
    const currentHour = now.getUTCHours();

    for (const [market, index] of Object.entries(PERP_MARKETS)) {
      const rates = this.history.get(market) || [];
      const latest = rates[rates.length - 1];
      if (!latest) continue;

      const pred = this.predict(market, latest.annualRate, currentHour);
      predictions.push(pred);
    }

    // Sort by expected return (absolute predicted rate * confidence)
    predictions.sort(
      (a, b) =>
        Math.abs(b.predictedRate) * b.confidence -
        Math.abs(a.predictedRate) * a.confidence
    );

    const allocations: AllocationDecision[] = [];
    let remainingPct = 1.0;

    for (const pred of predictions) {
      if (pred.signal === "neutral") continue;
      if (pred.confidence < STRATEGY_CONFIG.minConfidenceThreshold) continue;

      const marketIndex = PERP_MARKETS[pred.market as keyof typeof PERP_MARKETS];
      const allocPct = Math.min(
        STRATEGY_CONFIG.maxPositionPctPerMarket,
        remainingPct,
        pred.confidence * 0.5 // Scale by confidence
      );

      if (allocPct < 0.05) continue; // Skip tiny allocations

      allocations.push({
        market: pred.market,
        marketIndex,
        action: "deposit",
        amount: allocPct,
        side: pred.signal,
        confidence: pred.confidence,
      });

      remainingPct -= allocPct;
      if (remainingPct < 0.05) break;
    }

    return allocations;
  }

  /**
   * Get current state summary for logging/monitoring
   */
  getStateSummary(): string {
    const lines: string[] = ["👁️ Ghost scans the feeding grounds:"];
    const now = new Date();

    for (const [market] of Object.entries(PERP_MARKETS)) {
      const rates = this.history.get(market) || [];
      const latest = rates[rates.length - 1];
      if (!latest) continue;

      const pred = this.predict(market, latest.annualRate, now.getUTCHours());
      const richness = Math.abs(latest.annualRate) > 15 ? "🔥 rich" : Math.abs(latest.annualRate) > 5 ? "🟡 decent" : "❄️ barren";
      lines.push(
        `  ${market}: ${latest.annualRate.toFixed(1)}% → ${pred.predictedRate.toFixed(1)}% | ${pred.signal} ${(pred.confidence * 100).toFixed(0)}% | ${richness}`
      );
    }

    return lines.join("\n");
  }
}
