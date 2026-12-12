"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  APPROACHES,
  APPROACH_LABELS,
  EFFORTS,
  MODELS,
  PRESETS,
  costUsd,
  type Approach,
  type Effort,
  type ModelId,
  type Usage,
} from "@/lib/models";
import { TRAILER_MARK } from "@/lib/stream";
import type { A2uiAction } from "./A2uiPanel";
import HtmlPanel, { cleanHtml } from "./HtmlPanel";
import TextPanel from "./TextPanel";
import { EMPTY_RUN, type Mark, type PanelRun } from "./types";

// @a2ui/react touches HTMLElement at import time, so it only loads in the browser.
const A2uiPanel = dynamic(() => import("./A2uiPanel"), { ssr: false });

type Runs = Record<Approach, PanelRun>;
interface DataStep {
  status: "idle" | "running" | "done" | "error";
  calls: { query: unknown; result: unknown }[];
  ms?: number;
  usage?: Usage;
  error?: string;
}

const LOG_KEY = "genui-spectrum-runs";
const emptyRuns = (): Runs => ({ text: { ...EMPTY_RUN }, html: { ...EMPTY_RUN }, a2ui: { ...EMPTY_RUN } });

/** Reads a /api/generate stream, calling onText with the text so far, and returns the usage trailer. */
async function readStream(response: Response, onText: (text: string) => void) {
  if (!response.ok || !response.body) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.error ?? `Request failed with ${response.status}`);
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let all = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    all += decoder.decode(value, { stream: true });
    const cut = all.indexOf(TRAILER_MARK);
    onText(cut === -1 ? all : all.slice(0, cut));
  }
  const cut = all.indexOf(TRAILER_MARK);
  if (cut === -1) throw new Error("The stream ended before its usage trailer arrived");
  const trailer = JSON.parse(all.slice(cut + 1)) as { usage?: Usage; finishReason?: string; error?: string };
  return { text: all.slice(0, cut), ...trailer };
}

function appendLog(entry: unknown) {
  try {
    const log = JSON.parse(localStorage.getItem(LOG_KEY) ?? "[]");
    log.push(entry);
    localStorage.setItem(LOG_KEY, JSON.stringify(log.slice(-200)));
  } catch {
    // A full or unavailable localStorage only loses the log, never the run.
  }
}

const ms = (value?: number) => (value === undefined ? "–" : `${(value / 1000).toFixed(1)}s`);
const usd = (value: number) => `$${value.toFixed(value < 0.1 ? 4 : 2)}`;

function Metric({ label, value, title }: { label: string; value: string; title?: string }) {
  return (
    <div title={title}>
      <dt className="text-[10px] uppercase tracking-wide text-zinc-500">{label}</dt>
      <dd className="font-mono text-xs text-zinc-900">{value}</dd>
    </div>
  );
}

function MetricsStrip({ approach, run, model }: { approach: Approach; run: PanelRun; model: ModelId }) {
  const usage = run.usage;
  const actionUsage = run.action?.usage;
  const cost = usage ? costUsd(model, usage) + (actionUsage ? costUsd(model, actionUsage) : 0) : undefined;
  return (
    <dl className="grid grid-cols-4 gap-x-3 gap-y-2 border-t border-zinc-200 bg-zinc-50 px-3 py-2">
      <Metric label="First output" value={ms(run.marks.firstVisible)} title="Request sent to first rendered content" />
      <Metric
        label="Interactive"
        value={approach === "text" ? "n/a" : ms(run.marks.interactive)}
        title="Request sent to the first moment the output accepts input"
      />
      <Metric label="Complete" value={ms(run.marks.complete)} title="Request sent to all content rendered" />
      <Metric label="Stream end" value={ms(run.totalMs)} title="Request sent to the last byte from the model" />
      <Metric label="Tokens in" value={usage ? usage.inputTokens.toLocaleString() : "–"} />
      <Metric label="Tokens out" value={usage ? usage.outputTokens.toLocaleString() : "–"} />
      <Metric label="Cost" value={cost === undefined ? "–" : usd(cost)} title="List price, cache discounts ignored" />
      <Metric
        label="Valid"
        value={run.status === "done" ? (run.problems.length === 0 ? "yes" : `no (${run.problems.length})`) : "–"}
      />
      {run.action && (
        <div className="col-span-4 text-xs text-zinc-600">
          Action <span className="font-mono">{run.action.name}</span>:{" "}
          {run.action.pending ? "waiting for Claude…" : `round trip ${ms(run.action.ms)}`}
        </div>
      )}
    </dl>
  );
}

