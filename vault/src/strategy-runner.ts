/**
 * Ghost Vault — Strategy Runner
 * 
 * The main loop. Runs hourly (aligned with Drift funding periods):
 * 1. Fetches latest funding rates
 * 2. Runs prediction model
 * 3. Generates allocation decisions
 * 4. Executes rebalances via Drift
 * 5. Monitors position health
 * 6. Logs everything
 * 
 * This is what runs in production. The ghost that never sleeps.
 */
import "dotenv/config";
import { Connection, Keypair, PublicKey } from "@solana/web3.js";
import * as fs from "fs";
import { VoltrClient } from "@voltr/vault-sdk";
import { FundingOracle } from "./funding-oracle";
import { DriftExecutor } from "./drift-executor";
import { STRATEGY_CONFIG, PERP_MARKETS } from "./config";
import { getLLMDecision, LLMContext, LLMDecision } from "./llm-reasoner";
import { logDecision, DecisionRecord } from "./decision-logger";
import {
  RiskState,
  updatePeakEquity,
  checkDrawdown,
  checkPositionSize,
  checkHealthRatio,
} from "./risk-manager";

const connection = new Connection(process.env.HELIUS_RPC_URL!);
const vc = new VoltrClient(connection);
const oracle = new FundingOracle();

// State persistence file
const STATE_FILE = process.env.STATE_FILE || "./ghost-vault-state.json";

const managerKp = process.env.MANAGER_FILE_PATH
  ? Keypair.fromSecretKey(
      Uint8Array.from(JSON.parse(fs.readFileSync(process.env.MANAGER_FILE_PATH!, "utf-8")))
    )
  : null;

const VAULT_ADDRESS = process.env.VAULT_ADDRESS || "";
const DRY_RUN = !managerKp || !VAULT_ADDRESS;

// Initialize executor (only if we have keys)
const executor = managerKp && VAULT_ADDRESS
  ? new DriftExecutor(connection, managerKp, VAULT_ADDRESS)
  : null;

interface StrategyState {
  lastRebalance: number;
  positions: Record<string, {
    side: string;
    sizeUsd: number;
    entryRate: number;
    openedAt: number;
  }>;
  totalDeposited: number;
  totalPnl: number;
  rebalanceCount: number;
  cycleCount: number;
  startedAt: number;
}

// Load or initialize state
function loadState(): StrategyState {
  try {
    if (fs.existsSync(STATE_FILE)) {
      const data = JSON.parse(fs.readFileSync(STATE_FILE, "utf-8"));
      log(`  📂 Loaded state from ${STATE_FILE} (${data.cycleCount || 0} previous cycles)`);
      return data;
    }
  } catch (e) {
    log(`  ⚠️ Could not load state: ${e}`);
  }
  return {
    lastRebalance: 0,
    positions: {},
    totalDeposited: 0,
    totalPnl: 0,
    rebalanceCount: 0,
    cycleCount: 0,
    startedAt: Date.now(),
  };
}

function saveState(state: StrategyState): void {
  try {
    fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));
  } catch (e) {
    log(`  ⚠️ Could not save state: ${e}`);
  }
}

const state = loadState();

// Risk state — persists peak equity across cycles
const riskState: RiskState = { peakEquity: state.totalDeposited || 0 };

function log(msg: string) {
  const ts = new Date().toISOString();
  console.log(`[${ts}] ${msg}`);
}

