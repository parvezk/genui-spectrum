"use client";

import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";

export default function TextPanel({ text }: { text: string }) {
  return (
    <div className="md p-4">
      <Markdown remarkPlugins={[remarkGfm]}>{text}</Markdown>
    </div>
  );
}
