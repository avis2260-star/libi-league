export const dynamic = 'force-dynamic';

import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getTeams } from '@/lib/supabase';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { getLang, st } from '@/lib/get-lang';
import { displayName } from '@/lib/names';
import { makeNameResolver } from '@/lib/team-name-resolver';
import { resolveSeasonFromParams } from '@/lib/current-season';
import { getSeasonSchedule } from '@/lib/season-schedule';
import { roundDatesForSeason } from '@/lib/schedule-format';

// One team's box-score table. Adds per-quarter points (ר1..רN) + the 2-pointers
// made column when the scoresheet recorded them; otherwise renders as before.
// Wide with quarters, so it scrolls horizontally on narrow screens.
type LeagueBoxRow = {
  player: { id: string; name: string; jersey_number: number | null };
  points: number; three_pointers: number; fouls: number;
  quarter_points: number[] | null; two_pointers: number | null;
};
function LeagueBoxTable({ players, en, lang }: { players: LeagueBoxRow[]; en: boolean; lang: 'he' | 'en' }) {
  const T = (he: string) => st(he, lang);
  if (players.length === 0) {
    return <p className="text-xs text-[#5a7a9a] py-4 text-center">{en ? 'No player stats yet' : 'אין נתוני שחקנים'}</p>;
  }
  const quarterCount = players.reduce((m, p) => Math.max(m, p.quarter_points?.length ?? 0), 0);
  const hasQuarters = quarterCount > 0;
  const hasTwo = players.some((p) => p.two_pointers != null);
  const qLabel = (i: number) => (i < 4 ? (en ? `Q${i + 1}` : `ר${i + 1}`) : (en ? `OT${i - 3}` : `הא${i - 3}`));
  return (
    <div className="overflow-x-auto">
      <table className="w-full">
        <thead>
          <tr className="text-xs font-black uppercase tracking-widest text-[#8aaac8] border-b border-white/[0.06]">
            <th className={`py-2 ${en ? 'text-left' : 'text-right'}`}>{en ? 'Player' : 'שחקן'}</th>
            <th className="py-2 text-center w-10">#</th>
            {hasQuarters && Array.from({ length: quarterCount }, (_, i) => <th key={i} className="py-2 text-center w-9">{qLabel(i)}</th>)}
            <th className="py-2 text-center w-10">{T('נק׳')}</th>
            {hasTwo && <th className="py-2 text-center w-10">2PT</th>}
            <th className="py-2 text-center w-10">3PT</th>
            <th className="py-2 text-center w-10">{en ? 'F' : 'עב'}</th>
          </tr>
        </thead>
        <tbody>
          {players.map((row, i) => (
            <tr key={i} className="border-b border-white/[0.04] last:border-0">
              <td className={`py-2 text-sm font-bold text-white whitespace-nowrap ${en ? 'text-left' : 'text-right'}`}>
                <Link href={row.player ? `/players/${row.player.id}` : '#'} className="hover:text-orange-400 transition-colors">
                  {row.player ? displayName(row.player.name, lang) : '—'}
                </Link>
              </td>
              <td className="py-2 text-center text-sm text-[#8aaac8] font-stats tabular-nums">{row.player?.jersey_number ?? '—'}</td>
              {hasQuarters && Array.from({ length: quarterCount }, (_, qi) => (
                <td key={qi} className="py-2 text-center font-stats text-sm text-[#c0d4e8] tabular-nums">{row.quarter_points?.[qi] ?? '·'}</td>
              ))}
              <td className="py-2 text-center font-stats text-base font-black text-orange-400 tabular-nums">{row.points}</td>
              {hasTwo && <td className="py-2 text-center font-stats text-sm font-bold text-[#c0d4e8] tabular-nums">{row.two_pointers ?? '·'}</td>}
              <td className="py-2 text-center font-stats text-sm font-bold text-[#e0c97a] tabular-nums">{row.three_pointers}</td>
              <td className="py-2 text-center font-stats text-sm font-bold text-red-400 tabular-nums">{row.fouls}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const HE_DAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
const EN_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function normalize(s: string) {
  return s.replace(/["""''`״׳]/g, '').replace(/\s+/g, ' ').trim();
}

// A forfeit is recorded as 20:0 — treat that score as technical even when the
// sheet never set the flag, so the badge matches the results page.
const isTechniScore = (sh: number, sa: number) =>
  (sh === 20 && sa === 0) || (sh === 0 && sa === 20);

type StandingRow = {
  name: string; rank: number; wins: number; losses: number;
  diff: number; pts: number; games: number; pf: number; pa: number;
};

function findStat(standings: StandingRow[], name: string): StandingRow | undefined {
  const normName = normalize(name);
  return standings.find(s =>
    s.name === name || normalize(s.name) === normName ||
    normName.includes(normalize(s.name)) || normalize(s.name).includes(normName)
  );
}

export default async function GamePreviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ round: string; home: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { round: roundStr, home: homeEncoded } = await params;
  // The current season, or an archived one via ?season= (links from archive
  // pages carry it). Every lookup below — the fixture, standings, games — uses it.
  const { viewing: season } = await resolveSeasonFromParams(await searchParams);
  const round = parseInt(roundStr, 10);
  const homeTeam = decodeURIComponent(homeEncoded);
  const lang = await getLang();
  const T = (he: string) => st(he, lang);
  const en = lang === 'en';

  // Fetch teams up-front so we can resolve the URL home-team name to its
  // canonical form. This lets the lookup survive admin renames — e.g. the
  // URL says "שועלי אדיס אשדוד" but the schedule still has "אדיס אשדוד".
  const teams = await getTeams();
  const resolveTeamName = makeNameResolver(teams.map(t => ({ id: t.id, name: t.name })));
  const canonicalHome = resolveTeamName(homeTeam);

  // This season's fixture — not last season's (a new season reuses the same
  // round numbers and home teams with different opponents).
  const schedule = await getSeasonSchedule(season);
  const game = schedule.find(
    (g) => g.round === round && normalize(resolveTeamName(g.homeTeam)) === normalize(canonicalHome),
  );
  if (!game) notFound();

  // Fetch logos + standings + Supabase game details in parallel.
  //
  // Note: we deliberately do NOT filter by `game_date`. The DB row's
  // `game_date` can drift from the season schedule's date after a
  // reschedule (the row keeps its old date until the next Excel sync), so
  // a date filter would silently miss the row and the time/location entered
  // in admin would never appear here. Instead we filter by team pair, which
  // is unique per matchup per round and survives date drifts.
  const [standingsRes, dbGamesRes, resultRes] = await Promise.all([
    supabaseAdmin.from('standings').select('name,rank,wins,losses,diff,pts,games,pf,pa').eq('season', season).order('rank'),
    supabaseAdmin
      .from('games')
      .select('id,game_time,location,game_date,video_url,home_quarters,away_quarters,home_team:teams!games_home_team_id_fkey(name),away_team:teams!games_away_team_id_fkey(name)')
      .eq('season', season)
      .order('game_date', { ascending: false }),
    supabaseAdmin
      .from('game_results')
      .select('round,home_team,away_team,home_score,away_score,techni')
      .eq('season', season)
      .eq('round', round),
  ]);

  // Logo map
  const logoMap: Record<string, string | null> = {};
  for (const t of teams) logoMap[normalize(t.name)] = t.logo_url;

  // Resolve schedule names to the canonical admin Teams tab name (and use
  // those for display + logo lookup). Matching against game_results /
  // games tables stays on the schedule name, since those rows still hold
  // the cached text — the resolver only affects what users see.
  const resolveName = makeNameResolver(teams.map(t => ({ id: t.id, name: t.name })));
  const homeDisplayName = resolveName(game.homeTeam);
  const awayDisplayName = resolveName(game.awayTeam);
  const homeLogo = logoMap[normalize(homeDisplayName)] ?? logoMap[normalize(game.homeTeam)] ?? null;
  const awayLogo = logoMap[normalize(awayDisplayName)] ?? logoMap[normalize(game.awayTeam)] ?? null;

  // Standings — look up by canonical name so a renamed team's row is found
  // whether the schedule still uses the old name or the standings cache
  // uses the new one.
  const standings = (standingsRes.data ?? []) as StandingRow[];
  const homeStats =
    findStat(standings, homeDisplayName) ?? findStat(standings, game.homeTeam);
  const awayStats =
    findStat(standings, awayDisplayName) ?? findStat(standings, game.awayTeam);

  // Time + location from Supabase games table — match by team pair.
  // Rows are ordered by game_date desc, so .find() picks the newest row
  // if (rarely) more than one row exists for the same matchup.
  let gameTime: string | null = null;
  let gameLocation: string | null = null;
  let gameId: string | null = null;
  let videoUrl: string | null = null;
  let homeQuarters: number[] | null = null;
  let awayQuarters: number[] | null = null;
  const dbGames = (dbGamesRes.data ?? []) as unknown as {
    id: string;
    game_time: string;
    location: string;
    game_date: string;
    video_url: string | null;
    home_quarters: number[] | null;
    away_quarters: number[] | null;
    home_team: { name: string } | null;
    away_team: { name: string } | null;
  }[];
  // First, try to match by team pair AND the round's canonical date — handles
  // the case where the same matchup recurs across rounds (home/away swap, or
  // a rescheduled fixture leaves stale rows from earlier dates).
  // Names are compared in canonical form (resolver) so an admin rename
  // doesn't break the lookup (e.g. games row says "שועלי אדיס אשדוד" but
  // schedule still has "אדיס אשדוד" — both canonicalize to the same value).
  const canonicalHomeForMatch = normalize(resolveName(game.homeTeam));
  const canonicalAwayForMatch = normalize(resolveName(game.awayTeam));
  const teamPairMatches = dbGames.filter(
    g =>
      normalize(resolveName(g.home_team?.name ?? '')) === canonicalHomeForMatch &&
      normalize(resolveName(g.away_team?.name ?? '')) === canonicalAwayForMatch
  );
  const dbMatch =
    teamPairMatches.find(g => g.game_date === game.date) ?? teamPairMatches[0];
  if (dbMatch) {
    gameId       = dbMatch.id;
    const t = dbMatch.game_time;
    gameTime     = (t && t !== '00:00:00') ? t : null;
    const l = dbMatch.location;
    gameLocation = (l && l !== 'TBD') ? l : null;
    videoUrl     = dbMatch.video_url;
    const hq = dbMatch.home_quarters;
    const aq = dbMatch.away_quarters;
    if (Array.isArray(hq) && Array.isArray(aq) && hq.length >= 4 && hq.length === aq.length) {
      homeQuarters = hq;
      awayQuarters = aq;
    }
  }

  // Postponed flag + the admin's note on it (why it was postponed/stopped).
  // Its own query so a missing column (migration not run yet) can never take
  // the time/location lookup above down with it.
  let delayed = false;
  let delayNote: string | null = null;
  if (gameId) {
    const { data: delayRow, error: delayErr } = await supabaseAdmin
      .from('games')
      .select('delayed, delay_note')
      .eq('id', gameId)
      .maybeSingle();
    if (!delayErr && delayRow) {
      delayed = !!delayRow.delayed;
      delayNote = (delayRow.delay_note as string | null)?.trim() || null;
    }
  }

  // Result from game_results (matched by round + team pair)
  type ResultRow = {
    round: number; home_team: string; away_team: string;
    home_score: number; away_score: number; techni: boolean;
  };
  const resultRow = ((resultRes.data ?? []) as ResultRow[]).find(
    r =>
      normalize(resolveName(r.home_team)) === canonicalHomeForMatch &&
      normalize(resolveName(r.away_team)) === canonicalAwayForMatch
  );
  const isPlayed = !!resultRow;
  const homeScore = resultRow?.home_score ?? null;
  const awayScore = resultRow?.away_score ?? null;
  const techni = !!resultRow?.techni ||
    (homeScore != null && awayScore != null && isTechniScore(homeScore, awayScore));
  const homeWon = isPlayed && (homeScore as number) > (awayScore as number);
  const awayWon = isPlayed && (awayScore as number) > (homeScore as number);

  // Box score: per-game stats for THIS specific matchup. We query by
  // team-pair (home/away team_ids) rather than a single game_id so that
  // stats land regardless of which duplicate games row they were saved
  // against (Excel re-syncs leave behind multiple rows for the same
  // matchup; the admin tab and game preview can pick different ones).
  // If the same player has rows on multiple duplicate games rows, we
  // dedupe by player_id keeping the row with the highest total stats.
  type BoxRow = {
    player: { id: string; name: string; jersey_number: number | null };
    points: number;
    three_pointers: number;
    fouls: number;
    quarter_points: number[] | null;
    two_pointers: number | null;
    free_throws: number | null;
  };
  let homeBox: BoxRow[] = [];
  let awayBox: BoxRow[] = [];
  // Resolve via canonical name so renames don't break the team_id lookup.
  const homeTeamObj = teams.find(t => normalize(t.name) === normalize(homeDisplayName))
    ?? teams.find(t => normalize(t.name) === normalize(game.homeTeam));
  const awayTeamObj = teams.find(t => normalize(t.name) === normalize(awayDisplayName))
    ?? teams.find(t => normalize(t.name) === normalize(game.awayTeam));
  if (isPlayed && homeTeamObj && awayTeamObj) {
    type PgsRow = {
      points: number; three_pointers: number; fouls: number;
      quarter_points: number[] | null; two_pointers: number | null; free_throws: number | null;
      player: { id: string; name: string; jersey_number: number | null; team_id: string | null }
             | { id: string; name: string; jersey_number: number | null; team_id: string | null }[]
             | null;
    };

    // Find every games row for this matchup (covers Excel-sync duplicates).
    const { data: matchingGames } = await supabaseAdmin
      .from('games')
      .select('id')
      .eq('season', season)
      .eq('home_team_id', homeTeamObj.id)
      .eq('away_team_id', awayTeamObj.id);
    const gameIds = ((matchingGames ?? []) as { id: string }[]).map(g => g.id);

    // Then pull game_stats for any of those games, in one query.
    const { data: pgs } = gameIds.length
      ? await supabaseAdmin
          .from('game_stats')
          .select('points,three_pointers,fouls,quarter_points,two_pointers,free_throws,player:players(id,name,jersey_number,team_id)')
          .eq('season', season)
          .in('game_id', gameIds)
          .or('points.gt.0,three_pointers.gt.0,fouls.gt.0')
      : { data: [] as PgsRow[] };

    const playerOf = (p: PgsRow['player']) =>
      Array.isArray(p) ? (p[0] ?? null) : p;

    // Dedupe by player_id, keep the row with highest total stats
    const bestByPlayer = new Map<string, { row: PgsRow; player: { id: string; name: string; jersey_number: number | null; team_id: string | null }; total: number }>();
    for (const r of (pgs ?? []) as PgsRow[]) {
      const pl = playerOf(r.player);
      if (!pl) continue;
      const total = (r.points ?? 0) + (r.three_pointers ?? 0) + (r.fouls ?? 0);
      const existing = bestByPlayer.get(pl.id);
      if (!existing || total > existing.total) {
        bestByPlayer.set(pl.id, { row: r, player: pl, total });
      }
    }
    const rows = Array.from(bestByPlayer.values())
      .sort((a, b) => (b.row.points ?? 0) - (a.row.points ?? 0));

    const toBox = (r: typeof rows[number]): BoxRow => ({
      player: { id: r.player.id, name: r.player.name, jersey_number: r.player.jersey_number },
      points: r.row.points ?? 0,
      three_pointers: r.row.three_pointers ?? 0,
      fouls: r.row.fouls ?? 0,
      quarter_points: r.row.quarter_points ?? null,
      two_pointers: r.row.two_pointers ?? null,
      free_throws: r.row.free_throws ?? null,
    });

    homeBox = rows.filter(r => r.player.team_id === homeTeamObj.id).map(toBox);
    awayBox = rows.filter(r => r.player.team_id === awayTeamObj.id).map(toBox);
  }

  // Prefer the real scheduled date from the DB games row (admin-editable, so
  // it reflects postponements) over the static per-round date. Time and
  // location already come from this same row — the date should too, otherwise
  // a rescheduled game shows the stale round date next to its updated time.
  const dbIso = dbMatch?.game_date ? dbMatch.game_date.slice(0, 10) : null;
  const toDmy = (iso: string) => { const [y, m, d] = iso.split('-'); return `${d}.${m}.${y.slice(2)}`; };
  const dateStr    = dbIso ? toDmy(dbIso) : (roundDatesForSeason(season, schedule)[round] ?? toDmy(game.date));
  const dowDate    = dbIso ?? game.date;
  const dayOfWeek  = dowDate
    ? (en ? EN_DAYS[new Date(dowDate).getDay()] : HE_DAYS[new Date(dowDate).getDay()])
    : '';
  const divLabel   = game.division === 'North' ? T('מחוז צפון') : T('מחוז דרום');
  const divColor   = game.division === 'North' ? 'text-blue-400' : 'text-orange-400';
  const divBg      = game.division === 'North' ? 'bg-blue-500/10 border-blue-500/30' : 'bg-orange-500/10 border-orange-500/30';

  const rankColor = (rank?: number) =>
    rank === 1 ? '#e0c97a' : rank === 2 ? '#b0b8c8' : rank === 3 ? '#c87d3a' : '#8aaac8';

  return (
    <div className="space-y-6" dir={en ? 'ltr' : 'rtl'}>
      {/* Back */}
      <Link href="/" className="inline-flex items-center gap-1.5 text-sm text-[#5a7a9a] hover:text-orange-400 transition-colors">
        {en ? '← Back to Home' : '← חזרה לדף הבית'}
      </Link>

      {/* Badges */}
      <div className="flex items-center gap-3">
        <span className="rounded-xl border border-orange-500/30 bg-orange-500/10 px-3 py-1.5 text-base font-black text-orange-400">
          {T('מחזור')} {round}
        </span>
        <span className={`rounded-xl border px-3 py-1.5 text-base font-black ${divColor} ${divBg}`}>
          {divLabel}
        </span>
      </div>

      {/* Postponed-game notice — with the admin's note when there is one */}
      {delayed && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/[0.07] px-5 py-4">
          <span className="text-xl leading-none">⏱️</span>
          <div className="min-w-0">
            <p className="text-sm font-black text-amber-300">{en ? 'Postponed game' : 'משחק דחוי'}</p>
            {delayNote && <p className="mt-1 break-words text-sm font-bold text-[#e8edf5]">{delayNote}</p>}
          </div>
        </div>
      )}

      {/* Main matchup card */}
      <div className="rounded-2xl border border-white/[0.07] bg-white/[0.04] overflow-hidden">
        <div className="border-b border-white/[0.06] bg-white/[0.02] px-6 py-3 flex items-center justify-between">
          <p className="text-base font-bold text-[#8aaac8]">
            {dayOfWeek && <span className="font-black text-white">{en ? `${dayOfWeek} · ` : `יום ${dayOfWeek} · `}</span>}
            {dateStr}
          </p>
          <span className={`rounded-full border px-3 py-0.5 text-xs font-bold ${
            isPlayed
              ? 'bg-green-500/10 border-green-500/20 text-green-400'
              : 'bg-orange-500/10 border-orange-500/20 text-orange-400'
          }`}>
            {isPlayed ? (en ? 'Final' : 'הסתיים') : (en ? 'Upcoming' : 'קרוב')}
          </span>
        </div>

        <div className="flex items-center justify-between gap-4 px-6 py-10 sm:py-12">
          {/* Home team */}
          <Link href={`/team/${encodeURIComponent(homeDisplayName)}`} className="group/team flex flex-col items-center gap-3 flex-1 hover:opacity-90 transition-opacity">
            {homeStats?.rank && (
              <span className="text-xs font-black" style={{ color: rankColor(homeStats.rank) }}>
                #{homeStats.rank}
              </span>
            )}
            <div className="h-20 w-20 sm:h-24 sm:w-24 rounded-full border-2 border-white/10 bg-white/[0.05] overflow-hidden flex items-center justify-center shadow-lg group-hover/team:border-orange-500/40 transition-colors">
              {homeLogo
                ? <img src={homeLogo} alt={T(homeDisplayName)} className="h-full w-full object-cover" />
                : <span className="text-3xl font-black text-[#4a6a8a]">{[...T(game.homeTeam)].find(c => c.trim()) ?? '?'}</span>
              }
            </div>
            <div className="text-center">
              <p className={`text-base font-black leading-tight group-hover/team:text-orange-400 transition-colors ${homeWon ? 'text-orange-400' : 'text-white'}`}>{T(homeDisplayName)}</p>
              <p className="mt-0.5 text-xs text-[#5a7a9a]">{en ? 'Home Team' : 'קבוצת בית'}</p>
            </div>
          </Link>

          {/* Final score or VS */}
          {isPlayed ? (
            <div className="shrink-0 flex flex-col items-center gap-1">
              <div className="flex items-center gap-2">
                <span className={`font-stats text-4xl sm:text-5xl font-black tabular-nums ${homeWon ? 'text-orange-400' : 'text-[#5a7a9a]'}`}>{homeScore}</span>
                <span className="text-[#5a7a9a] font-black text-2xl">:</span>
                <span className={`font-stats text-4xl sm:text-5xl font-black tabular-nums ${awayWon ? 'text-orange-400' : 'text-[#5a7a9a]'}`}>{awayScore}</span>
              </div>
              {techni && (
                <p className="text-[10px] font-black tracking-wide text-red-400">🔴 {T('הפסד טכני')}</p>
              )}
            </div>
          ) : (
            <span className="text-2xl font-black text-[#2a4a6a] shrink-0">VS</span>
          )}

          {/* Away team */}
          <Link href={`/team/${encodeURIComponent(awayDisplayName)}`} className="group/team flex flex-col items-center gap-3 flex-1 hover:opacity-90 transition-opacity">
            {awayStats?.rank && (
              <span className="text-xs font-black" style={{ color: rankColor(awayStats.rank) }}>
                #{awayStats.rank}
              </span>
            )}
            <div className="h-20 w-20 sm:h-24 sm:w-24 rounded-full border-2 border-white/10 bg-white/[0.05] overflow-hidden flex items-center justify-center shadow-lg group-hover/team:border-orange-500/40 transition-colors">
              {awayLogo
                ? <img src={awayLogo} alt={T(awayDisplayName)} className="h-full w-full object-cover" />
                : <span className="text-3xl font-black text-[#4a6a8a]">{[...T(game.awayTeam)].find(c => c.trim()) ?? '?'}</span>
              }
            </div>
            <div className="text-center">
              <p className={`text-base font-black leading-tight group-hover/team:text-orange-400 transition-colors ${awayWon ? 'text-orange-400' : 'text-white'}`}>{T(awayDisplayName)}</p>
              <p className="mt-0.5 text-xs text-[#5a7a9a]">{en ? 'Away Team' : 'קבוצת חוץ'}</p>
            </div>
          </Link>
        </div>
      </div>

      {/* Game info row */}
      <div className="grid grid-cols-3 gap-4">
        <div className="rounded-2xl border border-white/[0.07] bg-white/[0.04] p-5">
          <p className="mb-1 text-xs font-semibold uppercase tracking-widest text-[#5a7a9a]">📅 {en ? 'Date' : 'תאריך'}</p>
          <p className="text-lg font-black text-white">{dateStr}</p>
          {dayOfWeek && <p className="mt-0.5 text-xs text-[#8aaac8]">{en ? dayOfWeek : `יום ${dayOfWeek}`}</p>}
        </div>
        <div className="rounded-2xl border border-white/[0.07] bg-white/[0.04] p-5">
          <p className="mb-1 text-xs font-semibold uppercase tracking-widest text-[#5a7a9a]">⏰ {en ? 'Time' : 'שעה'}</p>
          {gameTime
            ? <p className="text-lg font-black text-white">{gameTime.slice(0, 5)}</p>
            : <><p className="text-lg font-black text-[#3a5a7a]">TBD</p><p className="mt-0.5 text-xs text-[#3a5a7a]">{T('טרם נקבע')}</p></>
          }
        </div>
        <div className="rounded-2xl border border-white/[0.07] bg-white/[0.04] p-5">
          <p className="mb-1 text-xs font-semibold uppercase tracking-widest text-[#5a7a9a]">📍 {en ? 'Location' : 'מיקום'}</p>
          {gameLocation
            ? <p className="text-lg font-black text-white">{displayName(gameLocation, lang)}</p>
            : <><p className="text-lg font-black text-[#3a5a7a]">{en ? 'Coming soon' : 'יתווסף בקרוב'}</p><p className="mt-0.5 text-xs text-[#3a5a7a]">{T('טרם נקבע')}</p></>
          }
        </div>
      </div>

      {/* Stats comparison */}
      {(homeStats || awayStats) && (
        <div className="rounded-2xl border border-white/[0.07] bg-white/[0.04] overflow-hidden">
          <div className="border-b border-white/[0.06] px-5 py-4">
            <h2 className="text-base font-black text-white">📊 {en ? 'Team Comparison' : 'השוואת קבוצות'}</h2>
          </div>

          {/* Column headers */}
          <div className="grid grid-cols-3 border-b border-white/[0.05] px-5 py-2.5 text-xs font-black uppercase tracking-widest text-[#8aaac8]">
            <span className={en ? 'text-left' : 'text-right'}>{T(homeDisplayName)}</span>
            <span className="text-center">{en ? 'Stat' : 'סטט'}</span>
            <span className={en ? 'text-right' : 'text-left'}>{T(awayDisplayName)}</span>
          </div>

          {[
            { label: en ? 'G (Wins)' : 'מ׳ (ניצחונות)', home: homeStats ? (en ? `${homeStats.wins}W / ${homeStats.losses}L` : `${homeStats.wins}נ / ${homeStats.losses}ה`) : '—', away: awayStats ? (en ? `${awayStats.wins}W / ${awayStats.losses}L` : `${awayStats.wins}נ / ${awayStats.losses}ה`) : '—', rtl: !en },
            { label: en ? 'League Points' : 'נקודות ליגה', home: homeStats?.pts  != null ? String(homeStats.pts)  : '—', away: awayStats?.pts  != null ? String(awayStats.pts)  : '—' },
            { label: en ? 'Point Diff' : 'הפרש נקודות', home: homeStats?.diff != null ? (homeStats.diff > 0 ? `+${homeStats.diff}` : String(homeStats.diff)) : '—', away: awayStats?.diff != null ? (awayStats.diff > 0 ? `+${awayStats.diff}` : String(awayStats.diff)) : '—' },
            { label: en ? 'PPG' : 'ממוצע נק׳ למשחק', home: homeStats?.games ? (homeStats.pf / homeStats.games).toFixed(1) : '—', away: awayStats?.games ? (awayStats.pf / awayStats.games).toFixed(1) : '—' },
            { label: en ? 'OPP PPG' : 'ממוצע ספיגה', home: homeStats?.games ? (homeStats.pa / homeStats.games).toFixed(1) : '—', away: awayStats?.games ? (awayStats.pa / awayStats.games).toFixed(1) : '—' },
          ].map(({ label, home, away, rtl }) => (
            <div key={label} className="grid grid-cols-3 border-b border-white/[0.04] px-5 py-3.5 last:border-0">
              <span dir={rtl ? 'rtl' : 'ltr'} className={`text-base font-black text-white ${en ? 'text-left' : 'text-right'}`}>{home}</span>
              <span className="text-center text-xs font-semibold text-[#5a7a9a] self-center">{label}</span>
              <span dir={rtl ? 'rtl' : 'ltr'} className={`text-base font-bold text-[#c8d8e8] ${en ? 'text-right' : 'text-left'}`}>{away}</span>
            </div>
          ))}
        </div>
      )}

      {/* Box score — per-player stats for finished games */}
      {isPlayed && (
        <div id="box-score" className="scroll-mt-24 rounded-2xl border border-white/[0.07] bg-white/[0.04] overflow-hidden">
          <div className="border-b border-white/[0.06] px-5 py-4">
            <h2 className="text-base font-black text-white">📋 {en ? 'Box Score' : 'גיליון סטטיסטיקה'}</h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x md:divide-x-reverse divide-white/[0.05]">
            {/* Home team box */}
            <div className="p-4">
              <div className="mb-3 flex items-center gap-2">
                {homeLogo
                  ? <img src={homeLogo} alt={T(homeDisplayName)} className="h-8 w-8 shrink-0 rounded-full border border-white/10 object-cover" />
                  : <div className="h-8 w-8 shrink-0 rounded-full bg-[#1a2e45] border border-white/10 flex items-center justify-center text-[10px] font-black text-[#3a5a7a]">{[...T(game.homeTeam)].find(c => c.trim()) ?? '?'}</div>
                }
                <p className={`text-base font-black ${homeWon ? 'text-orange-400' : 'text-white'}`}>{T(homeDisplayName)}</p>
                <span className={`ml-auto font-stats text-3xl font-black tabular-nums ${homeWon ? 'text-orange-400' : 'text-[#8aaac8]'}`}>{homeScore}</span>
              </div>
              <LeagueBoxTable players={homeBox} en={en} lang={lang} />
            </div>

            {/* Away team box */}
            <div className="p-4">
              <div className="mb-3 flex items-center gap-2">
                {awayLogo
                  ? <img src={awayLogo} alt={T(awayDisplayName)} className="h-8 w-8 shrink-0 rounded-full border border-white/10 object-cover" />
                  : <div className="h-8 w-8 shrink-0 rounded-full bg-[#1a2e45] border border-white/10 flex items-center justify-center text-[10px] font-black text-[#3a5a7a]">{[...T(game.awayTeam)].find(c => c.trim()) ?? '?'}</div>
                }
                <p className={`text-base font-black ${awayWon ? 'text-orange-400' : 'text-white'}`}>{T(awayDisplayName)}</p>
                <span className={`ml-auto font-stats text-3xl font-black tabular-nums ${awayWon ? 'text-orange-400' : 'text-[#8aaac8]'}`}>{awayScore}</span>
              </div>
              <LeagueBoxTable players={awayBox} en={en} lang={lang} />
            </div>
          </div>

          {/* Line score — quarter-by-quarter, nested inside the box-score card */}
          {homeQuarters && awayQuarters && (() => {
            const periods = homeQuarters.length;
            const homeSum = homeQuarters.reduce((s, n) => s + (n ?? 0), 0);
            const awaySum = awayQuarters.reduce((s, n) => s + (n ?? 0), 0);
            const label = (i: number) => {
              if (i < 4) return en ? `Q${i + 1}` : `ר${i + 1}`;
              const otIdx = i - 3;
              return en
                ? `OT${periods - 4 > 1 ? otIdx : ''}`
                : `הארכה${periods - 4 > 1 ? ' ' + otIdx : ''}`;
            };
            return (
              <div className="border-t border-white/[0.06]">
                <div className="border-b border-white/[0.06] px-5 py-3">
                  <h3 className="text-sm font-black text-[#8aaac8]">📈 {en ? 'Line Score' : 'תוצאות לפי רבעים'}</h3>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-xs font-black uppercase tracking-widest text-[#8aaac8] border-b border-white/[0.06]">
                        <th className={`px-5 py-3 ${en ? 'text-left' : 'text-right'}`}>{en ? 'Team' : 'קבוצה'}</th>
                        {Array.from({ length: periods }, (_, i) => (
                          <th key={i} className="px-3 py-3 text-center w-12">{label(i)}</th>
                        ))}
                        <th className="px-5 py-3 text-center w-16">{en ? 'Total' : 'סה״כ'}</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr className="border-b border-white/[0.04]">
                        <td className={`px-5 py-3 font-black ${homeWon ? 'text-orange-400' : 'text-white'} ${en ? 'text-left' : 'text-right'}`}>
                          {T(homeDisplayName)}
                        </td>
                        {homeQuarters.map((q, i) => (
                          <td key={i} className="px-3 py-3 text-center font-stats text-base font-bold text-[#c8d8e8] tabular-nums">{q}</td>
                        ))}
                        <td className={`px-5 py-3 text-center font-stats text-lg font-black tabular-nums ${homeWon ? 'text-orange-400' : 'text-[#8aaac8]'}`}>{homeSum}</td>
                      </tr>
                      <tr>
                        <td className={`px-5 py-3 font-black ${awayWon ? 'text-orange-400' : 'text-white'} ${en ? 'text-left' : 'text-right'}`}>
                          {T(awayDisplayName)}
                        </td>
                        {awayQuarters.map((q, i) => (
                          <td key={i} className="px-3 py-3 text-center font-stats text-base font-bold text-[#c8d8e8] tabular-nums">{q}</td>
                        ))}
                        <td className={`px-5 py-3 text-center font-stats text-lg font-black tabular-nums ${awayWon ? 'text-orange-400' : 'text-[#8aaac8]'}`}>{awaySum}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })()}

          {/* Top scorer highlight */}
          {(() => {
            const all = [...homeBox.map(r => ({ ...r, side: 'home' as const })), ...awayBox.map(r => ({ ...r, side: 'away' as const }))];
            const top = all.sort((a, b) => b.points - a.points)[0];
            if (!top || top.points === 0 || !top.player) return null;
            const teamName = top.side === 'home' ? game.homeTeam : game.awayTeam;
            return (
              <div className="border-t border-white/[0.06] bg-orange-500/[0.04] px-5 py-3 flex items-center gap-2 text-sm">
                <span className="text-base">🏆</span>
                <span className="font-bold text-[#8aaac8]">{en ? 'Top Scorer:' : 'מוביל הסלים:'}</span>
                <Link href={`/players/${top.player.id}`} className="font-black text-white hover:text-orange-400 transition-colors">
                  {displayName(top.player.name, lang)}
                </Link>
                <span className="text-[#5a7a9a]">·</span>
                <span className="text-[#5a7a9a] text-xs">{T(teamName)}</span>
                <span className="ml-auto font-stats font-black text-orange-400 text-lg">{top.points}</span>
              </div>
            );
          })()}
        </div>
      )}

      {/* Video link */}
      {videoUrl && (
        <a
          href={videoUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center justify-center gap-2 rounded-2xl border border-orange-500/30 bg-orange-500/10 px-5 py-3 text-sm font-bold text-orange-400 hover:bg-orange-500/20 transition-colors"
        >
          🎬 {en ? 'Watch Game Video' : 'צפה בסרטון המשחק'}
        </a>
      )}
    </div>
  );
}
