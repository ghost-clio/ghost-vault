# Ghost Vault — Progress Report

**Hackathon:** Ranger Build-A-Bear (Solana) — Deadline Apr 6, 2026
**Last assessed:** 2026-03-20

## What Works

- **Historical data collected** — 720 funding rate records per market (SOL/BTC/ETH perps from Drift)
- **Prediction model** (`src/funding_predictor.py`) — Python version, strong backtest results
- **Funding Oracle** (`vault/src/funding-oracle.ts`) — TypeScript version, fetches live Drift rates, runs predictions
- **Strategy Runner** (`vault/src/strategy-runner.ts`) — ✅ COMPLETE
  - Full hourly loop with prediction → allocation → execution pipeline
  - Dry-run mode works perfectly (tested Mar 20)
  - State persistence to JSON file (survives restarts)
  - Graceful shutdown with state save on SIGINT/SIGTERM
  - Health monitoring with emergency deleverage
  - Position tracking with funding P&L estimation
- **Drift Executor** (`vault/src/drift-executor.ts`) — ✅ NEW
  - Dynamic Drift SDK loading (avoids @solana/web3.js version conflicts)
  - Deposit to Drift lending (base yield)
  - Open/close perp positions via market orders
  - Health monitoring with automatic emergency deleverage
  - Position tracking with side/size/entry metadata
- **Add Drift Adaptor** (`vault/src/add-drift-adaptor.ts`) — ✅ NEW
  - Initializes Drift earn strategy via Voltr SDK
  - Sets up vault strategy auth PDAs
  - Creates ATA for strategy
  - Extends Address Lookup Table
  - Supports both mainnet and devnet via USE_DEVNET env
- **Devnet Config** (`vault/src/config-devnet.ts`) — ✅ NEW
  - Drift devnet USDC mint, state addresses
  - Network-aware config loading
- **Backtest** (`vault/src/backtest.ts`) — ✅ NEW
  - Walk-forward backtest over all 3 markets
  - Results (Mar 20): 95.2% portfolio direction accuracy
    - SOL-PERP: 93.5% accuracy, 0.91% return
    - BTC-PERP: 98.4% accuracy, 0.56% return
    - ETH-PERP: 93.8% accuracy, 0.58% return
  - At 3x leverage: ~24% annualized estimated return
- **Vault SDK scaffolding** — init-vault.ts, config.ts all structurally sound
- **Dependencies installed** — @voltr/vault-sdk, @drift-labs/sdk, @solana/web3.js

## Bugs Fixed

- **Critical: Signal direction bug** (fixed Mar 14) — funding rate direction was inverted
- **TypeScript version conflict** (fixed Mar 20) — Drift SDK pins different @solana/web3.js, solved with dynamic import + any casts

## What Is Missing / Still Needed

### High Priority (Week 2: Mar 21-28)

1. **Devnet deployment** — Generate admin+manager wallets, fund with SOL, deploy vault, test full cycle
2. **Strategy execution testing** — Run live on devnet with real Drift perp orders
3. **More historical data** — 720 records (~30 days). Need 3-6 months for robust backtest.

### Medium Priority (Week 3: Mar 28-Apr 4)

4. **LP token metadata** — Upload to Arweave/IPFS, set URI
5. **Dashboard/UI** — Simple web page showing predictions + vault performance
6. **Demo video** — 3 min max, show backtest results + live devnet demo
7. **Submission documentation** — Strategy writeup, architecture diagram

### Low Priority (nice to have)

8. **Multi-market position sizing** — Kelly criterion or risk parity instead of equal weight
9. **Additional markets** — Add more Drift perps beyond SOL/BTC/ETH
10. **Historical data pipeline** — Automated daily data collection

## Architecture

```
                    ┌──────────────┐
                    │   Vault      │  USDC deposits from users
                    │  (Voltr SDK) │
                    └──────┬───────┘
                           │
                    ┌──────▼───────┐
                    │   Strategy   │  Hourly prediction cycle
                    │   Runner     │
                    └──────┬───────┘
                           │
              ┌────────────┼────────────┐
              │            │            │
       ┌──────▼──┐  ┌──────▼──┐  ┌──────▼──┐
       │ Funding │  │  Drift  │  │  State  │
       │ Oracle  │  │Executor │  │Persist  │
       │(predict)│  │(execute)│  │ (JSON)  │
       └─────────┘  └─────────┘  └─────────┘
```

## Files

```
vault/
├── src/
│   ├── config.ts              # Mainnet config
│   ├── config-devnet.ts       # Devnet config ✅ NEW
│   ├── init-vault.ts          # Create vault on-chain
│   ├── add-drift-adaptor.ts   # Wire Drift to vault ✅ NEW
│   ├── funding-oracle.ts      # AI prediction engine
│   ├── drift-executor.ts      # Drift SDK trade execution ✅ NEW
│   ├── strategy-runner.ts     # Main loop ✅ REWRITTEN
│   └── backtest.ts            # Historical backtest ✅ NEW
├── .env                       # Config (not committed)
├── ghost-vault-state.json     # Persisted state
└── package.json
```

## Priority Order

```
Week 2 (Mar 21-28): Deploy and test on devnet
  [ ] Generate devnet wallets, fund with SOL + faucet USDC
  [ ] Deploy vault on devnet via init-vault
  [ ] Run add-drift-adaptor on devnet
  [ ] Execute full strategy cycle with real Drift orders
  [ ] Collect 2+ weeks more historical data

Week 3 (Mar 28-Apr 4): Polish for demo
  [ ] Build dashboard showing live predictions + performance
  [ ] Upload LP token metadata
  [ ] Record demo video (3 min max)
  [ ] Write submission docs

Apr 5-6: Final testing + submit
```
