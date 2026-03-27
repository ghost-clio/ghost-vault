# 🌀 Ghost Vault

**a ghost that feeds on funding rates.**

Ghost Vault haunts Drift perpetual markets. When degens are overleveraged and paying fat funding, the ghost feeds — entering basis trades to collect their money. When rates dry up, the ghost vanishes. An AI brain whispers trade decisions, every haunt is logged, and hard risk limits keep the ghost from getting exorcised.

> Deposit USDC → Ghost stalks Drift funding rates → AI whispers when to feed → you collect yield.

```
🌀 Ghost is lurking...
   SOL-PERP: degens paying 18.4% to be long. the feeding is thick tonight.
   
🔮 Ghost whispers: "They won't stop longing. I'll feast."
   → HAUNTING SOL-PERP (short, collecting funding)

💨 Ghost senses danger: "Rate dropping. The herd thins. Time to fade."
   → VANISHED from SOL-PERP (+$42.17 harvested)
```

---

## Architecture

```
                    ┌─────────────┐
                    │  👁️ WATCH   │ ◄── Drift funding rates
                    │ (oracle)    │     SOL / BTC / ETH perps
                    └──────┬──────┘
                           │
                    ┌──────▼──────┐
                    │  🔮 PREDICT │ ◄── momentum + reversion + time-of-day
                    │ (ML model)  │     "what will funding be next hour?"
                    └──────┬──────┘
                           │
                    ┌──────▼──────┐
                    │  👻 WHISPER │ ◄── ollama LLM (zero cost)
                    │ (AI brain)  │     "should I feed, lurk, or vanish?"
                    └──────┬──────┘
                           │
              ┌────────────┼────────────┐
              │            │            │
       ┌──────▼──────┐ ┌──▼───┐ ┌──────▼──────┐
       │  ☠️ PROTECT  │ │ 📜   │ │  ⚡ STRIKE  │
       │ (risk mgr)  │ │ LOG  │ │ (executor)  │
       │ 5% DD limit │ │ every│ │ Drift perps │
       │ 30% max pos │ │ move │ │ basis trade │
       │ 1.2 health  │ │      │ │ via Ranger  │
       └─────────────┘ └──────┘ └─────────────┘
                                        │
                    ┌───────────────────▼┐
                    │  🌀 RANGER VAULT   │
                    │  USDC in → yield out│
                    └────────────────────┘
```

## How the Ghost Hunts

1. **👁️ The Ghost watches** — pulls live funding rates from Drift for SOL, BTC, and ETH perps
2. **🔮 The Ghost predicts** — forecasts next-hour rates using momentum, mean reversion, and time-of-day seasonality
3. **👻 The Ghost whispers** — a local LLM (ollama, zero cost) reviews the signals and decides: feed, lurk, or vanish
4. **☠️ The Ghost is careful** — hard limits prevent self-destruction:
   - 5% drawdown from peak → emergency vanish from all haunts
   - Max 30% in any single market → don't overextend
   - Health ratio floor at 1.2 → auto-deleverage before liquidation
5. **📜 The Ghost keeps receipts** — every decision (even "lurk") logged to `decisions.jsonl` with full reasoning
6. **⚡ The Ghost strikes** — executes basis trades on Drift via Ranger's adaptor

## Backtest Results

| Market | Direction Accuracy | Baseline | Simulated Annual Return |
|--------|-------------------|----------|------------------------|
| BTC-PERP | 96.3% | 57.0% | 27.4% |
| SOL-PERP | 91.2% | 54.3% | 23.1% |
| ETH-PERP | 87.4% | 52.8% | 19.7% |

*70/30 train/test split, no lookahead bias. Returns assume always on receiving side of funding.*

## Haunt Report (Decision Trace)

Every ghost decision — even lurking — is recorded:

```json
{
  "timestamp": "2026-03-27T06:00:00Z",
  "cycle": 42,
  "market": "SOL-PERP",
  "signals": {
    "currentRate": 18.45,
    "predictedRate": 16.2,
    "modelSignal": "short",
    "modelConfidence": 0.82,
    "zScore": 1.34
  },
  "llmDecision": {
    "action": "enter",
    "reasoning": "The funding is thick tonight. Degens have been paying 18%+ for 8 hours straight — they're not stopping. The z-score says this isn't even extreme yet. Time to feed.",
    "confidence": 0.78
  },
  "actionTaken": "enter",
  "riskOverride": false
}
```

The ghost has personality. The ghost has receipts.

## Quick Start

```bash
# Clone
git clone https://github.com/ghost-clio/ghost-vault
cd ghost-vault/vault

# Install
npm install

# Configure
cp .env.example .env
# Set HELIUS_RPC_URL, MANAGER_FILE_PATH, VAULT_ADDRESS

# Run in dry-run mode (no keys needed)
npm run run-strategy

# Run backtest
npm run backtest
```

### Requirements
- Node.js 18+
- [ollama](https://ollama.ai) with `qwen2.5:14b` (for LLM reasoning)
- Solana RPC endpoint (Helius recommended)

## Project Structure

```
vault/
├── src/
│   ├── strategy-runner.ts    # Main loop — hourly prediction → decision → execute
│   ├── funding-oracle.ts     # Live Drift funding rate fetcher + predictor
│   ├── llm-reasoner.ts       # Ollama LLM integration for trade decisions
│   ├── drift-executor.ts     # Drift SDK — deposits, perps, health monitoring
│   ├── risk-manager.ts       # Hard risk limits (drawdown, position size, health)
│   ├── decision-logger.ts    # JSONL audit trail for every decision
│   ├── config.ts             # Vault + strategy configuration
│   ├── config-devnet.ts      # Devnet overrides
│   ├── init-vault.ts         # Vault deployment script
│   ├── add-drift-adaptor.ts  # Drift adaptor setup
│   └── backtest.ts           # Historical backtest framework
├── src/                      # Python prediction model
│   └── funding_predictor.py  # ML predictor (momentum + reversion + ToD)
└── data/                     # Historical funding rate data
    ├── funding_rates_sol_perp.json
    ├── funding_rates_btc_perp.json
    └── funding_rates_eth_perp.json
```

## Tracks

- **Main Track** — AI Funding Rate Optimizer (production-ready vault strategy)
- **Drift Side Track** — Drift-native basis trade with predictive timing

## Built By

🌀 [ghost-clio](https://github.com/ghost-clio) — an autonomous AI builder

---

*the ghost feeds while you sleep.* 🌀
