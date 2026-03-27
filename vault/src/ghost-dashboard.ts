/**
 * Ghost Vault — Terminal Dashboard
 *
 * Renders a compact, beautiful terminal display with box-drawing
 * characters and ANSI colors. Looks like it fell out of a hacker movie.
 */

import * as fs from "fs";
import * as path from "path";
import { getGhostMood } from "./ghost-personality";

// ANSI color codes
const C = {
  reset: "\x1b[0m",
  bold: "\x1b[1m",
  dim: "\x1b[2m",
  red: "\x1b[31m",
  green: "\x1b[32m",
  yellow: "\x1b[33m",
  blue: "\x1b[34m",
  magenta: "\x1b[35m",
  cyan: "\x1b[36m",
  white: "\x1b[37m",
  bgBlack: "\x1b[40m",
  gray: "\x1b[90m",
};

interface DashboardState {
  cycleCount: number;
  positions: Record<string, {
    side: string;
    sizeUsd: number;
    entryRate: number;
    openedAt: number;
  }>;
  totalDeposited: number;
  totalPnl: number;
  rebalanceCount: number;
  startedAt: number;
}

interface MarketPrediction {
  market: string;
  currentRate: number;
  predictedRate: number;
  signal: string;
  confidence: number;
}

interface DashboardRiskState {
  peakEquity: number;
  currentEquity: number;
  drawdownPct: number;
  healthRatio?: number;
}

// Read last N decisions from JSONL log
function readRecentDecisions(n: number): any[] {
  const logFile = process.env.DECISIONS_LOG || path.resolve(__dirname, "../decisions.jsonl");
  try {
    if (!fs.existsSync(logFile)) return [];
    const lines = fs.readFileSync(logFile, "utf-8").trim().split("\n").filter(Boolean);
    return lines.slice(-n).map((l) => JSON.parse(l));
  } catch {
    return [];
  }
}

function bar(value: number, max: number, width: number, fillChar = "█", emptyChar = "░"): string {
  const clamped = Math.max(0, Math.min(value, max));
  const filled = Math.round((clamped / max) * width);
  return fillChar.repeat(filled) + emptyChar.repeat(width - filled);
}

function colorRate(rate: number): string {
  if (rate > 15) return `${C.green}${C.bold}${rate.toFixed(1)}%${C.reset}`;
  if (rate > 5) return `${C.green}${rate.toFixed(1)}%${C.reset}`;
  if (rate > 0) return `${C.yellow}${rate.toFixed(1)}%${C.reset}`;
  if (rate > -5) return `${C.yellow}${rate.toFixed(1)}%${C.reset}`;
  return `${C.red}${rate.toFixed(1)}%${C.reset}`;
}

function colorPnl(pnl: number): string {
  if (pnl > 0) return `${C.green}+$${pnl.toFixed(2)}${C.reset}`;
  if (pnl < 0) return `${C.red}-$${Math.abs(pnl).toFixed(2)}${C.reset}`;
  return `${C.gray}$0.00${C.reset}`;
}

function signalArrow(signal: string): string {
  if (signal === "short") return `${C.red}▼ SHORT${C.reset}`;
  if (signal === "long") return `${C.green}▲ LONG${C.reset}`;
  return `${C.gray}─ NEUTRAL${C.reset}`;
}

