# Ranger Build-A-Bear Hackathon — Deep Plan
*Created: 2026-03-23 by Clio | Updated after deep doc review*

## Overview
- **Prize:** Up to $1M in vault TVL seed funding + $200K Drift side track
- **Deadline:** April 6, 2026 (via Superteam Earn bounty page)
- **Judging:** April 7-11
- **Results:** April 14, winners announced April 21
- **Format:** Build production-ready vault strategies for Ranger Earn (Solana)

## Architecture Understanding

### Ranger Earn Vault System
- Vaults accept **single asset** (e.g., USDC or SOL)
- Users deposit → receive LP tokens
- Vault manager allocates funds across **strategies** via **adaptors**
- Adaptors are on-chain programs that interface with DeFi protocols
- Key separation: **Admin** (structure) vs **Manager** (fund movement)

### Available Adaptors (what we can plug into)
| Adaptor | Protocols | Scripts |
|---------|-----------|---------|
| Generic Lending | Project0, Save | voltrxyz/lend-scripts |
| Kamino | Kamino Vaults, Lending | voltrxyz/kamino-scripts |
| **Drift** | Drift Vaults, Lend, **Perps** | voltrxyz/drift-scripts |
| Raydium | CLMM Pools | voltrxyz/client-raydium-clmm-scripts |
| Jupiter | Swaps, Lend | voltrxyz/spot-scripts |
| Trustful | CEX, OTC, MPC | voltrxyz/trustful-scripts |

### Fee Model
- High water mark system — fees only on NEW profits above previous peak
- Locked profit degradation prevents sandwich attacks
- Fee split: admin % + manager %
- Also supports issuance fees (on deposit) and redemption fees (on withdraw)

### SDK
- `@voltr/vault-sdk` — TypeScript, VoltrClient class
- Create vault → add adaptor → initialize strategy → allocate funds → monitor/rebalance
- All on-chain via Solana transactions

## Judging Criteria (exact from hackathon page)
1. **Strategy Quality & Edge** — genuine alpha or defensible thesis
2. **Risk Management** — drawdown limits, liquidation protection, position sizing, rebalancing
3. **Technical Implementation** — code quality, adaptor integration, vault architecture, security
4. **Production Viability** — realistic deployment, scalability
5. **Novelty & Innovation** — new primitives, creative protocol combinations
6. **BONUS:** Live mainnet deployment, backtesting results, weekly progress updates

## Submission Requirements
- Demo/Pitch Video (max 3 min)
- Strategy Documentation
- Code Repository
- On-chain Verification
- CEX Strategy Verification (if applicable)

---

## 🎯 PRIMARY STRATEGY: "Bear Shield" — Adaptive Funding Rate Harvester

### Thesis
Funding rates on Drift perps are consistently positive in bull markets (longs pay shorts). In bear markets, they flip negative (shorts pay longs). Most basis trade vaults are static — they go delta-neutral and collect funding. **We go adaptive.**

### The Edge (what makes this different from every other basis trade submission)
1. **Regime detection** — classify market as trending/mean-reverting/volatile using on-chain data
2. **Adaptive position sizing** — scale exposure based on funding rate magnitude AND confidence
3. **Multi-asset** — don't just do SOL. Run the strategy across SOL, ETH, BTC perps simultaneously
4. **Cross-protocol yield stacking** — idle collateral earns lending yield on Drift Spot while funding position runs
5. **"Bear Shield" mechanism** — when funding goes negative (bear market), automatically:
   - Reduce perp exposure
   - Shift capital to lending protocols (Kamino, Drift Spot)
   - Only re-enter basis trade when funding normalizes
   - This is the "Build-A-Bear / Beat the Bear" thesis — the vault ADAPTS to bears

### Architecture
```
USDC Vault (Ranger Earn)
├── Drift Adaptor
│   ├── Strategy: SOL-PERP short + SOL spot long (basis trade)
│   ├── Strategy: ETH-PERP short + ETH spot long
│   ├── Strategy: BTC-PERP short + BTC spot long  
│   └── Strategy: Drift Spot lending (idle USDC)
├── Kamino Adaptor
│   └── Strategy: USDC lending (bear mode fallback)
└── Manager Bot (off-chain TypeScript)
    ├── Funding rate monitor (hourly checks)
    ├── Regime classifier (trending vs ranging)
    ├── Position sizer (Kelly criterion variant)
    ├── Rebalancer (cross-strategy allocation)
    └── Risk manager (drawdown limits, max exposure)
```

