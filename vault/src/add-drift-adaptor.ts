/**
 * Ghost Vault — Add Drift Adaptor
 * 
 * After vault init, this script:
 * 1. Initializes the Drift earn strategy (USDC lending)
 * 2. Sets up the vault's Drift user account via the adaptor
 * 3. Extends the Address Lookup Table with required accounts
 * 
 * Based on voltrxyz/drift-scripts reference implementation.
 */
import "dotenv/config";
import {
  Connection,
  Keypair,
  PublicKey,
  SYSVAR_RENT_PUBKEY,
  TransactionInstruction,
  TransactionMessage,
  VersionedTransaction,
  AddressLookupTableProgram,
} from "@solana/web3.js";
import {
  createAssociatedTokenAccountIdempotentInstruction,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import * as fs from "fs";
import { BN } from "@coral-xyz/anchor";
import { VoltrClient } from "@voltr/vault-sdk";

// Import config — switch between mainnet/devnet via env
const useDevnet = process.env.USE_DEVNET === "true";

// We dynamically import config based on network
async function loadConfig() {
  if (useDevnet) {
    return await import("./config-devnet");
  }
  return await import("./config");
}

// Drift constants (same across networks)
const DRIFT_PROGRAM_ID = new PublicKey("dRiftyHA39MWEi3m9aunc5MzRF1JYuBsbn6VPcn33UH");
const DRIFT_ADAPTOR_PROGRAM_ID = new PublicKey("EBN93eXs5fHGBABuajQqdsKRkCgaqtJa8vEFD6vKXiP");
const DRIFT_SUB_ACCOUNT_ID = new BN(0);

// Discriminators from Voltr Drift adaptor
const DISCRIMINATOR = {
  INITIALIZE_EARN: [152, 254, 77, 125, 32, 244, 220, 149],
  DEPOSIT_EARN: [22, 219, 117, 134, 59, 142, 142, 178],
  WITHDRAW_EARN: [70, 218, 208, 97, 147, 24, 19, 169],
};

async function main() {
  const config = await loadConfig();

  console.log("🌀 Ghost Vault — Add Drift Adaptor");
  console.log(`  Network: ${useDevnet ? "DEVNET" : "MAINNET"}`);

  // Load keypairs
  if (!process.env.MANAGER_FILE_PATH) {
    throw new Error("MANAGER_FILE_PATH not set in .env");
  }
  const managerKp = Keypair.fromSecretKey(
    Uint8Array.from(JSON.parse(fs.readFileSync(process.env.MANAGER_FILE_PATH!, "utf-8")))
  );

  const adminKp = process.env.ADMIN_FILE_PATH
    ? Keypair.fromSecretKey(
        Uint8Array.from(JSON.parse(fs.readFileSync(process.env.ADMIN_FILE_PATH!, "utf-8")))
      )
    : managerKp; // Admin defaults to manager if not separate

  if (!process.env.VAULT_ADDRESS) {
    throw new Error("VAULT_ADDRESS not set in .env — run init-vault first");
  }

  const connection = new Connection(process.env.HELIUS_RPC_URL!);
  const vc = new VoltrClient(connection);
  const vault = new PublicKey(process.env.VAULT_ADDRESS!);
  const vaultAssetMint = config.ASSET_MINT;
  const vaultAssetTokenProgram = config.ASSET_TOKEN_PROGRAM;
  const driftSpotState = useDevnet
    ? new PublicKey("FExhvPycCCwYnZGeDsVtLhpEQ3yEkVY2k1HuPyfLj6uS")
    : new PublicKey("5zpq7DvB6UdFFvpmBPspGPNfUGoBRRCE2HHg5u3gxcsN");

  const marketIndex = config.DRIFT_USDC_MARKET_INDEX; // 0 = USDC spot

  console.log(`  Vault:   ${vault.toBase58()}`);
  console.log(`  Manager: ${managerKp.publicKey.toBase58()}`);
  console.log(`  Market:  USDC (index ${marketIndex})`);

  // Derive PDAs
  const [spotMarketVault] = PublicKey.findProgramAddressSync(
    [
      Buffer.from("spot_market_vault"),
      new BN(marketIndex).toArrayLike(Buffer, "le", 2),
    ],
    DRIFT_PROGRAM_ID
  );

  const [spotMarket] = PublicKey.findProgramAddressSync(
    [
      Buffer.from("spot_market"),
      new BN(marketIndex).toArrayLike(Buffer, "le", 2),
    ],
    DRIFT_PROGRAM_ID
  );

  const { vaultStrategyAuth } = vc.findVaultStrategyAddresses(vault, spotMarketVault);

  const [userStats] = PublicKey.findProgramAddressSync(
    [Buffer.from("user_stats"), vaultStrategyAuth.toBuffer()],
    DRIFT_PROGRAM_ID
  );

  const [user] = PublicKey.findProgramAddressSync(
    [
      Buffer.from("user"),
      vaultStrategyAuth.toBuffer(),
      DRIFT_SUB_ACCOUNT_ID.toArrayLike(Buffer, "le", 2),
    ],
    DRIFT_PROGRAM_ID
  );

  console.log(`  Strategy Auth: ${vaultStrategyAuth.toBase58()}`);
  console.log(`  Spot Market Vault: ${spotMarketVault.toBase58()}`);
  console.log(`  User: ${user.toBase58()}`);

  // Build transaction instructions
  const txIxs: TransactionInstruction[] = [];

  // Setup token account for vault strategy auth
  const vaultStrategyAssetAta = getAssociatedTokenAddressSync(
    vaultAssetMint,
    vaultStrategyAuth,
    true,
    vaultAssetTokenProgram
  );

  const ataInfo = await connection.getAccountInfo(vaultStrategyAssetAta);
  if (!ataInfo) {
    txIxs.push(
      createAssociatedTokenAccountIdempotentInstruction(
        managerKp.publicKey,
        vaultStrategyAssetAta,
        vaultStrategyAuth,
        vaultAssetMint,
        vaultAssetTokenProgram
      )
    );
    console.log("  Creating strategy ATA...");
  }

  // Initialize Drift earn strategy via Voltr
  const initStrategyIx = await vc.createInitializeStrategyIx(
    {
      instructionDiscriminator: Buffer.from(DISCRIMINATOR.INITIALIZE_EARN),
    },
    {
      payer: managerKp.publicKey,
      vault,
      manager: managerKp.publicKey,
      strategy: spotMarketVault,
      remainingAccounts: [
        { pubkey: DRIFT_PROGRAM_ID, isSigner: false, isWritable: false },
        { pubkey: userStats, isSigner: false, isWritable: true },
        { pubkey: user, isSigner: false, isWritable: true },
        { pubkey: spotMarket, isSigner: false, isWritable: false },
        { pubkey: driftSpotState, isSigner: false, isWritable: true },
        { pubkey: SYSVAR_RENT_PUBKEY, isSigner: false, isWritable: false },
      ],
      adaptorProgram: DRIFT_ADAPTOR_PROGRAM_ID,
    }
  );

  txIxs.push(initStrategyIx);

  // Send transaction
  console.log("\n  Sending initialize strategy transaction...");
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash();
  const messageV0 = new TransactionMessage({
    payerKey: managerKp.publicKey,
    recentBlockhash: blockhash,
    instructions: txIxs,
  }).compileToV0Message();

  const tx = new VersionedTransaction(messageV0);
  tx.sign([managerKp]);

  const sig = await connection.sendTransaction(tx, { skipPreflight: false });
  await connection.confirmTransaction(
    { signature: sig, blockhash, lastValidBlockHeight },
    "confirmed"
  );
  console.log(`  ✅ Drift strategy initialized: ${sig}`);

  // Extend LUT if configured
  if (process.env.LUT_ADDRESS) {
    console.log("\n  Extending Address Lookup Table...");
    const lutPk = new PublicKey(process.env.LUT_ADDRESS);
    const lutData = await connection.getAddressLookupTable(lutPk);
    const existingAddrs = new Set(
      lutData.value?.state.addresses.map((a) => a.toBase58()) ?? []
    );

    const newAddrs = [
      ...initStrategyIx.keys.map((k) => k.pubkey),
      vaultStrategyAssetAta,
    ]
      .map((pk) => pk)
      .filter((pk) => !existingAddrs.has(pk.toBase58()));

    if (newAddrs.length > 0) {
      const extendIx = AddressLookupTableProgram.extendLookupTable({
        lookupTable: lutPk,
        authority: adminKp.publicKey,
        addresses: newAddrs,
        payer: adminKp.publicKey,
      });

      const { blockhash: bh2, lastValidBlockHeight: lvbh2 } = await connection.getLatestBlockhash();
      const lutMsg = new TransactionMessage({
        payerKey: adminKp.publicKey,
        recentBlockhash: bh2,
        instructions: [extendIx],
      }).compileToV0Message();
      const lutTx = new VersionedTransaction(lutMsg);
      lutTx.sign([adminKp]);

      const lutSig = await connection.sendTransaction(lutTx);
      await connection.confirmTransaction(
        { signature: lutSig, blockhash: bh2, lastValidBlockHeight: lvbh2 },
        "confirmed"
      );
      console.log(`  ✅ LUT extended with ${newAddrs.length} addresses: ${lutSig}`);
    } else {
      console.log("  LUT already contains all needed addresses.");
    }
  }

  console.log("\n🌀 Drift adaptor setup complete!");
  console.log("  Next: Fund vault with USDC, then run pnpm run run-strategy");
}

main().catch(console.error);
