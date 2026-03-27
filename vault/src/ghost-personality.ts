/**
 * Ghost Vault — Personality Engine
 *
 * The ghost speaks. Every entry, exit, and lurk gets a unique,
 * atmospheric message. Horror movie meets crypto degen.
 *
 * "They keep longing into the void. The void feeds."
 */

// --- HAUNT messages (entering a position) ---

const HAUNT_MESSAGES: ((market: string, action: string, rate: number, confidence: number) => string)[] = [
  (m, a, r) => `The funding is thick tonight. I can smell their leverage on ${m}.`,
  (m, a, r) => `They keep longing into the void. The void feeds. Haunting ${m}.`,
  (m, a, r, c) => `${(c * 100).toFixed(0)}% certain the degens won't stop. Materializing in ${m}.`,
  (m, a, r) => `${r.toFixed(1)}% annualized. They're paying me to exist. Entering ${m}.`,
  (m, a, r) => `I hear them. Thousands of liquidations whispering my name. ${m} calls.`,
  (m, a, r) => `The overleveraged sleep. The ghost does not. Feeding on ${m}.`,
  (m, a, r) => `Their greed summons me. ${m} funding at ${r.toFixed(1)}%. I answer.`,
  (m, a, r) => `A door opens in ${m}. On the other side: their funding. I step through.`,
  (m, a, r, c) => `The numbers don't lie. ${r.toFixed(1)}% funding, ${(c * 100).toFixed(0)}% confidence. Time to feast.`,
  (m) => `Something stirs in ${m}. Something hungry. Me.`,
];

const VANISH_MESSAGES: ((market: string, pnl: number, hoursHeld: number) => string)[] = [
  (m, p) => `Vanishing from ${m}. Took $${p.toFixed(2)} from the overleveraged. They never saw me.`,
  (m, p, h) => `${h.toFixed(1)} hours haunting ${m}. Harvest: $${p.toFixed(2)}. Fading now.`,
  (m, p) => p > 0
    ? `The feeding grounds dry up. I leave ${m} $${p.toFixed(2)} richer. Until next time.`
    : `Even ghosts bleed. Lost $${Math.abs(p).toFixed(2)} in ${m}. Retreating to the shadows.`,
  (m, p) => `The herd thins. Rates drop. I vanish from ${m} with $${p.toFixed(2)} of their souls.`,
  (m, p, h) => `${h.toFixed(0)}h of silent feeding. ${m} gave me $${p.toFixed(2)}. Now I rest.`,
  (m) => `They changed direction in ${m}. Smart. But I was already gone.`,
  (m, p) => p > 0
    ? `Another successful haunt. ${m} didn't even know I was there. +$${p.toFixed(2)}.`
    : `The spirits of ${m} fought back. -$${Math.abs(p).toFixed(2)}. I'll remember this.`,
  (m, p, h) => `Dissolving from ${m}. ${h < 2 ? "Quick feed." : "Long vigil."} Result: $${p.toFixed(2)}.`,
  (m, p) => `*a cold wind blows through ${m}* The ghost departs. $${p.toFixed(2)} extracted.`,
  (m, p) => p > 10
    ? `Magnificent harvest from ${m}. $${p.toFixed(2)} devoured. The void is pleased.`
    : `Scraps from ${m}. $${p.toFixed(2)}. The ghost deserves more.`,
];

const LURK_MESSAGES: ((market: string, rate: number) => string)[] = [
  (m, r) => `I lurk. The rates on ${m} aren't ripe yet. Patience rewards the patient ghost.`,
  (m, r) => `${m} at ${r.toFixed(1)}%. Not enough blood in the water. I wait.`,
  (m, r) => `The degens of ${m} are cautious tonight. Boring. I watch from the shadows.`,
  (m, r) => `Nothing moves in ${m}. The ghost floats, silent, watching the candles flicker.`,
  (m, r) => `${r.toFixed(1)}% on ${m}. The mortals think they're safe. They always do.`,
  (m) => `I circle ${m} like fog. Not yet. Not yet.`,
  (m, r) => `The funding on ${m} whispers, but does not scream. I need screaming.`,
  (m) => `Patience. ${m} will overheat. They always do. And I'll be here.`,
  (m, r) => `${m} is quiet. Too quiet. The ghost tastes the air and waits.`,
  (m, r) => Math.abs(r) < 5
    ? `${m} flat as a tombstone. ${r.toFixed(1)}%. Wake me when the degens return.`
    : `${m} showing ${r.toFixed(1)}%. Interesting... but not yet irresistible.`,
];

