/**
 * Ghost Vault — Devnet Configuration
 * 
 * Drift devnet uses the same program ID but different state/oracle addresses.
 * USDC mint is the devnet faucet USDC.
 */
import { BN } from "@coral-xyz/anchor";
import { PublicKey } from "@solana/web3.js";
import { VaultConfig, VaultParams } from "@voltr/vault-sdk";

// Ghost Vault Configuration
export const VAULT_NAME = "Ghost Vault (Devnet)";
export const VAULT_DESCRIPTION = "AI-driven funding rate prediction vault — devnet testing.";

// USDC on Solana devnet (Drift devnet USDC)
export const ASSET_MINT = new PublicKey("8zGuJQqwhZafTah7Uc7Z4tXRMkWZ4FVYCbCQ16gLPiN3");
export const ASSET_TOKEN_PROGRAM = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");

// Vault parameters (same as mainnet)
export const vaultConfig: VaultConfig = {
  maxCap: new BN(1_000_000_000_000),        // 1M USDC (6 decimals)
  startAtTs: new BN(0),
  managerPerformanceFee: 1000,               // 10% performance fee
  adminPerformanceFee: 1000,                 // 10% admin fee
  managerManagementFee: 0,
  adminManagementFee: 0,
  lockedProfitDegradationDuration: new BN(3600),
};

export const vaultParams: VaultParams = {
  config: vaultConfig,
  name: VAULT_NAME,
  description: VAULT_DESCRIPTION,
};

// LP Token Metadata
export const lpTokenMetadata = {
  symbol: "ghVLT",
  name: "Ghost Vault LP (Devnet)",
  uri: "",
};

// Drift Configuration — same program IDs work on devnet
export const DRIFT_PROGRAM_ID = new PublicKey("dRiftyHA39MWEi3m9aunc5MzRF1JYuBsbn6VPcn33UH");
export const DRIFT_ADAPTOR_PROGRAM_ID = new PublicKey("EBN93eXs5fHGBABuajQqdsKRkCgaqtJa8vEFD6vKXiP");

// Drift devnet state
export const DRIFT_SPOT_STATE = new PublicKey("FExhvPycCCwYnZGeDsVtLhpEQ3yEkVY2k1HuPyfLj6uS");
export const DRIFT_USDC_MARKET_INDEX = 0;
export const DRIFT_SOL_MARKET_INDEX = 1;
export const DRIFT_LOOKUP_TABLES: string[] = [];

// Perp market indices (same on devnet)
export const PERP_MARKETS = {
  'SOL-PERP': 0,
  'BTC-PERP': 1,
  'ETH-PERP': 2,
};

// Strategy Parameters
export const STRATEGY_CONFIG = {
  rebalanceIntervalMs: 3600_000,
  maxLeverageMultiple: 3,
  minConfidenceThreshold: 0.3,
  maxPositionPctPerMarket: 0.4,
  stopLossAnnualizedPct: -30,
  emergencyDeleverageThreshold: 1.1,
};

// Network flag
export const IS_DEVNET = true;