export default function Playground() {
  const [prompt, setPrompt] = useState<string>(PRESETS[0].prompt);
  const [model, setModel] = useState<ModelId>("claude-opus-5-5");
  const [effort, setEffort] = useState<Effort>("medium");
  const [data, setData] = useState<DataStep>({ status: "idle", calls: [] });
  const [runs, setRuns] = useState<Runs>(emptyRuns);
  const [runId, setRunId] = useState(0);
  const [shown, setShown] = useState<{ model: ModelId; effort: Effort }>({ model, effort });
  const latestRuns = useRef(runs);
  useEffect(() => {
    latestRuns.current = runs;
  }, [runs]);
  const starts = useRef<Record<Approach, number>>({ text: 0, html: 0, a2ui: 0 });
  // The settings of the run on screen, so a later picker change cannot relabel or reprice it.
  const active = useRef({ prompt: "", model, effort, calls: [] as DataStep["calls"] });
  const busy = data.status === "running" || APPROACHES.some((a) => runs[a].status === "running");
  // Bumped by every run and reset, so a late A2UI action reply from an old run is dropped.
  const generation = useRef(0);
  // A finished run whose log entry has not been written yet.
  const pendingLog = useRef<number | null>(null);

  const flushLog = useCallback(() => {
    if (pendingLog.current === null) return;
    pendingLog.current = null;
    appendLog({ at: new Date().toISOString(), ...active.current, runs: latestRuns.current });
  }, []);

  const patch = useCallback((approach: Approach, change: (run: PanelRun) => PanelRun) => {
    setRuns((prev) => ({ ...prev, [approach]: change(prev[approach]) }));
  }, []);

  const markers = useMemo(() => {
    const make = (approach: Approach) => (mark: Mark) =>
      patch(approach, (run) =>
        run.marks[mark] !== undefined
          ? run
          : { ...run, marks: { ...run.marks, [mark]: performance.now() - starts.current[approach] } },
      );
    return { text: make("text"), html: make("html"), a2ui: make("a2ui") };
  }, [patch]);

  const a2uiProblem = useCallback(
    (problem: string) => patch("a2ui", (run) => ({ ...run, problems: [...run.problems, problem] })),
    [patch],
  );

  async function generate(approach: Approach) {
    const { prompt: p, model: m, effort: e, calls } = active.current;
    starts.current[approach] = performance.now();
    patch(approach, () => ({ ...EMPTY_RUN, status: "running" }));
    try {
      const response = await fetch("/api/generate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ approach, prompt: p, model: m, effort: e, data: calls }),
      });
      const result = await readStream(response, (text) => {
        if (approach === "text" && text) markers.text("firstVisible");
        patch(approach, (run) => ({ ...run, text }));
      });
      const totalMs = performance.now() - starts.current[approach];
      if (result.error) throw new Error(result.error);
      const problems: string[] = [];
      if (approach === "html" && !/^\s*(<!doctype html|<html)/i.test(cleanHtml(result.text))) {
        problems.push("The reply is not an HTML document");
      }
      if (result.finishReason && result.finishReason !== "stop") problems.push(`Finish reason: ${result.finishReason}`);
      if (approach === "text") markers.text("complete");
      patch(approach, (run) => ({
        ...run,
        status: "done",
        text: result.text,
        totalMs,
        usage: result.usage,
        finishReason: result.finishReason,
        problems: [...run.problems, ...problems],
      }));
    } catch (error) {
      patch(approach, (run) => ({ ...run, status: "error", error: String(error) }));
    }
  }

  async function run() {
    const p = prompt.trim();
    if (!p || busy) return;
    flushLog();
    const gen = ++generation.current;
    active.current = { prompt: p, model, effort, calls: [] };
    setShown({ model, effort });
    setRunId((id) => id + 1);
    setRuns(emptyRuns());
    setData({ status: "running", calls: [] });
    try {
      const response = await fetch("/api/data", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ prompt: p, model, effort }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? `Request failed with ${response.status}`);
      active.current.calls = body.calls;
      setData({ status: "done", calls: body.calls, ms: body.ms, usage: body.usage });
    } catch (error) {
      setData({ status: "error", calls: [], error: String(error) });
      return;
    }
    await Promise.all(APPROACHES.map(generate));
    // One tick later the effect above has synced the finished runs into the ref.
    // A reset or a new run before then flushes it first.
    pendingLog.current = gen;
    setTimeout(() => {
      if (pendingLog.current === gen) flushLog();
    }, 1000);
  }

  /** The one A2UI round trip: the event goes back to Claude, and its reply updates the same surface. */
  const onAction = useCallback(
    async (action: A2uiAction) => {
      const { prompt: p, model: m, effort: e, calls } = active.current;
      const gen = generation.current;
      const prior = latestRuns.current.a2ui.text;
      patch("a2ui", (run) => ({ ...run, action: { name: action.name, pending: true } }));
      const started = performance.now();
      try {
        const response = await fetch("/api/generate", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ approach: "a2ui", prompt: p, model: m, effort: e, data: calls, action, prior }),
        });
        const result = await readStream(response, () => {});
        if (gen !== generation.current) return;
        if (result.error) throw new Error(result.error);
        patch("a2ui", (run) => ({
          ...run,
          text: `${run.text.trimEnd()}\n${result.text.trim()}\n`,
          action: { name: action.name, pending: false, ms: performance.now() - started, usage: result.usage },
        }));
      } catch (error) {
        if (gen !== generation.current) return;
        patch("a2ui", (run) => ({
          ...run,
          problems: [...run.problems, `Action failed: ${String(error)}`],
          action: { name: action.name, pending: false },
        }));
      }
    },
    [patch],
  );

  /** Clears the prompt and the panels. The run log in localStorage is kept. */
  function reset() {
    flushLog();
    generation.current += 1;
    setPrompt("");
    setData({ status: "idle", calls: [] });
    setRuns(emptyRuns());
    setRunId((id) => id + 1);
  }

  function downloadLog() {
    const blob = new Blob([localStorage.getItem(LOG_KEY) ?? "[]"], { type: "application/json" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "genui-spectrum-runs.json";
    link.click();
    URL.revokeObjectURL(link.href);
  }

  return (
    <main className="mx-auto flex max-w-[1800px] flex-col gap-4 px-4 py-4">
      <form
        className="flex flex-col gap-3 rounded-lg border border-zinc-200 bg-white p-3"
        onSubmit={(event) => {
          event.preventDefault();
          void run();
        }}
      >
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-zinc-500">Try:</span>
          {PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              className="rounded-full border border-zinc-300 px-4 py-1.5 text-base font-medium hover:bg-zinc-100"
              onClick={() => setPrompt(preset.prompt)}
            >
              {preset.label}
            </button>
          ))}
          <label className="ml-auto flex items-center gap-1 text-zinc-600">
            Model
            <select
              className="rounded border border-zinc-300 bg-white px-2 py-1"
              value={model}
              onChange={(event) => setModel(event.target.value as ModelId)}
            >
              {MODELS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-1 text-zinc-600">
            Effort
            <select
              className="rounded border border-zinc-300 bg-white px-2 py-1"
              value={effort}
              onChange={(event) => setEffort(event.target.value as Effort)}
            >
              {EFFORTS.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="flex gap-2">
          <input
            className="min-w-0 flex-1 rounded border border-zinc-300 px-3 py-2 text-sm"
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
            placeholder="Ask about NBA, NFL, Premier League or Grand Slam tennis scores and players"
            aria-label="Prompt"
          />
          <button
            type="button"
            disabled={busy}
            onClick={reset}
            className="rounded border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-100 disabled:opacity-40"
          >
            Reset
          </button>
          <button
            type="submit"
            disabled={busy || !prompt.trim()}
            className="rounded bg-zinc-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-40"
          >
            {busy ? "Running…" : "Generate"}
          </button>
        </div>
        <p className="text-xs text-zinc-600" aria-live="polite">
          {data.status === "idle" && "Press Enter to fetch real data once, then generate the answer three ways."}
          {data.status === "running" && "Step 1: Claude is fetching sports data…"}
          {data.status === "error" && <span className="text-red-700">Data step failed: {data.error}</span>}
          {data.status === "done" &&
            `Step 1: ${data.calls.length} data call${data.calls.length === 1 ? "" : "s"} in ${ms(data.ms)}` +
              (data.usage ? `, ${usd(costUsd(shown.model, data.usage))}` : "") +
              `. Shared by all three panels. Model ${MODELS.find((m) => m.id === shown.model)!.label}, effort ${shown.effort}.`}
          {runId > 0 && !busy && (
            <button type="button" className="ml-2 underline" onClick={downloadLog}>
              Download run log
            </button>
          )}
        </p>
      </form>

      <div className="grid gap-4 lg:grid-cols-3">
        {APPROACHES.map((approach) => {
          const panel = runs[approach];
          return (
            <section key={approach} className="flex min-w-0 flex-col overflow-hidden rounded-lg border border-zinc-200 bg-white">
              <h2 className="flex items-center justify-between border-b border-zinc-200 px-3 py-2 text-sm font-semibold">
                {APPROACH_LABELS[approach]}
                <span className="text-xs font-normal text-zinc-500">{panel.status === "idle" ? "" : panel.status}</span>
              </h2>
              <div className="h-[52vh] overflow-auto">
                {panel.status === "error" && <p className="m-3 text-sm text-red-700">{panel.error}</p>}
                {approach === "text" && <TextPanel text={panel.text} />}
                {approach === "html" && panel.status !== "idle" && (
                  <HtmlPanel key={runId} text={panel.text} done={panel.status === "done"} onMark={markers.html} />
                )}
                {approach === "a2ui" && panel.status !== "idle" && (
                  <A2uiPanel
                    key={runId}
                    text={panel.text}
                    done={panel.status === "done"}
                    onMark={markers.a2ui}
                    onProblem={a2uiProblem}
                    onAction={onAction}
                  />
                )}
              </div>
              {panel.problems.length > 0 && (
                <ul className="max-h-28 overflow-auto border-t border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                  {panel.problems.map((problem, i) => (
                    <li key={i} className="break-words">
                      {problem}
                    </li>
                  ))}
                </ul>
              )}
              <MetricsStrip approach={approach} run={panel} model={shown.model} />
            </section>
          );
        })}
      </div>
    </main>
  );
}