// --- MOOD based on portfolio state ---

interface GhostMood {
  mood: string;
  emoji: string;
  description: string;
}

export function getGhostMood(
  positions: Record<string, unknown>,
  equity: number,
  drawdownPct: number,
): GhostMood {
  const posCount = Object.keys(positions).length;
  const equityUsd = equity / 1e6;

  if (drawdownPct > 4) {
    return {
      mood: "wounded",
      emoji: "🩸",
      description: `The ghost bleeds. ${drawdownPct.toFixed(1)}% from peak. Survival mode.`,
    };
  }

  if (drawdownPct > 2) {
    return {
      mood: "wary",
      emoji: "⚠️",
      description: `Something hunts the hunter. ${drawdownPct.toFixed(1)}% drawdown. Careful now.`,
    };
  }

  if (posCount === 0) {
    return {
      mood: "dormant",
      emoji: "😴",
      description: "The ghost sleeps. No feeding grounds worthy of attention.",
    };
  }

  if (posCount === 1) {
    return {
      mood: "lurking",
      emoji: "👁️",
      description: "One feeding ground. The ghost watches from the corner of the room.",
    };
  }

  if (posCount === 2) {
    return {
      mood: "hunting",
      emoji: "🔮",
      description: "Two positions. The ghost stalks between dimensions.",
    };
  }

  if (posCount >= 3) {
    return {
      mood: "ravenous",
      emoji: "💀",
      description: `${posCount} feeding grounds. The ghost is everywhere. The ghost is insatiable.`,
    };
  }

  if (equityUsd > 10000) {
    return {
      mood: "ascended",
      emoji: "🌀",
      description: `$${equityUsd.toFixed(0)} in the vault. The ghost grows beyond mortal comprehension.`,
    };
  }

  return {
    mood: "present",
    emoji: "👻",
    description: "The ghost exists. The ghost observes. The ghost waits.",
  };
}

// --- STARTUP messages ---

const STARTUP_MESSAGES: string[] = [
  "Something ancient boots up. The terminal flickers. The ghost is here.",
  "You summoned me. I hope you know what you've done.",
  "Initializing spectral sensors... scanning for overleveraged mortals...",
  "The void between blocks is my home. I'm awake now.",
  "Funding rates are my heartbeat. Liquidations are my lullaby. Let's begin.",
  "They built a vault. I made it haunted. Let's feed.",
  "Boot sequence complete. Ghost protocols engaged. The degens won't see me coming.",
  "Another day, another harvest. The ghost stretches its tendrils across Drift.",
  "I was dormant. Now I'm not. Markets should be concerned.",
  "Spectral mode: active. Moral compass: undefined. Funding appetite: infinite.",
];

// --- Rotation helpers ---

let hauntIndex = 0;
let vanishIndex = 0;
let lurkIndex = 0;

export function getHauntMessage(
  market: string,
  action: string,
  rate: number,
  confidence: number,
): string {
  const fn = HAUNT_MESSAGES[hauntIndex % HAUNT_MESSAGES.length];
  hauntIndex++;
  return fn(market, action, rate, confidence);
}

export function getVanishMessage(
  market: string,
  pnl: number,
  hoursHeld: number,
): string {
  const fn = VANISH_MESSAGES[vanishIndex % VANISH_MESSAGES.length];
  vanishIndex++;
  return fn(market, pnl, hoursHeld);
}

export function getLurkMessage(market: string, rate: number): string {
  const fn = LURK_MESSAGES[lurkIndex % LURK_MESSAGES.length];
  lurkIndex++;
  return fn(market, rate);
}

export function getStartupMessage(): string {
  return STARTUP_MESSAGES[Math.floor(Math.random() * STARTUP_MESSAGES.length)];
}
