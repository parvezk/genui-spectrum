# GenUI Spectrum

One sports prompt, answered three ways at once by Claude, live and side by side:

| Panel | What Claude writes | Who owns the look |
| --- | --- | --- |
| **Text** | Markdown | The app's stylesheet |
| **HTML** | A whole HTML/CSS/JS document, shown in a sandboxed iframe | The model |
| **A2UI** | A2UI v0.9.1 messages against the basic catalog, rendered by `@a2ui/react` | The catalog and renderer |

Each panel shows its tokens, cost and timing. This is v2. The first version (25 saved fixtures, four panels, no live calls) is kept on the `bak` branch.

## How a run works

1. **Data step.** `POST /api/data` lets Claude call one tool, `getSportsData`, which reads ESPN's public scoreboard endpoints (NBA, NFL, Premier League and ATP/WTA tennis). The tool results are returned to the browser.
2. **Generation.** The browser sends the same prompt and the same tool results to `POST /api/generate` three times in parallel, once per approach. Only the system prompt changes. Each reply streams into its panel.
3. **Interaction.** The HTML page handles interaction itself inside its sandbox. A2UI sends a button's event back to Claude through `/api/generate`, and the reply updates the same surface (one round trip). Text does not interact.

## Metrics

All times run from the moment a panel's generation request is sent.

| Metric | Meaning |
| --- | --- |
| First output | First rendered content in the panel |
| Interactive | First moment the output accepts input. HTML: the final document's load event. A2UI: first paint. Text: n/a |
| Complete | All content rendered |
| Stream end | Last byte from the model |
| Tokens in / out | Usage reported by the API |
| Cost | Tokens at list price (`lib/models.ts`), cache discounts ignored |
| Valid | A2UI: no JSON or strict-validation errors. HTML: the reply is an HTML document. Any finish reason other than `stop` also counts against the run |

Finished runs are appended to `localStorage` and can be downloaded with "Download run log".

## Setup

```bash
pnpm install
cp .env.example .env.local   # then add your ANTHROPIC_API_KEY
pnpm dev
```

On Vercel, set `ANTHROPIC_API_KEY` in the project's environment variables. Calls go straight to the Claude API through the AI SDK's Anthropic provider. There is no AI Gateway.

`GET /api/data?league=nba&kind=scoreboard` runs one data query with no model call, which is handy for checking what ESPN returns.

## Layout

- `app/page.tsx`, `components/Playground.tsx`: the page, pickers, run orchestration and metrics strip.
- `components/TextPanel.tsx`, `HtmlPanel.tsx`, `A2uiPanel.tsx`: the three renderers.
- `app/api/data/route.ts`: the data step and the `getSportsData` tool.
- `app/api/generate/route.ts`: one streamed generation, ending in a usage trailer.
- `lib/espn.ts`: ESPN readers. `lib/prompts.ts`: system prompts. `lib/models.ts`: models, efforts, prices, preset prompts. `lib/sandbox.ts`: the iframe's Content-Security-Policy.

## Notes

- The ESPN endpoints are unofficial and undocumented. `lib/espn.ts` reads them defensively.
- Server-side refusal fallbacks are left off on purpose, so a run is never silently served by a different model than the one being measured.
- The page has no usage cap. Add one before sharing the URL widely.
