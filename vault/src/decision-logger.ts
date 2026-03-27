/**
 * Ghost Vault — Decision Trace Logger
 *
 * Every trade decision (enter, exit, hold) is appended to decisions.jsonl
 * with full context: timestamp, market, signals, LLM reasoning, action taken.
 */

import * as fs from "fs";
import * as path from "path";
import { LLMDecision } from "./llm-reasoner";

const LOG_FILE = process.env.DECISIONS_LOG || path.resolve(__dirname, "../decisions.jsonl");

export interface DecisionRecord {
  timestamp: string;
  cycle: number;
  market: string;
  signals: {
    currentRate: number;
    predictedRate: number;
    modelSignal: string;
    modelConfidence: number;
    zScore: number;
  };
  oracleAction: string;
  oracleSide: string;
  llmDecision: LLMDecision;
  actionTaken: string; // what actually happened after risk checks
  riskOverride: boolean; // true if risk management overrode the decision
  riskReason?: string;
  vaultEquityUsd: number;
  positionCount: number;
}

export function logDecision(record: DecisionRecord): void {
  try {
    const line = JSON.stringify(record) + "\n";
    fs.appendFileSync(LOG_FILE, line);
  } catch (e) {
    console.warn(`  ⚠️ Could not write decision log: ${e}`);
  }
}