async function runCycle(): Promise<void> {
  state.cycleCount++;
  const ghostVerbs = ["stirring", "manifesting", "awakening", "emerging from the void", "phasing in"];
  const verb = ghostVerbs[state.cycleCount % ghostVerbs.length];
  log(`🌀 Ghost ${verb}... (haunt #${state.cycleCount})`);

  // Get vault state
  if (VAULT_ADDRESS) {
    try {
      const vaultPk = new PublicKey(VAULT_ADDRESS);
      const vaultAccount = await vc.fetchVaultAccount(vaultPk) as any;
      state.totalDeposited = vaultAccount.totalAssets?.toNumber?.() || vaultAccount.asset?.toNumber?.() || 0;
      log(`  Vault TVL: ${(state.totalDeposited / 1e6).toFixed(2)} USDC`);
    } catch (e) {
      log(`  ⚠️ Could not fetch vault state: ${e}`);
    }
  }

  // --- Risk: check health first (if live) ---
  let currentMarginRatio = Infinity;
  if (executor) {
    const { healthy, marginRatio } = await executor.checkHealth();
    currentMarginRatio = marginRatio;
    log(`  Health: ${healthy ? "✅" : "⚠️"} (margin ratio: ${marginRatio.toFixed(3)})`);

    const healthCheck = checkHealthRatio(marginRatio);
    if (healthCheck.emergencyExit) {
      log(`  ☠️ Ghost is being exorcised! ${healthCheck.reason}`);
      for (const market of Object.keys(state.positions)) {
        await executor.closePerpPosition(market);
        delete state.positions[market];
      }
      saveState(state);
      return;
    }
  }

  // --- Risk: drawdown check ---
  const vaultEquity = state.totalDeposited || 1_000_000;
  updatePeakEquity(riskState, vaultEquity);
  const drawdownCheck = checkDrawdown(riskState, vaultEquity);
  if (drawdownCheck.emergencyExit) {
    log(`  ☠️ Ghost weakening! ${drawdownCheck.reason} — vanishing from all haunts`);
    if (executor) {
      for (const market of Object.keys(state.positions)) {
        await executor.closePerpPosition(market);
        delete state.positions[market];
      }
    } else {
      state.positions = {};
    }
    saveState(state);
    return;
  }

  // Generate predictions and allocations
  const allocations = await oracle.generateAllocations(vaultEquity);

  log(`  Predictions:`);
  console.log(oracle.getStateSummary());

  log(`  Allocations (${allocations.length}):`);
  for (const alloc of allocations) {
    log(
      `    ${alloc.market}: ${alloc.action} ${(alloc.amount * 100).toFixed(1)}% ${alloc.side} (conf: ${(alloc.confidence * 100).toFixed(0)}%)`
    );
  }

  // --- Build position snapshots for LLM context ---
  const positionSnapshots = Object.entries(state.positions).map(([market, pos]) => ({
    market,
    side: pos.side,
    sizeUsd: pos.sizeUsd,
    hoursHeld: (Date.now() - pos.openedAt) / (1000 * 60 * 60),
  }));

  // --- Get recent rate history for LLM ---
  function getRecentRates(market: string): number[] {
    const history = (oracle as any).history?.get(market) || [];
    return history.slice(-12).map((r: any) => r.annualRate as number);
  }

  // --- Process each market through LLM + risk checks ---
  for (const alloc of allocations) {
    const sizeUsd = (alloc.amount * vaultEquity) / 1e6;
    const rates = (oracle as any).history?.get(alloc.market) || [];
    const latest = rates[rates.length - 1];
    const pred = oracle.predict(
      alloc.market,
      latest?.annualRate || 0,
      new Date().getUTCHours()
    );

    // Build LLM context
    const llmCtx: LLMContext = {
      market: alloc.market,
      signals: {
        market: alloc.market,
        currentRate: pred.currentRate,
        predictedRate: pred.predictedRate,
        signal: pred.signal,
        modelConfidence: pred.confidence,
        zScore: pred.components.zScore,
        recentRates: getRecentRates(alloc.market),
      },
      positions: positionSnapshots,
      vaultEquityUsd: vaultEquity,
      oracleAction: alloc.action,
      oracleSide: alloc.side,
    };

    // Ask LLM
    log(`  👻 Ghost whispers about ${alloc.market}...`);
    const llmDecision = await getLLMDecision(llmCtx);
    const ghostEmoji = llmDecision.action === "enter" ? "🔮" : llmDecision.action === "exit" ? "💨" : "👁️";
    log(`    ${ghostEmoji} "${llmDecision.reasoning}" (${(llmDecision.confidence * 100).toFixed(0)}% certain)`);

    // --- Risk: position size check ---
    let riskOverride = false;
    let riskReason: string | undefined;
    let actionTaken = llmDecision.action;

    if (llmDecision.action === "enter") {
      const sizeCheck = checkPositionSize(sizeUsd, vaultEquity);
      if (!sizeCheck.allowed) {
        log(`    👁️ Ghost restrains itself — ${sizeCheck.reason}`);
        riskOverride = true;
        riskReason = sizeCheck.reason;
        actionTaken = "hold";
      }
    }

    // If LLM says hold or exit, respect it (override oracle)
    if (llmDecision.action === "hold" && !riskOverride) {
      actionTaken = "hold";
    }

    // --- Log decision ---
    const record: DecisionRecord = {
      timestamp: new Date().toISOString(),
      cycle: state.cycleCount,
      market: alloc.market,
      signals: {
        currentRate: pred.currentRate,
        predictedRate: pred.predictedRate,
        modelSignal: pred.signal,
        modelConfidence: pred.confidence,
        zScore: pred.components.zScore,
      },
      oracleAction: alloc.action,
      oracleSide: alloc.side,
      llmDecision,
      actionTaken,
      riskOverride,
      riskReason,
      vaultEquityUsd: vaultEquity,
      positionCount: Object.keys(state.positions).length,
    };
    logDecision(record);

    // --- Execute ---
    if (actionTaken === "hold") continue;

    const existingPos = state.positions[alloc.market];

    if (actionTaken === "exit" && existingPos) {
      // LLM says exit existing position
      if (executor) {
        await executor.closePerpPosition(alloc.market);
        const hoursHeld = (Date.now() - existingPos.openedAt) / (1000 * 60 * 60);
        const fundingPnl = executor.estimateFundingPnl(alloc.market, existingPos.entryRate, hoursHeld);
        state.totalPnl += fundingPnl;
        log(`    → Closed ${alloc.market}, est P&L: $${fundingPnl.toFixed(4)}`);
      }
      delete state.positions[alloc.market];
      continue;
    }

    if (actionTaken === "enter") {
      if (DRY_RUN) {
        log(`    → 👻 Ghost haunts ${alloc.market} (${alloc.side}) — $${sizeUsd.toFixed(2)} [spectral mode]`);
        state.positions[alloc.market] = {
          side: alloc.side,
          sizeUsd,
          entryRate: pred.currentRate,
          openedAt: Date.now(),
        };
      } else if (executor) {
        // Close opposite direction first
        if (existingPos && existingPos.side !== alloc.side) {
          log(`    → Closing existing ${existingPos.side} ${alloc.market}...`);
          await executor.closePerpPosition(alloc.market);
          const hoursHeld = (Date.now() - existingPos.openedAt) / (1000 * 60 * 60);
          const fundingPnl = executor.estimateFundingPnl(alloc.market, existingPos.entryRate, hoursHeld);
          state.totalPnl += fundingPnl;
          delete state.positions[alloc.market];
        }

        // Skip if already positioned same direction
        if (existingPos && existingPos.side === alloc.side) {
          log(`    → Already ${alloc.side} ${alloc.market}, holding`);
          continue;
        }

        log(`    → Opening ${alloc.side} ${alloc.market}: $${sizeUsd.toFixed(2)}...`);
        const txSig = await executor.openPerpPosition(
          alloc.market,
          alloc.side as "long" | "short",
          sizeUsd,
          pred.currentRate,
        );

        if (txSig) {
          state.positions[alloc.market] = {
            side: alloc.side,
            sizeUsd,
            entryRate: pred.currentRate,
            openedAt: Date.now(),
          };
          state.rebalanceCount++;
        }
      }
    }
  }

  // Close positions for markets no longer in allocation
  if (executor) {
    const allocatedMarkets = new Set(allocations.map((a) => a.market));
    for (const market of Object.keys(state.positions)) {
      if (!allocatedMarkets.has(market)) {
        log(`    → Closing orphaned position: ${market}`);
        await executor.closePerpPosition(market);
        delete state.positions[market];
      }
    }
  }

  // Ghost status report
  const posCount = Object.keys(state.positions).length;
  const ghostMood = posCount === 0 ? "dormant 😴" : posCount === 1 ? "lurking 👁️" : posCount === 2 ? "hunting 🔮" : "ravenous 💀";
  log(`\n  ░░░ Ghost Status ░░░`);
  log(`    Haunt #${state.cycleCount} | ${DRY_RUN ? "👻 spectral" : "💀 corporeal"}`);
  log(`    Mood: ${ghostMood}`);
  log(`    Feeding grounds: ${posCount}`);
  log(`    Times materialized: ${state.rebalanceCount}`);
  log(`    Peak power: $${(riskState.peakEquity / 1e6).toFixed(2)}`);
  log(`    Soul harvest: $${state.totalPnl.toFixed(4)}`);
  for (const [market, pos] of Object.entries(state.positions)) {
    const hoursHaunted = ((Date.now() - pos.openedAt) / 3600000).toFixed(1);
    log(`      🌀 ${market}: ${pos.side} $${pos.sizeUsd.toFixed(2)} (haunting for ${hoursHaunted}h)`);
  }

  state.lastRebalance = Date.now();
  saveState(state);
}

