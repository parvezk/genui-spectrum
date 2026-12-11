import { anthropic } from "@ai-sdk/anthropic";
import { streamText } from "ai";
import { isApproach, isEffort, isModelId } from "@/lib/models";
import { generationInstructions } from "@/lib/prompts";
import { TRAILER_MARK } from "@/lib/stream";

export const maxDuration = 300;

/**
 * Streams one approach's output as plain text. The stream ends with a record
 * separator followed by a JSON trailer holding token usage, so the client can
 * time the stream and price it without a second request.
 */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const prompt = typeof body?.prompt === "string" ? body.prompt.trim().slice(0, 2000) : "";
  if (!prompt || !isApproach(body?.approach) || !isModelId(body?.model) || !isEffort(body?.effort)) {
    return Response.json({ error: "approach, prompt, model and effort are required" }, { status: 400 });
  }
  if (!process.env.ANTHROPIC_API_KEY) {
    return Response.json({ error: "ANTHROPIC_API_KEY is not set on the server" }, { status: 500 });
  }

  const action = body.approach === "a2ui" && body.action ? body.action : null;
  const parts = [`Request: ${prompt}`, `Data (JSON):\n${JSON.stringify(body.data ?? [])}`];
  if (action) {
    parts.push(`Messages you sent before (JSON Lines):\n${String(body.prior ?? "").slice(0, 200_000)}`);
    parts.push(`Event the user triggered (JSON):\n${JSON.stringify(action)}`);
  }

  const result = streamText({
    model: anthropic(body.model),
    instructions: generationInstructions(body.approach, Boolean(action)),
    prompt: parts.join("\n\n"),
    maxOutputTokens: 32000,
    providerOptions: { anthropic: { effort: body.effort } },
  });

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const trailer: Record<string, unknown> = {};
      try {
        for await (const chunk of result.textStream) controller.enqueue(encoder.encode(chunk));
        const usage = await result.usage;
        trailer.usage = { inputTokens: usage.inputTokens ?? 0, outputTokens: usage.outputTokens ?? 0 };
        trailer.finishReason = await result.finishReason;
      } catch (error) {
        trailer.error = String(error);
      }
      controller.enqueue(encoder.encode(TRAILER_MARK + JSON.stringify(trailer)));
      controller.close();
    },
  });

  return new Response(stream, {
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store", "x-accel-buffering": "no" },
  });
}
