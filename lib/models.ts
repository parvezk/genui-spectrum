/** Models, effort levels and prices offered by the page's pickers. */
export const MODELS = [
  { id: "claude-opus-5-5", label: "Opus 5.5", inputPerMTok: 4, outputPerMTok: 20 },
  { id: "claude-fable-5-2", label: "Fable 5.2", inputPerMTok: 8, outputPerMTok: 40 },
] as const;

export type ModelId = (typeof MODELS)[number]["id"];

export const EFFORTS = ["low", "medium", "high", "xhigh", "max"] as const;
export type Effort = (typeof EFFORTS)[number];

export const APPROACHES = ["text", "html", "a2ui"] as const;
export type Approach = (typeof APPROACHES)[number];

export const APPROACH_LABELS: Record<Approach, string> = {
  text: "Text",
  html: "HTML",
  a2ui: "A2UI",
};

export function isModelId(value: unknown): value is ModelId {
  return MODELS.some((m) => m.id === value);
}

export function isEffort(value: unknown): value is Effort {
  return EFFORTS.includes(value as Effort);
}

export function isApproach(value: unknown): value is Approach {
  return APPROACHES.includes(value as Approach);
}

export interface Usage {
  inputTokens: number;
  outputTokens: number;
}

/** List prices in USD per million tokens, as published on 2026-11-03. Cache discounts are ignored. */
export function costUsd(model: ModelId, usage: Usage): number {
  const price = MODELS.find((m) => m.id === model)!;
  return (usage.inputTokens * price.inputPerMTok + usage.outputTokens * price.outputPerMTok) / 1_000_000;
}

export const PRESETS = [
  {
    id: "nba",
    label: "NBA",
    prompt:
      "Show last night's NBA scores. For the closest game, show the top players from both teams as cards, and let me switch the stat on the cards between points, rebounds and assists.",
  },
  {
    id: "epl",
    label: "Premier League",
    prompt:
      "Show the most recent Man Utd vs Liverpool Premier League match with both line-ups as player cards. Let me switch between starters and substitutes and select a player to see their match stats.",
  },
  {
    id: "nfl",
    label: "NFL",
    prompt:
      "Show this week's NFL scores. For the most recent finished game, show each team's passing, rushing and receiving leaders as player cards, and let me switch between the three.",
  },
  {
    id: "tennis",
    label: "Tennis Grand Slam",
    prompt:
      "Show the men's and women's singles finals from the most recent tennis Grand Slam with the set-by-set scores, and let me switch between the two finals.",
  },
] as const;
