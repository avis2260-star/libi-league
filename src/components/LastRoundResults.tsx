// ── LastRoundResults — server component shown on the home page ────────────
// Displays the most recently completed round of league games. Reads
// `game_results` from Supabase, picks the highest-numbered round, and
// renders the games grouped by division with the same dark-blue card
// style used elsewhere on the site.

import Link from 'next/link';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { getTeams } from '@/lib/supabase';
import { getLang, st } from '@/lib/get-lang';
import { makeNameResolver } from '@/lib/team-name-resolver';
import { getCurrentSeason } from '@/lib/current-season';
import { getSeasonSchedule } from '@/lib/season-schedule';
import { roundDatesForSeason } from '@/lib/schedule-format';
import { roundLeaders, type Leader, type RoundLeaders, type RoundStatLine } from '@/lib/round-leaders';

type ResultRow = {
  round: number;
  date: string;
  home_team: string;
  away_team: string;
  home_score: number;
  away_score: number;
  techni: boolean;
  division: 'North' | 'South' | string | null;
};

function norm(s: string) {
  return s.replace(/["""''`״׳]/g, '').replace(/\s+/g, ' ').trim();
}
function lcNorm(s: string) {
  return norm(s).toLowerCase();
}
function findLogo(name: string, logos: Record<string, string | null>): string | null {
  return (
    logos[norm(name)] ??
    Object.entries(logos).find(([k]) => lcNorm(k) === lcNorm(name))?.[1] ??
    null
  );
}

const isTechniScore = (sh: number, sa: number) =>
  (sh === 20 && sa === 0) || (sh === 0 && sa === 20);

// ── Team logo bubble (same look as ResultsContent) ───────────────────────
function TeamLogo({ name, displayName, url }: { name: string; displayName: string; url: string | null }) {
  if (url) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={url}
        alt={displayName}
        className="h-8 w-8 shrink-0 rounded-full border border-white/10 object-cover shadow-sm"
      />
    );
  }
  return (
    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/10 bg-[#1a2e45] text-[10px] font-black text-[#3a5a7a]">
      {[...displayName].find(c => /\S/.test(c)) ?? [...name].find(c => /\S/.test(c)) ?? '?'}
    </div>
  );
}

// ── Single-game card ─────────────────────────────────────────────────────
function GameCard({
  game,
  logos,
  T,
  resolveName,
  videoUrl,
  hasStats = false,
}: {
  game: ResultRow;
  logos: Record<string, string | null>;
  T: (he: string) => string;
  resolveName: (s: string) => string;
  videoUrl?: string | null;
  /** The game has a box score (player stats or a quarter breakdown). */
  hasStats?: boolean;
}) {
  const homeWins     = game.home_score > game.away_score;
  const awayWins     = game.away_score > game.home_score;
  const techni       = !!game.techni || isTechniScore(game.home_score, game.away_score);
  // Badge shows on each team that didn't win — covers single-side forfeit
  // (one badge) AND double forfeit / tied techni (badge on both).
  const techniOnHome = techni && !homeWins;
  const techniOnAway = techni && !awayWins;

  const homeName = resolveName(game.home_team);
  const awayName = resolveName(game.away_team);

  return (
    <div className="relative">
      {/* YouTube indicator — clickable, opens the video in a new tab.
         Sits OUTSIDE the card's <Link> so we don't nest <a> elements.
         On mobile: small tab centered on the top edge (avoids overlap with
         the team logos which are tight to the card edges on narrow screens).
         On desktop (sm+): top-left corner like the original design. */}
      {videoUrl && (
        <a
          href={videoUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={T('קיים סרטון משחק')}
          title={T('קיים סרטון משחק')}
          className="absolute z-10 flex items-center justify-center bg-red-600 shadow-md ring-1 ring-black/40 transition-transform hover:scale-110 hover:bg-red-500
            top-0 left-1/2 -translate-x-1/2 -translate-y-1/2 h-4 w-6 rounded-md
            sm:top-1.5 sm:left-1.5 sm:translate-x-0 sm:translate-y-0 sm:h-5 sm:w-7 sm:rounded-[5px] sm:ring-black/30"
        >
          <svg viewBox="0 0 24 24" className="h-2.5 w-2.5 sm:h-3 sm:w-3 text-white" fill="currentColor" aria-hidden="true">
            <path d="M8 5v14l11-7z" />
          </svg>
        </a>
      )}
    <Link
      href={`/games/${game.round}/${encodeURIComponent(homeName)}${hasStats ? '#box-score' : ''}`}
      title={hasStats ? T('קיים גיליון סטטיסטיקה למשחק') : undefined}
      className="group grid grid-cols-[1fr_auto_1fr] items-center gap-2 rounded-xl border border-white/[0.07] bg-white/[0.04] px-3 py-2.5 transition hover:-translate-y-0.5 hover:border-orange-500/40 hover:bg-orange-500/[0.04] cursor-pointer"
    >
      {/* Home */}
      <div className="flex min-w-0 items-center justify-end gap-2">
        <TeamLogo name={homeName} displayName={T(homeName)} url={findLogo(homeName, logos) ?? findLogo(game.home_team, logos)} />
        <div className="min-w-0 text-right">
          <p
            className={`break-words text-sm font-bold leading-tight transition-colors group-hover:text-orange-400 font-heading ${
              homeWins ? 'text-white' : 'text-[#8aaac8]'
            }`}
          >
            {T(homeName)}
          </p>
          {techniOnHome && (
            <p className="mt-0.5 text-[10px] font-black text-red-400">{T('🔴 הפסד טכני')}</p>
          )}
        </div>
      </div>

      {/* Score — no dir override: in RTL the home_score sits next to the
         home team (right side); in LTR it sits next to home team (left). */}
      <div className="min-w-[72px] shrink-0 rounded-lg bg-black/40 px-2.5 py-2 text-center">
        <div className="flex items-center justify-center gap-1.5">
          <span
            className={`font-stats text-2xl font-black tabular-nums ${
              homeWins ? 'text-orange-400' : 'text-[#8aaac8]'
            }`}
          >
            {game.home_score}
          </span>
          <span className="font-stats text-lg font-black text-[#8aaac8]">:</span>
          <span
            className={`font-stats text-2xl font-black tabular-nums ${
              !homeWins ? 'text-orange-400' : 'text-[#8aaac8]'
            }`}
          >
            {game.away_score}
          </span>
        </div>
        {techni && (
          <p className="mt-0.5 text-[8px] font-bold tracking-wide text-red-400">{T('טכני *')}</p>
        )}
        {hasStats && (
          <p
            className="mt-1 inline-flex items-center gap-0.5 whitespace-nowrap rounded bg-orange-500/15 px-1.5 py-px text-[10px] font-black text-orange-300 transition-colors group-hover:bg-orange-500/25"
            aria-label={T('קיים גיליון סטטיסטיקה למשחק')}
          >
            📊 {T('סטטיסטיקה')}
          </p>
        )}
      </div>

      {/* Away */}
      <div className="flex min-w-0 items-center justify-start gap-2">
        <div className="min-w-0 text-left">
          <p
            className={`break-words text-sm font-bold leading-tight transition-colors group-hover:text-orange-400 font-heading ${
              !homeWins ? 'text-white' : 'text-[#8aaac8]'
            }`}
          >
            {T(awayName)}
          </p>
          {techniOnAway && (
            <p className="mt-0.5 text-[10px] font-black text-red-400">{T('🔴 הפסד טכני')}</p>
          )}
        </div>
        <TeamLogo name={awayName} displayName={T(awayName)} url={findLogo(awayName, logos) ?? findLogo(game.away_team, logos)} />
      </div>
    </Link>
    </div>
  );
}

// ── Round leaders (points / 3-pointers / fouls) ──────────────────────────
// From the player stat lines of the round's games. Ties share the card
// (first two names, then "+N"); a category with no values is left out.
const MAX_TIED = 5; // tied leaders listed by name on a card

function RoundLeadersStrip({
  leaders, teamById, T, en, gamesWithStats, gamesInRound,
}: {
  leaders: RoundLeaders;
  teamById: Map<string, { id: string; name: string; logo_url: string | null }>;
  T: (he: string) => string;
  en: boolean;
  gamesWithStats: number;
  gamesInRound: number;
}) {
  const cards: { key: string; icon: string; label: string; unit: string; leader: Leader; tone: string }[] = [
    { key: 'pts', icon: '🏀', label: T('מוביל הנקודות'), unit: T('נק׳'), leader: leaders.points, tone: 'text-orange-400' },
    { key: '3pt', icon: '🎯', label: T('מוביל השלשות'), unit: T('שלשות'), leader: leaders.threes, tone: 'text-[#e0c97a]' },
    { key: 'pf', icon: '⚠️', label: T('מוביל העבירות'), unit: T('עבירות'), leader: leaders.fouls, tone: 'text-red-400' },
  ];
  const shown = cards.filter((c) => c.leader);
  const partial = gamesWithStats > 0 && gamesWithStats < gamesInRound;

  return (
    <div className="mb-5 rounded-2xl border border-white/[0.07] bg-white/[0.03] p-3">
      <div className="mb-2.5 flex flex-wrap items-baseline gap-x-2 px-1">
        <h3 className="text-sm font-black text-[#e0c97a] font-heading">🏆 {T('מובילי המחזור')}</h3>
        {partial && (
          <span className="text-[11px] font-bold text-[#5a7a9a]">
            {en
              ? `based on ${gamesWithStats} of ${gamesInRound} games with stats`
              : `לפי ${gamesWithStats} מתוך ${gamesInRound} משחקים עם סטטיסטיקה`}
          </span>
        )}
      </div>
      <div className={`grid grid-cols-1 gap-2 ${shown.length === 3 ? 'sm:grid-cols-3' : shown.length === 2 ? 'sm:grid-cols-2' : ''}`}>
        {shown.map(({ key, icon, label, unit, leader, tone }) => {
          const players = leader!.players;
          const tied = players.length > 1;
          const teamOf = (teamId: string | null) => (teamId ? teamById.get(teamId) : undefined);
          // One leader: their photo, else their team's logo. A tie: the
          // category icon — one player's picture would credit one team.
          const first = players[0];
          const img = tied ? null : first.photo_url ?? teamOf(first.team_id)?.logo_url ?? null;
          // A tie lists every tied player with their team (up to MAX_TIED;
          // any beyond that are named in the "+N" tooltip).
          const listed = players.slice(0, MAX_TIED);
          const extra = players.length - listed.length;
          const hidden = players.slice(listed.length)
            .map((pl) => `${pl.name}${teamOf(pl.team_id) ? ` (${T(teamOf(pl.team_id)!.name)})` : ''}`)
            .join(', ');
          return (
            <div key={key} className={`flex gap-3 rounded-xl border border-white/[0.06] bg-black/20 px-3 py-2.5 ${tied ? 'items-start' : 'items-center'}`}>
              {img ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={img} alt={first.name} className="h-11 w-11 shrink-0 rounded-full border border-white/10 object-cover" />
              ) : (
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/10 bg-[#1a2e45] text-lg">{icon}</div>
              )}
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-bold text-[#8aaac8]">
                  {icon} {label}
                  {tied && <span className="ms-1 text-[#5a7a9a]">· {T('שוויון')} ({players.length})</span>}
                </p>
                {tied ? (
                  <ul className="mt-1 space-y-1">
                    {listed.map((pl) => (
                      <li key={pl.player_id} className="flex flex-wrap items-baseline gap-x-1.5 leading-tight">
                        <Link href={`/players/${pl.player_id}`} className="text-sm font-black text-white font-heading hover:text-orange-400 transition-colors">
                          {pl.name}
                        </Link>
                        {teamOf(pl.team_id) && (
                          <span className="text-[11px] font-bold text-[#5a7a9a]">{T(teamOf(pl.team_id)!.name)}</span>
                        )}
                      </li>
                    ))}
                    {extra > 0 && (
                      <li className="text-[11px] font-bold text-[#5a7a9a] cursor-help" title={hidden}>
                        <span dir="ltr">+{extra}</span> {T('נוספים')}
                      </li>
                    )}
                  </ul>
                ) : (
                  <>
                    <p className="break-words text-sm font-black leading-tight text-white font-heading">
                      <Link href={`/players/${first.player_id}`} className="hover:text-orange-400 transition-colors">{first.name}</Link>
                    </p>
                    {teamOf(first.team_id) && (
                      <p className="truncate text-[11px] font-bold text-[#5a7a9a]">{T(teamOf(first.team_id)!.name)}</p>
                    )}
                  </>
                )}
              </div>
              <div className="shrink-0 text-center">
                <p className={`font-stats text-2xl font-black leading-none tabular-nums ${tone}`}>{leader!.value}</p>
                <p className="mt-0.5 text-[10px] font-bold text-[#8aaac8]">{unit}</p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── Section ──────────────────────────────────────────────────────────────
export default async function LastRoundResults() {
  const season = await getCurrentSeason();
  const [{ data: results }, { data: gamesWithVideos }, teams, lang, { data: seasonGames }] = await Promise.all([
    supabaseAdmin
      .from('game_results')
      .select('round,date,home_team,away_team,home_score,away_score,techni,division')
      .eq('season', season)
      .order('round', { ascending: false }),
    // Pull every games row that has a video URL set — we'll match by team
    // pair to mark the corresponding result card with a YouTube indicator.
    supabaseAdmin
      .from('games')
      .select('video_url,game_date,home_team:teams!games_home_team_id_fkey(name),away_team:teams!games_away_team_id_fkey(name)')
      .eq('season', season)
      .not('video_url', 'is', null)
      .order('game_date', { ascending: false }),
    getTeams(),
    getLang(),
    // This season's games rows (ids + quarters) — to tell which result cards
    // have a box score.
    supabaseAdmin
      .from('games')
      .select('id,home_quarters,away_quarters,home_team:teams!games_home_team_id_fkey(name),away_team:teams!games_away_team_id_fkey(name)')
      .eq('season', season),
  ]);
  const T = (he: string) => st(he, lang);
  const dir = lang === 'he' ? 'rtl' : 'ltr';

  const games = (results ?? []) as ResultRow[];
  if (games.length === 0) return null;

  const lastRound = games[0].round;
  const roundGames = games.filter(g => g.round === lastRound);

  // Group by division — fall back to a single bucket if division is missing
  const south = roundGames.filter(g => g.division === 'South');
  const north = roundGames.filter(g => g.division === 'North');
  const other = roundGames.filter(g => g.division !== 'South' && g.division !== 'North');

  // Logo lookup
  const logos: Record<string, string | null> = {};
  for (const t of teams) logos[norm(t.name)] = t.logo_url;

  // Team-name resolver — admin Teams tab is the single source of truth
  const resolveName = makeNameResolver(teams.map(t => ({ id: t.id, name: t.name })));

  // ── Video lookup: norm(home)|norm(away) → has video? ──────────────────
  // Iterating newest-first (rows already ordered by game_date desc) so that
  // if a team pair has multiple historical games, the most recent one wins.
  type GameVideoRow = {
    video_url: string | null;
    home_team: { name: string } | { name: string }[] | null;
    away_team: { name: string } | { name: string }[] | null;
  };
  const teamNameOf = (t: GameVideoRow['home_team']): string => {
    if (!t) return '';
    if (Array.isArray(t)) return t[0]?.name ?? '';
    return t.name ?? '';
  };
  const videoByPair = new Map<string, string>();
  for (const g of (gamesWithVideos ?? []) as GameVideoRow[]) {
    if (!g.video_url) continue;
    const home = lcNorm(teamNameOf(g.home_team));
    const away = lcNorm(teamNameOf(g.away_team));
    if (!home || !away) continue;
    // Newest-first ordering: keep the first url we see for any given pair
    if (!videoByPair.has(`${home}|${away}`)) videoByPair.set(`${home}|${away}`, g.video_url);
  }
  // ── Box-score lookup: which of this round's games have stats ──────────
  // Same matching as the game page: the season's games rows by team pair
  // (a home/away pair meets once per season), then any player stat line with
  // a value, or a quarter breakdown on the row.
  const pairOf = (home: string, away: string) => `${lcNorm(resolveName(home))}|${lcNorm(resolveName(away))}`;
  const roundPairs = new Set(roundGames.map((g) => pairOf(g.home_team, g.away_team)));
  const statsPairs = new Set<string>();
  const playerStatPairs = new Set<string>(); // games with player stat lines (leaders)
  const statLines: RoundStatLine[] = [];
  try {
    type StatGameRow = {
      id: string;
      home_quarters: number[] | null;
      away_quarters: number[] | null;
      home_team: GameVideoRow['home_team'];
      away_team: GameVideoRow['away_team'];
    };
    const pairById = new Map<string, string>();
    for (const g of (seasonGames ?? []) as unknown as StatGameRow[]) {
      const pair = pairOf(teamNameOf(g.home_team), teamNameOf(g.away_team));
      if (!roundPairs.has(pair)) continue;
      pairById.set(g.id, pair);
      if ((g.home_quarters?.length ?? 0) > 0 && (g.away_quarters?.length ?? 0) > 0) statsPairs.add(pair);
    }
    if (pairById.size > 0) {
      const { data: statRows } = await supabaseAdmin
        .from('game_stats')
        .select('game_id,player_id,points,three_pointers,fouls,player:players(id,name,team_id,photo_url)')
        .eq('season', season)
        .in('game_id', [...pairById.keys()])
        .or('points.gt.0,three_pointers.gt.0,fouls.gt.0');
      type StatRow = {
        game_id: string; player_id: string;
        points: number | null; three_pointers: number | null; fouls: number | null;
        player: { id: string; name: string; team_id: string | null; photo_url: string | null }
              | { id: string; name: string; team_id: string | null; photo_url: string | null }[] | null;
      };
      for (const r of (statRows ?? []) as unknown as StatRow[]) {
        const pair = pairById.get(r.game_id);
        if (!pair) continue;
        statsPairs.add(pair);
        playerStatPairs.add(pair);
        const pl = Array.isArray(r.player) ? r.player[0] : r.player;
        if (!pl) continue;
        statLines.push({
          player_id: pl.id, name: pl.name, team_id: pl.team_id, photo_url: pl.photo_url,
          points: r.points ?? 0, three_pointers: r.three_pointers ?? 0, fouls: r.fouls ?? 0,
        });
      }
    }
  } catch { /* stats are a bonus — the results still show */ }
  const hasStatsFor = (g: ResultRow) => statsPairs.has(pairOf(g.home_team, g.away_team));
  const leaders = roundLeaders(statLines);
  const teamById = new Map(teams.map((t) => [t.id, t]));

  const videoUrlFor = (g: ResultRow): string | null =>
    videoByPair.get(`${lcNorm(resolveName(g.home_team))}|${lcNorm(resolveName(g.away_team))}`) ??
    videoByPair.get(`${lcNorm(g.home_team)}|${lcNorm(g.away_team)}`) ??
    null;

  // A round's games can arrive without a date (round 1's sits in the sheet's
  // header row) — then use the date in this season's own schedule.
  const date =
    roundGames.find((g) => g.date)?.date ||
    roundDatesForSeason(season, await getSeasonSchedule(season))[lastRound] ||
    '';

  return (
    <section dir={dir}>
      <div className="mb-4 flex items-center gap-3">
        <h2 className="flex items-center gap-2 text-lg font-black text-white font-heading">
          <span className="rounded-lg bg-gradient-to-br from-orange-500 to-orange-700 px-2 py-1 text-sm">
            ✅
          </span>
          {T('תוצאות מחזור')} {lastRound}
        </h2>
        {date && <span className="text-sm font-bold text-[#8aaac8]">· {date}</span>}
        <Link
          href="/results"
          className="ms-auto text-sm font-bold text-[#8aaac8] transition-colors hover:text-orange-400"
        >
          {T('כל התוצאות ←')}
        </Link>
      </div>

      {(leaders.points || leaders.threes || leaders.fouls) && (
        <RoundLeadersStrip
          leaders={leaders}
          teamById={teamById}
          T={T}
          en={lang === 'en'}
          gamesWithStats={playerStatPairs.size}
          gamesInRound={roundGames.length}
        />
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {south.length > 0 && (
          <div className="space-y-2">
            <h3 className="flex items-center gap-2 text-sm font-bold text-orange-400">
              <span className="h-2 w-2 rounded-full bg-orange-400" /> {T('מחוז דרום')}
            </h3>
            {south.map((g, i) => (
              <GameCard key={`s-${i}`} game={g} logos={logos} T={T} resolveName={resolveName} videoUrl={videoUrlFor(g)} hasStats={hasStatsFor(g)} />
            ))}
          </div>
        )}
        {north.length > 0 && (
          <div className="space-y-2">
            <h3 className="flex items-center gap-2 text-sm font-bold text-blue-400">
              <span className="h-2 w-2 rounded-full bg-blue-400" /> {T('מחוז צפון')}
            </h3>
            {north.map((g, i) => (
              <GameCard key={`n-${i}`} game={g} logos={logos} T={T} resolveName={resolveName} videoUrl={videoUrlFor(g)} hasStats={hasStatsFor(g)} />
            ))}
          </div>
        )}
        {other.length > 0 && (
          <div className="space-y-2 lg:col-span-2">
            {other.map((g, i) => (
              <GameCard key={`o-${i}`} game={g} logos={logos} T={T} resolveName={resolveName} videoUrl={videoUrlFor(g)} hasStats={hasStatsFor(g)} />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
