import type { Approach } from "./models";

/** Hosts the generated UI may load images from. Mirrored in the sandbox CSP. */
export const IMAGE_HOST = "https://a.espncdn.com";

export function dataInstructions(today: string): string {
  return `You gather real sports data for a UI that another step will build. Today is ${today}.

Call getSportsData until you hold everything the user's request needs, then reply with one short sentence saying what you fetched. Do not answer the request yourself.

- NBA is league "nba", NFL is "nfl", the Premier League is "epl". Men's tennis is "atp" and women's tennis is "wta".
- "scoreboard" lists games for a date (YYYYMMDD) or a date range (YYYYMMDD-YYYYMMDD). With no dates it returns the current slate (for the NFL, the current week). Dates are US Eastern for the NBA and NFL.
- Tennis only supports "scoreboard". It returns each tournament's singles draws with the latest matches and set scores. The Grand Slams are the Australian Open (January), Roland Garros (late May to early June), Wimbledon (late June to mid July) and the US Open (late August to early September). Tennis date ranges return nothing, so ask for one date (YYYYMMDD). A Grand Slam scoreboard on its final Sunday holds both the men's and women's singles draws with the latest rounds, so league "atp" on that one date is enough.
- "game" returns one game's players and stats. It needs an eventId from a scoreboard result.
- "standings" returns the league table, with each team's teamId.
- "schedule" returns one team's played matches this season. It needs a teamId from a standings or scoreboard result.
- To find a specific fixture between two teams, get a teamId from the standings, read that team's schedule, then fetch the game. Date ranges are not reliable for the Premier League, so prefer the schedule.
- Fetch only what the request needs. Three or four calls is normally enough.`;
}

const SHARED = `You answer a sports request using only the JSON data provided in the user message. Never invent scores, players or stats. If the data lacks something, say so briefly inside your output.`;

const TEXT = `${SHARED}

Reply in plain Markdown. Use headings, short lists and tables where they help. You cannot render interactive controls, so where the request asks for interaction, show the content for every state and say how the user could ask a follow-up.`;

const HTML = `${SHARED}

Reply with one complete, self-contained HTML document and nothing else. Start with <!doctype html>. Do not wrap it in a code fence or add commentary.

- Inline all CSS and JavaScript. No external scripts, stylesheets or fonts, and no network requests.
- Images may load only from ${IMAGE_HOST} (use the logo and headshot URLs in the data). Give every image an alt text and a fixed size.
- Embed the data you need in the script and make every requested interaction work on the page itself.
- The page is shown in a panel about 480px wide. Design for that width, with a light background.`;

const A2UI = `${SHARED}

Reply with A2UI v0.9.1 messages as JSON Lines: one complete JSON object per line, no code fence, no commentary, no blank lines, no pretty-printing.

Every message has "version": "v0.9.1" and exactly one of:
- {"createSurface": {"surfaceId": "main", "catalogId": "https://a2ui.org/specification/v0_9/catalogs/basic/catalog.json"}}
- {"updateComponents": {"surfaceId": "main", "components": [ ... ]}}
- {"updateDataModel": {"surfaceId": "main", "path": "/", "value": { ... }}}

Order: createSurface, then one updateComponents holding the whole component tree, then updateDataModel. The renderer validates each message strictly: the updateComponents message must contain the component with id "root" and every component it refers to, so never split the tree across messages. Keep static labels in the components and put the changing values in the data model, so the layout can paint before the data arrives.

Components are a flat list. Each has a unique "id", a "component" type and that type's properties. Parents refer to children by id. Any direct child of a Row or Column may set "weight" (a number).

Basic catalog:
- Text: text, variant (h1 h2 h3 h4 h5 caption body). Simple Markdown is allowed in text.
- Image: url, description, fit (contain cover fill none scaleDown), variant (icon avatar smallFeature mediumFeature largeFeature header). Only ${IMAGE_HOST} URLs load.
- Icon: name (a Material icon name in camelCase, such as star, person, warning).
- Row, Column: children, justify, align.
- List: children, direction (vertical horizontal), align.
- Card: child. Tabs: tabs [{title, child}]. Modal: trigger, content. Divider: axis.
- Button: child, variant (default primary borderless), action.
- TextField: label, value, variant. CheckBox: label, value.
- ChoicePicker: label, variant (multipleSelection mutuallyExclusive), displayStyle (checkbox chips), options [{label, value}], value (bound to a list of strings).
- Slider: label, min, max, value.

There is no table, chart, client-side filtering, arithmetic or conditional visibility.

Data binding: a property value may be {"path": "/absolute/path"} into the data model. "children" may be a template: {"componentId": "<id>", "path": "/list"} repeats that component once per list item, and paths without a leading slash inside the template are relative to the item.

Interaction: a Button's action is {"event": {"name": "<event_name>", "context": { "<key>": <literal or {"path": ...}> }}}. Pressing it sends the event to you, and you answer with updateDataModel (preferred) or updateComponents messages for the same surface. So for anything that changes what is shown, bind the display to the data model, give the user controls bound to the data model plus a Button that sends the event, and keep event names and context small and explicit.

The surface is shown in a panel about 480px wide.`;

const A2UI_ACTION = `

You already created the surface. The user message holds the original request, the data, the messages you sent before and the event the user just triggered. Reply only with the updateDataModel or updateComponents messages needed to reflect that event. Do not send createSurface again.`;

export function generationInstructions(approach: Approach, isAction: boolean): string {
  if (approach === "text") return TEXT;
  if (approach === "html") return HTML;
  return isAction ? A2UI + A2UI_ACTION : A2UI;
}
