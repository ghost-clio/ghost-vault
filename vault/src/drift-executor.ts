/**
 * Ghost Vault — Drift Executor
 * 
 * Handles the actual Drift SDK calls to:
 * 1. Deposit USDC into Drift lending (base yield)
 * 2. Open/close perp positions (funding rate capture)
 * 3. Monitor position health and emergency deleverage
 * 
 * This is the muscle. The oracle is the brain.
 */
import "dotenv/config";
import {
  Connection,
  Keypair,
  PublicKey,
  TransactionInstruction,
  TransactionMessage,
  VersionedTransaction,
} from "@solana/web3.js";
import { BN } from "@coral-xyz/anchor";
import { VoltrClient } from "@voltr/vault-sdk";
import { STRATEGY_CONFIG, PERP_MARKETS } from "./config";

// Drift SDK types — imported dynamically to avoid version conflicts
let DriftClient: any;
let Wallet: any;
let PositionDirection: any;
let MarketType: any;
let getMarketOrderParams: any;

const DRIFT_PROGRAM_ID = new PublicKey("dRiftyHA39MWEi3m9aunc5MzRF1JYuBsbn6VPcn33UH");
const DRIFT_ADAPTOR_PROGRAM_ID = new PublicKey("EBN93eXs5fHGBABuajQqdsKRkCgaqtJa8vEFD6vKXiP");
const USDC_DECIMALS = 6;

interface Position {
  market: string;
  marketIndex: number;
  side: "long" | "short";
  sizeUsd: number;
  entryFundingRate: number;
  openedAt: number;
}

export class DriftExecutor {
  private connection: Connection;
  private driftClient: any = null;
  private managerKp: Keypair;
  private vault: PublicKey;
  private vc: VoltrClient;
  private positions: Map<string, Position> = new Map();
  private isInitialized = false;

  constructor(
    connection: Connection,
    managerKp: Keypair,
    vaultAddress: string,
  ) {
    this.connection = connection;
    this.managerKp = managerKp;
    this.vault = new PublicKey(vaultAddress);
    this.vc = new VoltrClient(connection);
  }

  async initialize(): Promise<void> {
    if (this.isInitialized) return;

    console.log("🌀 Initializing Drift executor...");
    
    // Dynamic import to avoid @solana/web3.js version conflicts
    const driftSdk = await import("@drift-labs/sdk");
    DriftClient = driftSdk.DriftClient;
    Wallet = driftSdk.Wallet;
    PositionDirection = driftSdk.PositionDirection;
    MarketType = driftSdk.MarketType;
    getMarketOrderParams = driftSdk.getMarketOrderParams;

    this.driftClient = new DriftClient({
      connection: this.connection as any, // Cast to avoid version mismatch
      wallet: new Wallet(this.managerKp as any),
      env: process.env.USE_DEVNET === "true" ? "devnet" : "mainnet-beta",
    });

    await this.driftClient.subscribe();
    this.isInitialized = true;
    console.log("  ✅ Drift client subscribed");
  }

  async shutdown(): Promise<void> {
    if (this.driftClient) {
      await this.driftClient.unsubscribe();
      this.driftClient = null;
      this.isInitialized = false;
    }
  }

