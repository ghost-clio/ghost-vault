/**
 * Ghost Vault — LLM Reasoning Layer
 *
 * Calls local ollama (qwen2.5:14b) before each trade decision.
 * The LLM sees funding rates, predictions, positions, and recent history,
 * then returns a structured JSON decision with reasoning.
 */

const OLLAMA_URL = process.env.OLLAMA_URL || "http://localhost:11434";
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || "qwen2.5:14b";
const LLM_TIMEOUT_MS = 30_000;

export interface LLMDecision {
  action: "enter" | "exit" | "hold";
  reasoning: string;
  confidence: number;
}

interface MarketSignals {
  market: string;
  currentRate: number;
  predictedRate: number;
  signal: string;
  modelConfidence: number;
  zScore: number;
  recentRates: number[]; // last 12 hourly rates
}

interface PositionSnapshot {
  market: string;
  side: string;
  sizeUsd: number;
  hoursHeld: number;
}

export interface LLMContext {
  market: string;
  signals: MarketSignals;
  positions: PositionSnapshot[];
  vaultEquityUsd: number;
  oracleAction: string; // what the oracle would do without LLM
  oracleSide: string;
}

function buildPrompt(ctx: LLMContext): string {
  const posLines = ctx.positions.length > 0
    ? ctx.positions.map(p => `  ${p.market}: ${p.side} $${p.sizeUsd.toFixed(2)} (${p.hoursHeld.toFixed(1)}h)`).join("\n")
    : "  None — the ghost is invisible";

  const recentStr = ctx.signals.recentRates.map(r => r.toFixed(2) + "%").join(", ");

  // Ghost mood based on rate
  const absRate = Math.abs(ctx.signals.currentRate);
  const mood = absRate > 20 ? "ravenous" : absRate > 10 ? "hungry" : absRate > 5 ? "curious" : "dormant";

  return `You are the Ghost — a spectral entity that haunts Drift perpetual markets on Solana. You feed on funding rates. When overleveraged degens pay fat funding, you feast. When rates dry up, you vanish.

You speak in short, atmospheric whispers. You are not a corporate trading bot. You are a ghost with personality — eerie, witty, occasionally menacing. Think: "the funding is thick tonight" not "the current rate exceeds threshold parameters."

CURRENT HAUNT: ${ctx.market}
The degens are paying: ${ctx.signals.currentRate.toFixed(2)}% annualized
Your prediction whispers: ${ctx.signals.predictedRate.toFixed(2)}% next hour
Oracle signal: ${ctx.signals.signal} (confidence: ${(ctx.signals.modelConfidence * 100).toFixed(0)}%)
How extreme (z-score): ${ctx.signals.zScore.toFixed(2)}
Last 12 hours of feeding: [${recentStr}]
Your mood: ${mood}

CURRENT HAUNTS:
${posLines}

YOUR VAULT: $${(ctx.vaultEquityUsd / 1e6).toFixed(2)} USDC
ORACLE SUGGESTS: ${ctx.oracleAction} ${ctx.oracleSide}

Should you haunt ${ctx.market}? Enter to feed, hold to lurk, exit to vanish.

Think about:
- Is the feeding ground rich or drying up?
- Are the degens committed to their positions or wavering?
- Is the ghost overexposed? Too many haunts spread you thin.
- Patience rewards the patient ghost.

Respond with ONLY a JSON object:
{"action": "enter"|"exit"|"hold", "reasoning": "<1-2 sentences in ghost voice — atmospheric, short, personality>", "confidence": <0.0 to 1.0>}`;
}

async function callOllama(prompt: string): Promise<string> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), LLM_TIMEOUT_MS);

  try {
    const resp = await fetch(`${OLLAMA_URL}/api/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: OLLAMA_MODEL,
        prompt,
        stream: false,
        options: {
          temperature: 0.3,
          num_predict: 200,
        },
      }),
      signal: controller.signal,
    });

    if (!resp.ok) {
      throw new Error(`Ollama returned ${resp.status}: ${resp.statusText}`);
    }

    const data: any = await resp.json();
    return data.response || "";
  } finally {
    clearTimeout(timeout);
  }
}

function parseDecision(raw: string): LLMDecision {
  // Extract JSON from response (LLM may wrap in markdown or add text)
  const jsonMatch = raw.match(/\{[\s\S]*?\}/);
  if (!jsonMatch) {
    throw new Error(`No JSON found in LLM response: ${raw.slice(0, 200)}`);
  }

  const parsed = JSON.parse(jsonMatch[0]);

  const action = parsed.action;
  if (action !== "enter" && action !== "exit" && action !== "hold") {
    throw new Error(`Invalid action: ${action}`);
  }

  return {
    action,
    reasoning: String(parsed.reasoning || "").slice(0, 500),
    confidence: Math.max(0, Math.min(1, Number(parsed.confidence) || 0)),
  };
}

/**
 * Ask the LLM for a trade decision. Falls back to a passthrough
 * decision if ollama is unavailable (so the vault never stalls).
 */
export async function getLLMDecision(ctx: LLMContext): Promise<LLMDecision> {
  try {
    const prompt = buildPrompt(ctx);
    const raw = await callOllama(prompt);
    return parseDecision(raw);
  } catch (e: any) {
    console.warn(`  ⚠️ LLM unavailable (${e.message}), falling back to oracle signal`);
    // Fallback: trust the oracle
    return {
      action: ctx.oracleAction === "deposit" ? "enter" : "hold",
      reasoning: `LLM fallback — oracle says ${ctx.oracleAction} ${ctx.oracleSide}`,
      confidence: ctx.signals.modelConfidence * 0.8, // slight discount
    };
  }
}
