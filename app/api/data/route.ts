import { anthropic } from "@ai-sdk/anthropic";
import { generateText, isStepCount, tool } from "ai";
import { z } from "zod";
import { getSportsData } from "@/lib/espn";
import { isEffort, isModelId } from "@/lib/models";
import { dataInstructions } from "@/lib/prompts";

export const maxDuration = 300;

const querySchema = z.object({
  league: z.enum(["nba", "nfl", "epl", "atp", "wta"]),
  kind: z.enum(["scoreboard", "game", "standings", "schedule"]),
  dates: z
    .string()
    .regex(/^\d{8}(-\d{8})?$/)
    .optional()
    .describe("YYYYMMDD or YYYYMMDD-YYYYMMDD. Scoreboard only."),
  eventId: z.string().regex(/^\d+$/).optional().describe('Required for kind "game".'),
  teamId: z.string().regex(/^\d+$/).optional().describe('Required for kind "schedule".'),
});

/** GET runs one data query with no model call. Useful for checking the ESPN shapes. */
export async function GET(request: Request) {
  const params = Object.fromEntries(new URL(request.url).searchParams);
  const parsed = querySchema.safeParse(params);
  if (!parsed.success) return Response.json({ error: parsed.error.issues }, { status: 400 });
  try {
    return Response.json(await getSportsData(parsed.data));
  } catch (error) {
    return Response.json({ error: String(error) }, { status: 502 });
  }
}

/** POST lets Claude gather the data a prompt needs. The result is shared by all three approaches. */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const prompt = typeof body?.prompt === "string" ? body.prompt.trim().slice(0, 2000) : "";
  if (!prompt || !isModelId(body?.model) || !isEffort(body?.effort)) {
    return Response.json({ error: "prompt, model and effort are required" }, { status: 400 });
  }
  if (!process.env.ANTHROPIC_API_KEY) {
    return Response.json({ error: "ANTHROPIC_API_KEY is not set on the server" }, { status: 500 });
  }

  const started = Date.now();
  try {
    const result = await generateText({
      model: anthropic(body.model),
      instructions: dataInstructions(new Date().toISOString().slice(0, 10)),
      prompt,
      maxOutputTokens: 8000,
      providerOptions: { anthropic: { effort: body.effort } },
      stopWhen: isStepCount(6),
      tools: {
        getSportsData: tool({
          description:
            "Fetch real NBA, NFL, Premier League or tennis (ATP/WTA) data: a scoreboard for a date or date range, one game's players and stats, the league standings, or one team's played matches this season.",
          inputSchema: querySchema,
          execute: async (query) => {
            try {
              return await getSportsData(query);
            } catch (error) {
              return { error: String(error) };
            }
          },
        }),
      },
    });

    const calls = result.steps.flatMap((step) =>
      step.toolResults.map((r) => ({ query: r.input, result: r.output })),
    );
    return Response.json({
      calls,
      note: result.text,
      usage: {
        inputTokens: result.usage.inputTokens ?? 0,
        outputTokens: result.usage.outputTokens ?? 0,
      },
      ms: Date.now() - started,
    });
  } catch (error) {
    return Response.json({ error: String(error) }, { status: 502 });
  }
}