  /**
   * Deposit USDC from vault into Drift lending (earn base yield)
   */
  async depositToLending(amountUsdc: number): Promise<string | null> {
    if (!this.driftClient) throw new Error("Not initialized");

    const amountBN = new BN(Math.floor(amountUsdc * 10 ** USDC_DECIMALS));
    console.log(`  Depositing ${amountUsdc} USDC to Drift lending...`);

    try {
      // Use Voltr SDK to deposit via the adaptor
      // This routes vault USDC → Drift spot market vault
      const spotMarketVault = this.deriveSpotMarketVault(0); // USDC = index 0
      const { vaultStrategyAuth } = this.vc.findVaultStrategyAddresses(
        this.vault,
        spotMarketVault
      );

      const [userStats] = PublicKey.findProgramAddressSync(
        [Buffer.from("user_stats"), vaultStrategyAuth.toBuffer()],
        DRIFT_PROGRAM_ID
      );
      const [user] = PublicKey.findProgramAddressSync(
        [
          Buffer.from("user"),
          vaultStrategyAuth.toBuffer(),
          new BN(0).toArrayLike(Buffer, "le", 2),
        ],
        DRIFT_PROGRAM_ID
      );

      // Get remaining accounts from Drift client
      const userAccounts = await this.driftClient.getUserAccountsForAuthority(
        vaultStrategyAuth
      );

      const remainingAccounts = [
        { pubkey: spotMarketVault, isSigner: false, isWritable: true },
        { pubkey: DRIFT_PROGRAM_ID, isSigner: false, isWritable: false },
        { pubkey: userStats, isSigner: false, isWritable: true },
        { pubkey: user, isSigner: false, isWritable: true },
        { pubkey: new PublicKey("5zpq7DvB6UdFFvpmBPspGPNfUGoBRRCE2HHg5u3gxcsN"), isSigner: false, isWritable: false },
        ...this.driftClient.getRemainingAccounts({
          userAccounts,
          useMarketLastSlotCache: false,
          writableSpotMarketIndexes: [0],
        }),
      ];

      const DEPOSIT_EARN_DISC = [22, 219, 117, 134, 59, 142, 142, 178];
      const depositIx = await this.vc.createDepositStrategyIx(
        {
          instructionDiscriminator: Buffer.from(DEPOSIT_EARN_DISC),
          depositAmount: amountBN,
          additionalArgs: Buffer.from(new BN(0).toArrayLike(Buffer, "le", 2)),
        },
        {
          manager: this.managerKp.publicKey,
          vault: this.vault,
          vaultAssetMint: new PublicKey("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"),
          assetTokenProgram: new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"),
          strategy: spotMarketVault,
          remainingAccounts,
          adaptorProgram: DRIFT_ADAPTOR_PROGRAM_ID,
        }
      );

      const sig = await this.sendTx([depositIx], "Deposit to Drift lending");
      return sig;
    } catch (e) {
      console.error(`  ❌ Deposit failed: ${e}`);
      return null;
    }
  }

  /**
   * Open a perp position to capture funding rate
   * 
   * When funding is positive (longs pay shorts), we go SHORT to collect.
   * When funding is negative (shorts pay longs), we go LONG to collect.
   */
  async openPerpPosition(
    market: string,
    side: "long" | "short",
    sizeUsd: number,
    currentFundingRate: number,
  ): Promise<string | null> {
    if (!this.driftClient) throw new Error("Not initialized");

    const marketIndex = PERP_MARKETS[market as keyof typeof PERP_MARKETS];
    if (marketIndex === undefined) {
      console.error(`  Unknown market: ${market}`);
      return null;
    }

    const direction = side === "long" ? PositionDirection.LONG : PositionDirection.SHORT;
    const baseAmount = new BN(Math.floor(sizeUsd * 10 ** USDC_DECIMALS)); // quote amount

    console.log(`  Opening ${side.toUpperCase()} ${market}: $${sizeUsd} (funding: ${currentFundingRate.toFixed(2)}%)`);

    try {
      // Place market order on Drift perp
      const orderParams = getMarketOrderParams({
        marketIndex,
        direction,
        baseAssetAmount: baseAmount,
        marketType: MarketType.PERP,
      });

      const txSig = await this.driftClient.placePerpOrder(orderParams);
      console.log(`  ✅ Perp order placed: ${txSig}`);

      // Track position
      this.positions.set(market, {
        market,
        marketIndex,
        side,
        sizeUsd,
        entryFundingRate: currentFundingRate,
        openedAt: Date.now(),
      });

      return txSig;
    } catch (e) {
      console.error(`  ❌ Perp order failed: ${e}`);
      return null;
    }
  }

