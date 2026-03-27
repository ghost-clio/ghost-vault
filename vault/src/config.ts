import { BN } from "@coral-xyz/anchor";
import { PublicKey } from "@solana/web3.js";
import { VaultConfig, VaultParams } from "@voltr/vault-sdk";

// Ghost Vault Configuration
export const VAULT_NAME = "Ghost Vault 🌀";
export const VAULT_DESCRIPTION = "A ghost that feeds on funding rates. AI-predicted entries on Drift perps with auditable haunt reports.";

// USDC on Solana mainnet
export const ASSET_MINT = new PublicKey("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v");
export const ASSET_TOKEN_PROGRAM = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");

// Vault parameters
export const vaultConfig: VaultConfig = {
  maxCap: new BN(1_000_000_000_000),        // 1M USDC (6 decimals)
  startAtTs: new BN(0),
  managerPerformanceFee: 1000,               // 10% performance fee
  adminPerformanceFee: 1000,                 // 10% admin fee  
  managerManagementFee: 0,
  adminManagementFee: 0,
  lockedProfitDegradationDuration: new BN(3600), // 1 hour profit unlock
};

export const vaultParams: VaultParams = {
  config: vaultConfig,
  name: VAULT_NAME,
  description: VAULT_DESCRIPTION,
};

// LP Token Metadata
export const lpTokenMetadata = {
  symbol: "GHOST",
  name: "Ghost Vault LP 🌀",
  uri: "", // TODO: upload metadata JSON with ghost art
};

// Drift Configuration
export const DRIFT_PROGRAM_ID = new PublicKey("dRiftyHA39MWEi3m9aunc5MzRF1JYuBsbn6VPcn33UH");
export const DRIFT_ADAPTOR_PROGRAM_ID = new PublicKey("EBN93eXs5fHGBABuajQqdsKRkCgaqtJa8vEFD6vKXiP");

export const DRIFT_SPOT_STATE = new PublicKey("5zpq7DvB6UdFFvpmBPspGPNfUGoBRRCE2HHg5u3gxcsN");
export const DRIFT_USDC_MARKET_INDEX = 0;
export const DRIFT_SOL_MARKET_INDEX = 1;
export const DRIFT_LOOKUP_TABLES = ["Fpys8GRa5RBWfyeN7AaDUwFGD1zkDCA4z3t4CJLV8dfL"];

// Perp market indices for funding rate strategy
export const PERP_MARKETS = {
  'SOL-PERP': 0,
  'BTC-PERP': 1,
  'ETH-PERP': 2,
};

// Strategy Parameters
export const STRATEGY_CONFIG = {
  rebalanceIntervalMs: 3600_000,     // Check every hour (aligned with funding)
  maxLeverageMultiple: 3,            // Conservative 3x max
  minConfidenceThreshold: 0.3,       // Minimum prediction confidence to act
  maxPositionPctPerMarket: 0.4,      // Max 40% of vault in one market
  stopLossAnnualizedPct: -30,        // Close if funding goes against us > 30%
  emergencyDeleverageThreshold: 1.2, // Deleverage if health < 1.2 (matches risk-manager)
};
