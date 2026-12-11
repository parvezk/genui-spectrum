"use client";

import { Component, type ReactNode, useEffect, useRef, useState } from "react";
import Markdown from "react-markdown";
// The basic catalog's Icon draws Material Icons ligatures. The font is bundled
// with the app so the surface never fetches it from a CDN.
import "@fontsource/material-icons/latin-400.css";
import { MessageProcessor, STRICT_VALIDATION } from "@a2ui/web_core/v0_9";
import type { ActionPayload, SurfaceModel } from "@a2ui/web_core/v0_9";
import { basicCatalog } from "@a2ui/web_core/v0_9/basic_catalog";
import { A2uiSurface, MarkdownComponentContext } from "@a2ui/react/v0_9";
import type { ReactCatalogComponent } from "@a2ui/react/v0_9";
import type { Mark } from "./types";

type Surface = SurfaceModel<ReactCatalogComponent>;

export interface A2uiAction {
  name: string;
  sourceComponentId: string;
  context: Record<string, unknown>;
}

function TextMarkdown({ markdown }: { markdown: string }) {
  return (
    <div className="a2ui-md">
      <Markdown>{markdown}</Markdown>
    </div>
  );
}

class RenderBoundary extends Component<
  { children: ReactNode; onError: (message: string) => void },
  { error: string | null }
> {
  state = { error: null as string | null };
  static getDerivedStateFromError(error: unknown) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
  componentDidCatch(error: unknown) {
    this.props.onError(`Renderer threw: ${error instanceof Error ? error.message : String(error)}`);
  }
  render() {
    if (this.state.error) {
      return (
        <p className="m-4 rounded border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          Renderer threw: {this.state.error}
        </p>
      );
    }
    return this.props.children;
  }
}

function createProcessor() {
  return new MessageProcessor([basicCatalog], undefined, {
    version: "v0.9.1",
    validationConfig: STRICT_VALIDATION,
  });
}

/**
 * Feeds the streamed JSON Lines into one strict MessageProcessor, a line at a
 * time, so the surface paints while the model is still writing. Lines that are
 * not valid JSON or fail validation are reported, never repaired.
 */
export default function A2uiPanel({
  text,
  done,
  onMark,
  onProblem,
  onAction,
}: {
  text: string;
  done: boolean;
  onMark: (mark: Mark) => void;
  onProblem: (problem: string) => void;
  onAction: (action: A2uiAction) => void;
}) {
  const processor = useRef<ReturnType<typeof createProcessor> | null>(null);
  const consumed = useRef(0);
  const subscribed = useRef(new Set<string>());
  const actionHandler = useRef(onAction);
  useEffect(() => {
    actionHandler.current = onAction;
  }, [onAction]);
  const [surfaces, setSurfaces] = useState<Surface[]>([]);

  useEffect(() => {
    processor.current ??= createProcessor();
    const p = processor.current;
    // Only complete lines are parsed; the unfinished tail waits for more text, or for the stream to end.
    const end = done ? text.length : text.lastIndexOf("\n") + 1;
    if (end <= consumed.current) return;
    const lines = text.slice(consumed.current, end).split("\n");
    consumed.current = end;

    let painted = false;
    for (const raw of lines) {
      const line = raw.trim();
      if (!line || line.startsWith("```")) continue;
      let message: unknown;
      try {
        message = JSON.parse(line);
      } catch {
        onProblem(`Not valid JSON: ${line.slice(0, 120)}`);
        continue;
      }
      for (const error of p.processMessagesWithErrors([message as never])) {
        onProblem(JSON.stringify(error).slice(0, 400));
      }
      if (message && typeof message === "object" && "updateComponents" in message) painted = true;
    }

    const all = Array.from(p.model.surfacesMap.values()) as unknown as Surface[];
    for (const surface of all) {
      if (subscribed.current.has(surface.id)) continue;
      subscribed.current.add(surface.id);
      surface.onAction.subscribe((action: ActionPayload) =>
        actionHandler.current({
          name: action.name,
          sourceComponentId: action.sourceComponentId,
          context: action.context,
        }),
      );
    }
    setSurfaces(all);
    if (painted) {
      // The renderer is live as soon as it paints, so first paint is also the first moment it accepts input.
      requestAnimationFrame(() => {
        onMark("firstVisible");
        onMark("interactive");
      });
    }
    if (done) requestAnimationFrame(() => onMark("complete"));
  }, [text, done, onMark, onProblem]);

  return (
    <div className="a2ui-light p-3">
      <RenderBoundary onError={onProblem}>
        <MarkdownComponentContext.Provider value={TextMarkdown}>
          {surfaces.map((surface) => (
            <A2uiSurface key={surface.id} surface={surface} />
          ))}
        </MarkdownComponentContext.Provider>
      </RenderBoundary>
    </div>
  );
}
