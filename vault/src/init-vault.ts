/**
 * Ghost Vault — Initialization Script
 * Creates the vault on Solana, sets up LP token metadata,
 * adds the Drift adaptor, and initializes strategies.
 */
import "dotenv/config";
import {
  Connection,
  Keypair,
  PublicKey,
  TransactionInstruction,
  AddressLookupTableProgram,
} from "@solana/web3.js";
import * as fs from "fs";
import { VoltrClient } from "@voltr/vault-sdk";
import {
  ASSET_MINT,
  ASSET_TOKEN_PROGRAM,
  DRIFT_ADAPTOR_PROGRAM_ID,
  DRIFT_LOOKUP_TABLES,
  DRIFT_SPOT_STATE,
  DRIFT_USDC_MARKET_INDEX,
  DRIFT_PROGRAM_ID,
  lpTokenMetadata,
  vaultParams,
} from "./config";
import { BN } from "@coral-xyz/anchor";

// Load keypairs
const adminKp = Keypair.fromSecretKey(
  Uint8Array.from(JSON.parse(fs.readFileSync(process.env.ADMIN_FILE_PATH!, "utf-8")))
);
const managerKp = Keypair.fromSecretKey(
  Uint8Array.from(JSON.parse(fs.readFileSync(process.env.MANAGER_FILE_PATH!, "utf-8")))
);

const connection = new Connection(process.env.HELIUS_RPC_URL!);
const vc = new VoltrClient(connection);

async function sendTx(
  ixs: TransactionInstruction[],
  signers: Keypair[],
  label: string
) {
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash();
  const { TransactionMessage, VersionedTransaction } = await import("@solana/web3.js");
  
  const messageV0 = new TransactionMessage({
    payerKey: adminKp.publicKey,
    recentBlockhash: blockhash,
    instructions: ixs,
  }).compileToV0Message();
  
  const tx = new VersionedTransaction(messageV0);
  tx.sign([adminKp, ...signers]);
  
  const sig = await connection.sendTransaction(tx, { skipPreflight: false });
  await connection.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, "confirmed");
  console.log(`  ✅ ${label}: ${sig}`);
  return sig;
}

async function main() {
  console.log("🌀 Ghost Vault — Initialization");
  console.log(`  Admin:   ${adminKp.publicKey.toBase58()}`);
  console.log(`  Manager: ${managerKp.publicKey.toBase58()}`);
  console.log(`  Asset:   USDC (${ASSET_MINT.toBase58()})`);
  console.log();

  // Step 1: Initialize vault
  const vaultKp = Keypair.generate();
  console.log(`  Vault:   ${vaultKp.publicKey.toBase58()}`);

  const initIx = await vc.createInitializeVaultIx(vaultParams, {
    vault: vaultKp.publicKey,
    vaultAssetMint: ASSET_MINT,
    admin: adminKp.publicKey,
    manager: managerKp.publicKey,
    payer: adminKp.publicKey,
  });

  await sendTx([initIx], [vaultKp], "Vault initialized");

  // Step 2: Set LP token metadata
  const metadataIx = await vc.createSetTokenMetadataIx(lpTokenMetadata, {
    vault: vaultKp.publicKey,
    admin: adminKp.publicKey,
    payer: adminKp.publicKey,
  });

  await sendTx([metadataIx], [], "LP token metadata set");

  // Step 3: Add Drift adaptor
  const addAdaptorIx = await vc.createAddAdaptorIx({
    vault: vaultKp.publicKey,
    admin: adminKp.publicKey,
    adaptorProgram: DRIFT_ADAPTOR_PROGRAM_ID,
    payer: adminKp.publicKey,
  });

  await sendTx([addAdaptorIx], [], "Drift adaptor added");

  // Step 4: Create Address Lookup Table
  const [createLutIx, lutAddress] = AddressLookupTableProgram.createLookupTable({
    authority: adminKp.publicKey,
    payer: adminKp.publicKey,
    recentSlot: await connection.getSlot(),
  });

  await sendTx([createLutIx], [], "LUT created");
  console.log(`  LUT:     ${lutAddress.toBase58()}`);

  // Output config
  console.log("\n🌀 SAVE THESE VALUES:");
  console.log(`VAULT_ADDRESS=${vaultKp.publicKey.toBase58()}`);
  console.log(`LUT_ADDRESS=${lutAddress.toBase58()}`);
  console.log("\nUpdate these in your .env file.");
  console.log("\nNext steps:");
  console.log("  1. Run: pnpm run add-drift");
  console.log("  2. Fund the vault with USDC");
  console.log("  3. Run: pnpm run run-strategy");
}

main().catch(console.error);
