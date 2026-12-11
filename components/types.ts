import type { Usage } from "@/lib/models";

/** Clock points recorded once per run, in ms from the moment generation was requested. */
export type Mark = "firstVisible" | "interactive" | "complete";

export interface PanelRun {
  status: "idle" | "running" | "done" | "error";
  text: string;
  marks: Partial<Record<Mark, number>>;
  totalMs?: number;
  usage?: Usage;
  finishReason?: string;
  error?: string;
  /** Problems found in the output itself: A2UI validation errors, or an HTML reply that is not a document. */
  problems: string[];
  /** A2UI only: the latest action round trip. */
  action?: { name: string; ms?: number; usage?: Usage; pending: boolean };
}

export const EMPTY_RUN: PanelRun = { status: "idle", text: "", marks: {}, problems: [] };
