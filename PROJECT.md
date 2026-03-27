# PROJECT.md — Ghost Vault (Ranger Build-A-Bear)

## What We're Building
An AI-powered Ranger Earn vault that predicts Drift funding rates and automatically enters/exits basis trades to generate yield. Users deposit USDC, the vault does the rest.

## What "Done" Looks Like
A judge opens the submission and sees:
1. **Working vault on devnet** — deposits, withdrawals, strategy execution
2. **AI prediction engine** — live Drift funding rate forecasting with decision traces
3. **Backtesting results** — historical performance proving the strategy works
4. **3-min demo video** — clear, polished walkthrough
5. **Clean repo** — README with architecture diagram, setup instructions, test results

## What Makes This Undeniable
- **First vault to use AI prediction for funding rate timing** (not just reactive arb)
- **Decision traces** — every trade has an auditable reasoning log
- **Backtesting** — hard numbers, not just "trust me"
- **Production-ready** — devnet deployed, mainnet config ready

## Architecture
```
User → USDC Deposit → Ranger Vault
                         ↓
                    Ghost Engine (AI Brain)
                    ├── Funding Oracle (live Drift rates)
                    ├── Prediction Model (momentum + reversion + time signals)
                    ├── LLM Reasoning Layer (ollama qwen2.5 — decision traces)
                    └── Risk Manager (drawdown limits, position sizing)
                         ↓
                    Drift Adaptor (basis trade execution)
                    ├── Deposit to Drift lending (base yield)
                    ├── Open perp short when funding positive (collect funding)
                    └── Exit when funding predicted to flip
```

## Phase Plan

### Phase 1: Core Engine (Day 1-3) — MOSTLY DONE
- [x] Funding rate predictor (Python)
- [x] Funding oracle (TypeScript, live Drift data)
- [x] Strategy runner (hourly loop, state persistence)
- [x] Drift executor (deposit, open/close perps)
- [x] Vault init + Drift adaptor setup
- [ ] Wire LLM reasoning layer (ollama) into strategy runner
- [ ] Decision trace logging (JSON audit trail)

### Phase 2: Risk & Backtesting (Day 4-6)
- [ ] Drawdown limits (max 5% from peak)
- [ ] Position sizing (Kelly criterion or fixed %)
- [ ] Liquidation protection (health factor monitoring)
- [ ] Historical backtest with vault-level P&L
- [ ] Generate performance charts

### Phase 3: Polish & Submit (Day 7-10)
- [ ] Deploy to devnet with test deposits
- [ ] Record demo video (3-5 min)
- [ ] Write README with architecture diagram
- [ ] Clean up repo for ghost-clio GitHub
- [ ] Submit on Superteam Earn bounty page by April 6

## Tracks
- **Main Track** ($1M TVL seed): AI funding rate optimizer vault
- **Drift Side Track** ($200K TVL seed): Drift-specific basis trade strategy

## Status
**Last updated:** 2026-03-27 03:00 AM
**Current phase:** Phase 1 COMPLETE → Phase 2 (risk + backtest)

## What's Done Tonight
- [x] LLM reasoning layer (ollama qwen2.5:14b) — vault/src/llm-reasoner.ts
- [x] Decision trace logging (JSONL audit trail) — vault/src/decision-logger.ts  
- [x] Risk manager (5% DD, 30% max pos, 1.2 health floor) — vault/src/risk-manager.ts
- [x] Strategy runner rewired through LLM + risk pipeline
- [x] README with architecture diagram + backtest results
- [x] Config threshold conflict fixed (1.1 → 1.2)