  /**
   * Close an existing perp position
   */
  async closePerpPosition(market: string): Promise<string | null> {
    if (!this.driftClient) throw new Error("Not initialized");

    const position = this.positions.get(market);
    if (!position) {
      console.log(`  No tracked position for ${market}`);
      return null;
    }

    const marketIndex = position.marketIndex;
    const closeDirection = position.side === "long" ? PositionDirection.SHORT : PositionDirection.LONG;

    console.log(`  Closing ${position.side} ${market} ($${position.sizeUsd})...`);

    try {
      const orderParams = getMarketOrderParams({
        marketIndex,
        direction: closeDirection,
        baseAssetAmount: new BN(Math.floor(position.sizeUsd * 10 ** USDC_DECIMALS)),
        marketType: MarketType.PERP,
        reduceOnly: true,
      });

      const txSig = await this.driftClient.placePerpOrder(orderParams);
      console.log(`  ✅ Position closed: ${txSig}`);

      this.positions.delete(market);
      return txSig;
    } catch (e) {
      console.error(`  ❌ Close failed: ${e}`);
      return null;
    }
  }

  /**
   * Check account health and emergency deleverage if needed
   */
  async checkHealth(): Promise<{ healthy: boolean; marginRatio: number }> {
    if (!this.driftClient) throw new Error("Not initialized");

    try {
      const user = this.driftClient.getUser();
      const totalCollateral = user.getTotalCollateral();
      const marginReq = user.getMaintenanceMarginRequirement();

      const marginRatio = marginReq.gt(new BN(0))
        ? totalCollateral.toNumber() / marginReq.toNumber()
        : Infinity;

      const healthy = marginRatio > STRATEGY_CONFIG.emergencyDeleverageThreshold;

      if (!healthy) {
        console.warn(`  ⚠️ HEALTH WARNING: margin ratio ${marginRatio.toFixed(3)} below threshold ${STRATEGY_CONFIG.emergencyDeleverageThreshold}`);
        await this.emergencyDeleverage();
      }

      return { healthy, marginRatio };
    } catch (e) {
      console.error(`  ❌ Health check failed: ${e}`);
      return { healthy: false, marginRatio: 0 };
    }
  }

  /**
   * Emergency close all positions
   */
  async emergencyDeleverage(): Promise<void> {
    console.warn("  🚨 EMERGENCY DELEVERAGE — closing all positions");

    for (const [market] of this.positions) {
      await this.closePerpPosition(market);
    }
  }

  /**
   * Get current positions summary
   */
  getPositions(): Position[] {
    return Array.from(this.positions.values());
  }

  /**
   * Get P&L estimate for a position based on funding collected
   */
  estimateFundingPnl(market: string, currentRate: number, hoursHeld: number): number {
    const pos = this.positions.get(market);
    if (!pos) return 0;

    // Funding collected = position size × hourly rate × hours
    // If we're short and rate is positive, we collect
    // If we're long and rate is negative, we collect
    const hourlyRate = currentRate / (365 * 24 * 100); // annualized % → hourly decimal
    const collected = pos.side === "short"
      ? pos.sizeUsd * hourlyRate * hoursHeld
      : pos.sizeUsd * (-hourlyRate) * hoursHeld;

    return collected;
  }

  // Helper: derive spot market vault PDA
  private deriveSpotMarketVault(marketIndex: number): PublicKey {
    const [pda] = PublicKey.findProgramAddressSync(
      [
        Buffer.from("spot_market_vault"),
        new BN(marketIndex).toArrayLike(Buffer, "le", 2),
      ],
      DRIFT_PROGRAM_ID
    );
    return pda;
  }

  // Helper: send and confirm transaction
  private async sendTx(ixs: TransactionInstruction[], label: string): Promise<string> {
    const { blockhash, lastValidBlockHeight } = await this.connection.getLatestBlockhash();
    const messageV0 = new TransactionMessage({
      payerKey: this.managerKp.publicKey,
      recentBlockhash: blockhash,
      instructions: ixs,
    }).compileToV0Message();

    const tx = new VersionedTransaction(messageV0);
    tx.sign([this.managerKp]);

    const sig = await this.connection.sendTransaction(tx, { skipPreflight: false });
    await this.connection.confirmTransaction(
      { signature: sig, blockhash, lastValidBlockHeight },
      "confirmed"
    );
    console.log(`  ✅ ${label}: ${sig}`);
    return sig;
  }
}
