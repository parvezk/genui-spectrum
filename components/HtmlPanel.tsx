"use client";

import { useEffect, useRef, useState } from "react";
import { withCsp } from "@/lib/sandbox";
import type { Mark } from "./types";

/** Drops a leading/trailing Markdown code fence if the model added one despite the instructions. */
export function cleanHtml(text: string): string {
  return text.replace(/^\s*```(?:html)?\s*\n?/i, "").replace(/\n?```\s*$/, "");
}

function hasVisibleBody(html: string): boolean {
  const body = /<body[^>]*>([\s\S]*)/i.exec(html);
  if (!body) return false;
  const text = body[1].replace(/<(script|style)[\s\S]*?(<\/\1>|$)/gi, "").replace(/<[^>]*>?/g, "");
  return text.trim().length > 0;
}

/**
 * While the document streams it is previewed with scripts off (sandbox=""),
 * refreshed twice a second. When the stream ends the final document is loaded
 * once with allow-scripts, and its load event marks the page as interactive.
 */
export default function HtmlPanel({
  text,
  done,
  onMark,
}: {
  text: string;
  done: boolean;
  onMark: (mark: Mark) => void;
}) {
  const [preview, setPreview] = useState("");
  const latest = useRef(text);
  useEffect(() => {
    latest.current = text;
  }, [text]);

  useEffect(() => {
    if (done) return;
    const timer = setInterval(() => {
      const html = cleanHtml(latest.current);
      setPreview(html);
      if (hasVisibleBody(html)) onMark("firstVisible");
    }, 500);
    return () => clearInterval(timer);
  }, [done, onMark]);

  if (done) {
    return (
      <iframe
        key="final"
        title="Generated HTML"
        sandbox="allow-scripts"
        srcDoc={withCsp(cleanHtml(text))}
        className="h-full min-h-[70vh] w-full border-0 bg-white"
        onLoad={() => {
          onMark("firstVisible");
          onMark("interactive");
          onMark("complete");
        }}
      />
    );
  }
  return (
    <iframe
      key="preview"
      title="Generated HTML (streaming preview)"
      sandbox=""
      srcDoc={withCsp(preview)}
      className="h-full min-h-[70vh] w-full border-0 bg-white"
    />
  );
}
