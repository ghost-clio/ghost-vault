# Ranger Build-A-Bear Hackathon — Strategy Notes

## Deadline: Apr 6, 23:59 UTC (~24 days)
## Prizes: Main Track $1M + Drift Side Track $200K

## Architecture
- Ranger Earn = Voltr framework (vaults on Solana)
- SDK: `@voltr/vault-sdk`
- Adaptors available: Drift, Kamino, Jupiter, Raydium, Generic Lending, Trustful (CEX)
- Vault = single asset (USDC), deploys to strategies via adaptors
- Role separation: Admin (structure) + Manager (fund movement)
- Fees: high water mark model, performance fees on new profits

## Existing Vault Strategies (Competition)
- **DriftPack Arbitrage** — funding rate arb between Drift + Backpack, ~20% APR, 5x leverage
- **HyperPack Arbitrage** — funding rate arb between Hyperliquid + Backpack, delta-neutral, multi-asset rotation
- **Elemental USDC/USDG/USDS Lending** — multi-protocol lending optimization
- **Stablecoin Multi Lend** — spread across lending markets
- **JLP HyperLoop** — JLP strategy (DISQUALIFIED for hackathon - DEX LP)
- **UltraX Arb** — Vectis arb vault

## Strategy Ideas

### 1. AI-Driven Funding Rate Optimizer (STRONGEST CANDIDATE)
**Thesis:** Use ML/statistical models to predict funding rate movements across Drift perp markets and dynamically position. Instead of static arb, the AI predicts funding rate *direction* and *magnitude* to time entries/exits.

**Edge over existing:**
- DriftPack/HyperPack are reactive (capture current spread)
- Our model would be predictive (anticipate funding flips)
- Multi-asset rotation based on predicted rates, not just current
- Kite already has Drift perps experience

**Implementation:**
- Drift Adaptor for on-chain perp positions
- Off-chain bot for signal generation (funding rate prediction model)
- Historical funding rate data → train simple model
- Vault rebalances based on signals

**Eligible:** Yes — USDC base, no DEX LP, no ponzi stables, can target >10% APY

### 2. Basis Trade Vault (SAFE BET)
**Thesis:** Classic cash-and-carry. Hold spot SOL/ETH via Jupiter, short perps on Drift. Capture funding + basis.

**Edge:** 
- Well-understood, reliable
- Drift adaptor + Jupiter adaptor both available
- Can show real performance during build window

**Risk:** Less novel (judges want innovation)

### 3. Cross-Protocol Lending Optimizer with Drift Hedging
**Thesis:** Deploy USDC to highest-yield lending market (Kamino, Drift Lend, Save) while hedging rate risk via Drift perps. When lending rates spike on one protocol, automatically reallocate.

**Edge:**
- Uses multiple adaptors (Kamino + Drift + Generic Lending)
- Hedging via Drift perps qualifies for side track
- Novel combination of lending optimization + perp hedging

### 4. Volatility-Responsive Delta-Neutral Vault
**Thesis:** During low-vol periods, deploy aggressively to lending. During high-vol, shift to funding rate arb on Drift. Uses on-chain volatility signals (oracle price variance, funding rate spikes) to rotate.

**Edge:**
- Adaptive strategy vs static allocation
- Novel risk management approach
- Judges want "novelty & innovation"

## RECOMMENDED: Strategy 1 (AI Funding Rate) + Strategy 2 (Basis Trade) 
- Submit Strategy 1 for Main Track (novel, AI-driven)
- Submit Strategy 2 for Drift Side Track (solid, proven)
- Both use Drift, both USDC base, both eligible

## Requirements Checklist
- [ ] Demo video (3 min max)
- [ ] Strategy documentation
- [ ] Code repository (can be private, add @jakeyvee)
- [ ] On-chain wallet/vault address verification
- [ ] CEX trade history if applicable

## Key Resources
- Drift scripts: https://github.com/voltrxyz/drift-scripts
- Spot scripts: https://github.com/voltrxyz/spot-scripts  
- Kamino scripts: https://github.com/voltrxyz/kamino-scripts
- SDK: @voltr/vault-sdk
- Drift docs: https://docs.drift.trade/protocol
- Ranger docs: https://docs.ranger.finance/
- Workshop 2 (TODAY): CPI/Custom Adaptors, 3-4pm UTC (11am ET)
- Hackathon TG: https://t.co/OnDFZVjH3N
- Contact: @fez_xbt on TG

## Next Steps
1. Clone drift-scripts and spot-scripts repos
2. Study vault creation flow (SDK path)
3. Pull historical Drift funding rate data
4. Build funding rate prediction model
5. Create vault on devnet
6. Run live strategy during build window
7. Document everything
