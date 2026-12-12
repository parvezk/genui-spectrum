# genui-spectrum

One prompt answered three ways by Claude, live and side by side (Text, HTML, A2UI), with tokens, cost and timing per panel. See `README.md` for how a run works, the metrics and the file layout.

This is v2. v1 (25 fixtures, four panels including AG-UI, no live calls) lives on the `bak` branch and is not to be merged back.

## Scope

- Three approaches only: Text, HTML, A2UI. AG-UI is a later, separate comparison.
- Live generation only. No fixtures.
- Sports theme with real data from ESPN: NBA, NFL, Premier League and Grand Slam tennis (ATP and WTA).
- Interaction is narrow: select a player card or change a control and see updated stats. No prediction tools.
- Later, not now: an offline eval run with the Batch API, and a usage cap before the page is shared publicly.

## Stack

- Next.js 16 App Router, TypeScript, pnpm, Tailwind 4. Next 16 has breaking changes: read `node_modules/next/dist/docs/` before writing Next code. `next dev` writes an `AGENTS.md` block, so commit it rather than fight it.
- Vercel AI SDK (`ai` 7, docs in `node_modules/ai/docs/`) with `@ai-sdk/anthropic`, called directly with `ANTHROPIC_API_KEY`. No AI Gateway, no Agent SDK, no Managed Agents.
- Models offered: `claude-opus-5-5` and `claude-fable-5-2`, with an effort picker. Thinking is always on for both, so never send a `thinking` or `temperature` setting.
- A2UI **v0.9.1 only**, basic catalog, `@a2ui/react` on `@a2ui/web_core`. Don't build a custom renderer.

## Rules for a fair comparison

- All three approaches get the same prompt, model, effort and data. Only the system prompt in `lib/prompts.ts` changes.
- Data is fetched once per run in the data step and shared. A generation call never fetches data itself.
- Every approach is timed from the same clock points. Record failures, don't hide or repair them: an A2UI line that fails strict validation, or an HTML reply that is not a document, counts against that approach.
- A2UI's strict validation rejects an `updateComponents` message with dangling references, so the whole tree goes in one message.

## Security for the HTML panel

- Model-written HTML runs only in an `<iframe sandbox>` loaded through `srcdoc`: no scripts while streaming, `allow-scripts` for the final document. Never add `allow-same-origin`, and never put model HTML into the app DOM (no `dangerouslySetInnerHTML`).
- The CSP in `lib/sandbox.ts` blocks all network access except images from `https://a.espncdn.com`. Keep that list as short as it is.

## Commands

- `pnpm dev`, `pnpm build`, `pnpm start`, `pnpm lint`
- There is no test runner yet.

## Git

- Commit with an email linked to the owner's GitHub account (`pxkose@gmail.com`).