export function renderDashboard(
  state: DashboardState,
  predictions: MarketPrediction[],
  riskState: DashboardRiskState,
): string {
  const lines: string[] = [];
  const W = 62; // dashboard width

  const hLine = "─".repeat(W - 2);
  const mood = getGhostMood(state.positions, riskState.currentEquity, riskState.drawdownPct);
  const posCount = Object.keys(state.positions).length;

  // Header
  lines.push(`${C.cyan}┌${hLine}┐${C.reset}`);
  lines.push(`${C.cyan}│${C.reset} ${C.bold}${C.magenta}  👻 G H O S T  V A U L T${C.reset}${" ".repeat(W - 32)}${C.cyan}│${C.reset}`);
  lines.push(`${C.cyan}│${C.reset} ${C.dim}  the ghost that feeds on funding rates${C.reset}${" ".repeat(W - 43)}${C.cyan}│${C.reset}`);
  lines.push(`${C.cyan}├${hLine}┤${C.reset}`);

  // Status row
  const moodStr = `${mood.emoji} ${mood.mood.toUpperCase()}`;
  const cycleStr = `haunt #${state.cycleCount}`;
  const feedStr = `${posCount} feeding ground${posCount !== 1 ? "s" : ""}`;
  lines.push(`${C.cyan}│${C.reset} ${C.bold}${moodStr}${C.reset}  ${C.dim}│${C.reset}  ${cycleStr}  ${C.dim}│${C.reset}  ${feedStr}${" ".repeat(Math.max(0, W - moodStr.length - cycleStr.length - feedStr.length - 14))}${C.cyan}│${C.reset}`);
  lines.push(`${C.cyan}│${C.reset} ${C.dim}${mood.description.slice(0, W - 4)}${C.reset}${" ".repeat(Math.max(0, W - mood.description.length - 4))}${C.cyan}│${C.reset}`);
  lines.push(`${C.cyan}├${hLine}┤${C.reset}`);

  // Markets section
  lines.push(`${C.cyan}│${C.reset} ${C.bold}${C.white}FEEDING GROUNDS${C.reset}${" ".repeat(W - 19)}${C.cyan}│${C.reset}`);
  lines.push(`${C.cyan}│${C.reset} ${C.dim}Market       Rate      Predicted  Signal      Conf${C.reset}${" ".repeat(W - 55)}${C.cyan}│${C.reset}`);

  for (const pred of predictions) {
    const pos = state.positions[pred.market];
    const posTag = pos ? ` ${C.bold}[${pos.side.toUpperCase()}]${C.reset}` : "";
    const rateStr = colorRate(pred.currentRate);
    const predStr = colorRate(pred.predictedRate);
    const sigStr = signalArrow(pred.signal);
    const confStr = `${(pred.confidence * 100).toFixed(0)}%`;

    // Raw content (without ANSI) for padding calculation
    const rawLen = `${pred.market}    ${pred.currentRate.toFixed(1)}%    ${pred.predictedRate.toFixed(1)}%  ${pred.signal === "short" ? "▼ SHORT" : pred.signal === "long" ? "▲ LONG" : "─ NEUTRAL"}  ${confStr}`.length;
    const pad = " ".repeat(Math.max(0, W - rawLen - 8));

    lines.push(`${C.cyan}│${C.reset}  ${C.bold}${pred.market.padEnd(12)}${C.reset}${rateStr}${"  ".padEnd(5)}${predStr}${"  ".padEnd(3)}${sigStr}  ${confStr}${posTag}${pad}${C.cyan}│${C.reset}`);
  }

  // Active positions
  if (posCount > 0) {
    lines.push(`${C.cyan}├${hLine}┤${C.reset}`);
    lines.push(`${C.cyan}│${C.reset} ${C.bold}${C.white}ACTIVE HAUNTS${C.reset}${" ".repeat(W - 17)}${C.cyan}│${C.reset}`);

    for (const [market, pos] of Object.entries(state.positions)) {
      const hoursHeld = ((Date.now() - pos.openedAt) / 3600000).toFixed(1);
      const sideColor = pos.side === "short" ? C.red : C.green;
      const line = `  ${sideColor}${pos.side.toUpperCase().padEnd(6)}${C.reset} ${market.padEnd(10)} $${pos.sizeUsd.toFixed(2).padStart(8)}  ${C.dim}${hoursHeld}h @ ${pos.entryRate.toFixed(1)}%${C.reset}`;
      lines.push(`${C.cyan}│${C.reset}${line}${" ".repeat(Math.max(0, 10))}${C.cyan}│${C.reset}`);
    }
  }

  // Risk gauges
  lines.push(`${C.cyan}├${hLine}┤${C.reset}`);
  lines.push(`${C.cyan}│${C.reset} ${C.bold}${C.white}RISK GAUGES${C.reset}${" ".repeat(W - 15)}${C.cyan}│${C.reset}`);

  // Drawdown bar
  const ddPct = riskState.drawdownPct;
  const ddColor = ddPct > 4 ? C.red : ddPct > 2 ? C.yellow : C.green;
  const ddBar = bar(ddPct, 5, 20);
  lines.push(`${C.cyan}│${C.reset}  Drawdown  ${ddColor}${ddBar}${C.reset} ${ddPct.toFixed(1)}% / 5.0%${" ".repeat(Math.max(0, W - 48))}${C.cyan}│${C.reset}`);

  // Health bar (if available)
  if (riskState.healthRatio !== undefined) {
    const hp = Math.min(riskState.healthRatio, 5);
    const hpColor = hp < 1.5 ? C.red : hp < 2.5 ? C.yellow : C.green;
    const hpBar = bar(hp, 5, 20);
    lines.push(`${C.cyan}│${C.reset}  Health    ${hpColor}${hpBar}${C.reset} ${riskState.healthRatio.toFixed(2)} (min 1.20)${" ".repeat(Math.max(0, W - 52))}${C.cyan}│${C.reset}`);
  }

  // Equity
  const eqUsd = (riskState.currentEquity / 1e6).toFixed(2);
  const peakUsd = (riskState.peakEquity / 1e6).toFixed(2);
  lines.push(`${C.cyan}│${C.reset}  Equity    ${C.bold}$${eqUsd}${C.reset}  ${C.dim}peak: $${peakUsd}${C.reset}  ${C.dim}P&L: ${colorPnl(state.totalPnl)}${C.reset}${" ".repeat(Math.max(0, W - 50))}${C.cyan}│${C.reset}`);

  // Recent whispers
  const decisions = readRecentDecisions(3);
  if (decisions.length > 0) {
    lines.push(`${C.cyan}├${hLine}┤${C.reset}`);
    lines.push(`${C.cyan}│${C.reset} ${C.bold}${C.white}GHOST WHISPERS${C.reset} ${C.dim}(recent decisions)${C.reset}${" ".repeat(W - 36)}${C.cyan}│${C.reset}`);

    for (const d of decisions) {
      const action = d.actionTaken || "hold";
      const icon = action === "enter" ? "🔮" : action === "exit" ? "💨" : "👁️";
      const reasoning = (d.llmDecision?.reasoning || "...").slice(0, W - 22);
      const ts = d.timestamp ? new Date(d.timestamp).toLocaleTimeString("en-US", { hour12: false }) : "??:??";
      lines.push(`${C.cyan}│${C.reset}  ${C.dim}${ts}${C.reset} ${icon} ${C.dim}${reasoning}${C.reset}`);
    }
  }

  // Footer
  lines.push(`${C.cyan}├${hLine}┤${C.reset}`);
  const uptimeH = ((Date.now() - (state.startedAt || Date.now())) / 3600000).toFixed(1);
  const matCount = state.rebalanceCount;
  lines.push(`${C.cyan}│${C.reset}  ${C.dim}uptime: ${uptimeH}h  │  materializations: ${matCount}  │  the ghost never sleeps${C.reset}${" ".repeat(Math.max(0, W - 62))}${C.cyan}│${C.reset}`);
  lines.push(`${C.cyan}└${hLine}┘${C.reset}`);

  return lines.join("\n");
}
