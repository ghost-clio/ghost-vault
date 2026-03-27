/**
 * Ghost Vault — Risk Manager
 *
 * Enforces hard limits before any trade executes:
 * - Max drawdown: 5% from peak equity → close all positions
 * - Max position size: 30% of vault per market
 * - Emergency exit: if Drift health ratio drops below 1.2
 */

export interface RiskState {
  peakEquity: number; // highest vault equity seen (in raw units, e.g. USDC * 1e6)
}

export interface RiskCheck {
  allowed: boolean;
  reason?: string;
  emergencyExit: boolean;
}

const MAX_DRAWDOWN_PCT = 0.05;
const MAX_POSITION_PCT = 0.30;
const MIN_HEALTH_RATIO = 1.2;

/**
 * Update peak equity tracker. Call every cycle with current vault equity.
 */
export function updatePeakEquity(riskState: RiskState, currentEquity: number): void {
  if (currentEquity > riskState.peakEquity) {
    riskState.peakEquity = currentEquity;
  }
}

/**
 * Check if we're in drawdown territory. Returns true if all positions should be closed.
 */
export function checkDrawdown(riskState: RiskState, currentEquity: number): RiskCheck {
  if (riskState.peakEquity <= 0) {
    return { allowed: true, emergencyExit: false };
  }

  const drawdown = (riskState.peakEquity - currentEquity) / riskState.peakEquity;

  if (drawdown >= MAX_DRAWDOWN_PCT) {
    return {
      allowed: false,
      reason: `Drawdown ${(drawdown * 100).toFixed(2)}% exceeds max ${MAX_DRAWDOWN_PCT * 100}% (peak: $${(riskState.peakEquity / 1e6).toFixed(2)}, current: $${(currentEquity / 1e6).toFixed(2)})`,
      emergencyExit: true,
    };
  }

  return { allowed: true, emergencyExit: false };
}

/**
 * Check if a proposed position size is within limits.
 */
export function checkPositionSize(
  proposedSizeUsd: number,
  vaultEquity: number,
): RiskCheck {
  if (vaultEquity <= 0) {
    return { allowed: true, emergencyExit: false };
  }

  const pct = proposedSizeUsd / (vaultEquity / 1e6);

  if (pct > MAX_POSITION_PCT) {
    return {
      allowed: false,
      reason: `Position size ${(pct * 100).toFixed(1)}% exceeds max ${MAX_POSITION_PCT * 100}% of vault`,
      emergencyExit: false,
    };
  }

  return { allowed: true, emergencyExit: false };
}

/**
 * Check Drift health ratio.
 */
export function checkHealthRatio(marginRatio: number): RiskCheck {
  if (marginRatio < MIN_HEALTH_RATIO) {
    return {
      allowed: false,
      reason: `Health ratio ${marginRatio.toFixed(3)} below minimum ${MIN_HEALTH_RATIO}`,
      emergencyExit: true,
    };
  }

  return { allowed: true, emergencyExit: false };
}