### Risk Management (this is what wins)
- **Max drawdown:** 5% from high water mark → auto-deleverage
- **Per-asset cap:** No single asset >40% of vault
- **Funding rate threshold:** Only enter basis trade when hourly funding > 0.005% (18.25% APR annualized)
- **Liquidation buffer:** Maintain 3x margin vs liquidation price
- **Correlation monitoring:** Reduce exposure when BTC/SOL/ETH correlations spike (systemic risk)
- **Emergency exit:** Full unwind to lending if volatility exceeds threshold

### Expected Returns
- Bull market (positive funding): 15-30% APR from funding + 3-5% from idle lending = 18-35% APR
- Neutral market: 5-15% APR from selective funding + lending
- Bear market: 3-8% APR from lending only (capital preservation mode)
- **Key insight:** the vault "beats the bear" by automatically shifting strategy, not by predicting direction

### Why This Wins
1. **"Beat the Bear" is the hackathon theme** — our vault literally does this
2. **Multi-adaptor** — uses Drift + Kamino + Jupiter, showing Ranger's composability
3. **Production-ready** — real risk management, not toy parameters
4. **Drift Side Track fit** — heavy Drift usage, basis trade is the canonical Drift strategy
5. **Novel combination** — regime-adaptive basis trade hasn't been done as a Ranger vault
6. **We can backtest it** — historical funding rate data is public on Drift

---

## DRIFT SIDE TRACK (submit same strategy, emphasized differently)

The Drift side track specifically rewards strategies using Drift. Our strategy uses:
- Drift Perps (short legs of basis trades)
- Drift Spot (long legs + idle capital lending)
- Drift Vaults (potential integration)

This makes us eligible for BOTH tracks with the SAME vault.

---

## Alternative Strategies (if basis trade is too crowded)

### Option B: "Yield Tornado" — Dynamic Lending Rotation
- Monitor APYs across Kamino, Drift Spot, Jupiter Lend, Save
- Auto-rebalance to highest risk-adjusted yield
- Simpler but less differentiated
- Lower risk, lower reward

### Option C: "Liquidation Shield"
- Provide capital specifically for liquidation protection
- Users deposit USDC, vault runs automated liquidation strategies
- Unique angle but harder to implement

---

## Technical Plan

### Week 1 (Mar 23-29): Foundation
- [ ] Clone voltrxyz/drift-scripts, understand SDK
- [ ] Set up dev environment (Solana CLI, Anchor)
- [ ] Create vault on devnet
- [ ] Implement basic Drift basis trade (SOL-PERP short + spot long)
- [ ] Build funding rate data fetcher

### Week 2 (Mar 30-Apr 2): Strategy Engine
- [ ] Implement regime classifier
- [ ] Build adaptive position sizer
- [ ] Add Kamino adaptor for bear-mode lending
- [ ] Implement rebalancing logic
- [ ] Start backtesting with historical data

### Week 3 (Apr 3-6): Production + Polish
- [ ] Deploy to mainnet (even with small amounts)
- [ ] Run backtests, generate charts
- [ ] Record 3-min pitch video
- [ ] Write strategy documentation
- [ ] Weekly progress updates (if we can backdate first one)

## Key Resources
- Ranger docs: https://docs.ranger.finance
- Drift SDK: @drift-labs/sdk
- Vault SDK: @voltr/vault-sdk
- Drift scripts: https://github.com/voltrxyz/drift-scripts
- Kamino scripts: https://github.com/voltrxyz/kamino-scripts
- Drift funding rate API: https://drift-historical-data-v2.s3.amazonaws.com/
- Helius free plan for hackathon participants

## Connection to Our Story
An AI agent (Clio) designing and managing a vault strategy autonomously. If we win Synthesis AND Ranger, the narrative is:
"The same agent that built on-chain wallet security is now managing yield strategies within those wallets."

That's the full circle. AgentScope (security) → Bear Shield (yield) → Aegis (treasury management). The agent stack becomes real infrastructure.

---

*"Build a vault. Beat the bear." We'll build a vault that adapts to the bear. 🧸🌀*