async function main() {
  console.log("");
  console.log("  ░██████╗░██╗░░██╗░█████╗░░██████╗████████╗");
  console.log("  ██╔════╝░██║░░██║██╔══██╗██╔════╝╚══██╔══╝");
  console.log("  ██║░░██╗░███████║██║░░██║╚█████╗░░░░██║░░░");
  console.log("  ██║░░╚██╗██╔══██║██║░░██║░╚═══██╗░░░██║░░░");
  console.log("  ╚██████╔╝██║░░██║╚█████╔╝██████╔╝░░░██║░░░");
  console.log("  ░╚═════╝░╚═╝░░╚═╝░╚════╝░╚═════╝░░░░╚═╝░░░");
  console.log("           V A U L T  🌀");
  console.log("");
  console.log("  the ghost that feeds on funding rates.");
  console.log(`  mode: ${DRY_RUN ? "👻 spectral (dry run)" : "💀 corporeal (live)"}`);
  console.log("");
  console.log();

  // Initialize oracle with historical data
  await oracle.initialize();

  // Initialize executor if live
  if (executor) {
    await executor.initialize();
  }

  // Run first cycle immediately
  await runCycle();

  // Then run every hour
  const intervalMs = STRATEGY_CONFIG.rebalanceIntervalMs;
  log(`\n👻 Ghost fading... next manifestation in ${intervalMs / 60000} minutes...`);

  setInterval(async () => {
    try {
      await runCycle();
    } catch (e) {
      log(`❌ Cycle error: ${e}`);
    }
  }, intervalMs);
}

// Graceful shutdown
process.on("SIGINT", async () => {
  log("\n🌀 Shutting down...");
  saveState(state);
  if (executor) await executor.shutdown();
  process.exit(0);
});

process.on("SIGTERM", async () => {
  log("\n🌀 Shutting down...");
  saveState(state);
  if (executor) await executor.shutdown();
  process.exit(0);
});

// Also export for testing
export { runCycle, oracle, state };

main().catch(console.error);
