/**
 * The one data source behind the getSportsData tool: ESPN's public scoreboard
 * endpoints. They are unofficial and undocumented, so every reader below is
 * defensive and returns a compact shape. All three approaches receive the same
 * tool results, which keeps the comparison fair.
 */
const BASE = "https://site.api.espn.com/apis";

const LEAGUES = {
  nba: { sport: "basketball", slug: "nba" },
  nfl: { sport: "football", slug: "nfl" },
  epl: { sport: "soccer", slug: "eng.1" },
  atp: { sport: "tennis", slug: "atp" },
  wta: { sport: "tennis", slug: "wta" },
} as const;

export type League = keyof typeof LEAGUES;
export type Kind = "scoreboard" | "game" | "standings" | "schedule";

export interface SportsQuery {
  league: League;
  kind: Kind;
  /** YYYYMMDD, or YYYYMMDD-YYYYMMDD for a range. Scoreboard only. */
  dates?: string;
  /** ESPN event id from a scoreboard or schedule result. Required for kind "game". */
  eventId?: string;
  /** ESPN team id from a scoreboard or standings result. Required for kind "schedule". */
  teamId?: string;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
type Json = any;

async function get(url: string): Promise<Json> {
  const response = await fetch(url, { headers: { accept: "application/json" }, cache: "no-store" });
  if (!response.ok) throw new Error(`ESPN responded ${response.status} for ${url}`);
  return response.json();
}

function competitor(c: Json, withLeaders: boolean) {
  return {
    team: c?.team?.displayName,
    teamId: c?.team?.id,
    abbreviation: c?.team?.abbreviation,
    logo: c?.team?.logo ?? c?.team?.logos?.[0]?.href,
    homeAway: c?.homeAway,
    // Scoreboards give the score as a string, team schedules as an object.
    score: typeof c?.score === "object" ? c?.score?.displayValue : c?.score,
    winner: c?.winner,
    record: c?.records?.[0]?.summary,
    leaders: withLeaders
      ? (c?.leaders ?? []).map((l: Json) => ({
          stat: l?.displayName ?? l?.name,
          player: l?.leaders?.[0]?.athlete?.displayName,
          value: l?.leaders?.[0]?.displayValue,
          headshot: l?.leaders?.[0]?.athlete?.headshot,
        }))
      : undefined,
  };
}

function scoreboard(raw: Json) {
  const events: Json[] = raw?.events ?? [];
  if (events.some((e) => Array.isArray(e?.groupings))) return tennisScoreboard(events);
  const withLeaders = events.length <= 20;
  return {
    day: raw?.day?.date,
    events: events.map((e) => {
      const comp = e?.competitions?.[0];
      return {
        eventId: e?.id,
        name: e?.name,
        date: e?.date,
        status: e?.status?.type?.description,
        detail: e?.status?.type?.shortDetail,
        venue: comp?.venue?.fullName,
        competitors: (comp?.competitors ?? []).map((c: Json) => competitor(c, withLeaders)),
      };
    }),
  };
}

/**
 * Tennis scoreboards nest matches under each tournament's draws ("groupings").
 * Only singles draws are kept, and only finished or live matches, newest round first.
 */
function tennisScoreboard(events: Json[]) {
  return {
    events: events.map((e) => ({
      eventId: e?.id,
      name: e?.name,
      startDate: e?.date,
      endDate: e?.endDate,
      draws: (e?.groupings ?? [])
        .filter((g: Json) => /singles/i.test(g?.grouping?.displayName ?? "") && !/junior|wheelchair|qualif/i.test(g?.grouping?.displayName ?? ""))
        .map((g: Json) => ({
          draw: g?.grouping?.displayName,
          matches: (g?.competitions ?? [])
            .filter((m: Json) => m?.status?.type?.state !== "pre")
            .sort((a: Json, b: Json) => String(b?.date ?? "").localeCompare(String(a?.date ?? "")))
            .slice(0, 8)
            .map((m: Json) => ({
              matchId: m?.id,
              date: m?.date,
              round: m?.round?.displayName,
              status: m?.status?.type?.detail ?? m?.status?.type?.description,
              players: (m?.competitors ?? []).map((c: Json) => ({
                name: c?.athlete?.displayName,
                country: c?.athlete?.flag?.alt,
                flag: c?.athlete?.flag?.href,
                seed: c?.curatedRank?.current,
                winner: c?.winner,
                sets: (c?.linescores ?? []).map((l: Json) => l?.value),
              })),
            })),
        })),
    })),
  };
}

function athlete(a: Json) {
  return {
    name: a?.displayName,
    jersey: a?.jersey,
    position: a?.position?.abbreviation,
    headshot: a?.headshot?.href,
  };
}

function game(raw: Json) {
  const header = raw?.header?.competitions?.[0];
  // Basketball and football: boxscore.players[].statistics[] holds labels plus one stat
  // row per athlete. Basketball has one block; football has one per category
  // (passing, rushing, receiving, ...), which come back as statGroups.
  const blockPlayers = (block: Json) => {
    const labels: string[] = block?.labels ?? block?.names ?? [];
    return (block?.athletes ?? [])
      .filter((p: Json) => !p?.didNotPlay)
      .map((p: Json) => ({
        ...athlete(p?.athlete),
        starter: p?.starter,
        stats: Object.fromEntries(labels.map((label, i) => [label, p?.stats?.[i]])),
      }));
  };
  const boxPlayers = (raw?.boxscore?.players ?? []).map((t: Json) => {
    const blocks: Json[] = t?.statistics ?? [];
    const team = { team: t?.team?.displayName, logo: t?.team?.logo };
    if (blocks.length <= 1) return { ...team, players: blockPlayers(blocks[0]) };
    return {
      ...team,
      statGroups: blocks.map((b) => ({ group: b?.text ?? b?.name, players: blockPlayers(b) })),
    };
  });
  // Soccer: rosters[].roster[] holds each player with a list of named stats.
  const rosters = (raw?.rosters ?? []).map((t: Json) => ({
    team: t?.team?.displayName,
    logo: t?.team?.logo,
    formation: t?.formation,
    players: (t?.roster ?? []).map((p: Json) => ({
      ...athlete(p?.athlete),
      position: p?.position?.abbreviation ?? p?.athlete?.position?.abbreviation,
      starter: p?.starter,
      subbedIn: p?.subbedIn,
      subbedOut: p?.subbedOut,
      stats: Object.fromEntries(
        (p?.stats ?? [])
          .filter((s: Json) => Number(s?.value) !== 0)
          .map((s: Json) => [s?.shortDisplayName ?? s?.name, s?.displayValue ?? s?.value]),
      ),
    })),
  }));
  return {
    eventId: raw?.header?.id,
    date: header?.date,
    status: header?.status?.type?.description,
    competitors: (header?.competitors ?? []).map((c: Json) => competitor(c, false)),
    teamStats: (raw?.boxscore?.teams ?? []).map((t: Json) => ({
      team: t?.team?.displayName,
      stats: Object.fromEntries(
        (t?.statistics ?? []).map((s: Json) => [s?.label ?? s?.name, s?.displayValue]),
      ),
    })),
    players: boxPlayers.length > 0 ? boxPlayers : rosters,
    keyEvents: (raw?.keyEvents ?? [])
      .filter((k: Json) => k?.scoringPlay || /card/i.test(k?.type?.text ?? ""))
      .map((k: Json) => ({ clock: k?.clock?.displayValue, type: k?.type?.text, text: k?.text })),
  };
}

function standings(raw: Json) {
  const groups: Json[] = raw?.children?.length ? raw.children : [raw];
  return groups.map((g) => ({
    group: g?.name,
    table: (g?.standings?.entries ?? []).map((e: Json) => ({
      team: e?.team?.displayName,
      teamId: e?.team?.id,
      abbreviation: e?.team?.abbreviation,
      logo: e?.team?.logos?.[0]?.href,
      stats: Object.fromEntries(
        (e?.stats ?? [])
          .filter((s: Json) => s?.abbreviation && s?.displayValue !== undefined)
          .map((s: Json) => [s.abbreviation, s.displayValue]),
      ),
    })),
  }));
}

export async function getSportsData(query: SportsQuery): Promise<unknown> {
  const league = LEAGUES[query.league];
  const path = `${league.sport}/${league.slug}`;
  if (query.kind === "standings") {
    return standings(await get(`${BASE}/v2/sports/${path}/standings`));
  }
  if (query.kind === "game") {
    if (!query.eventId) throw new Error('kind "game" needs an eventId from a scoreboard result');
    return game(await get(`${BASE}/site/v2/sports/${path}/summary?event=${encodeURIComponent(query.eventId)}`));
  }
  if (query.kind === "schedule") {
    if (!query.teamId) throw new Error('kind "schedule" needs a teamId from a scoreboard or standings result');
    const raw = await get(`${BASE}/site/v2/sports/${path}/teams/${encodeURIComponent(query.teamId)}/schedule`);
    return { team: raw?.team?.displayName, ...scoreboard(raw) };
  }
  const dates = query.dates ? `&dates=${encodeURIComponent(query.dates)}` : "";
  return scoreboard(await get(`${BASE}/site/v2/sports/${path}/scoreboard?limit=400${dates}`));
}
