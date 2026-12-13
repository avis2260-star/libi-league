export const dynamic = 'force-dynamic';

import { supabaseAdmin } from '@/lib/supabase-admin';
import GamesTab from '@/components/admin/GamesTab';
import BoxScoreTab from '@/components/admin/BoxScoreTab';
import MediaTab from '@/components/admin/MediaTab';
import ExcelSyncTab from '@/components/admin/ExcelSyncTab';
import PlayersTab from '@/components/admin/PlayersTab';
import SeasonsTab from '@/components/admin/SeasonsTab';
import OfficialsTab from '@/components/admin/OfficialsTab';
import DisciplinaryTab from '@/components/admin/DisciplinaryTab';
import LeagueSettingsTab from '@/components/admin/LeagueSettingsTab';
import AnnouncementsTab from '@/components/admin/AnnouncementsTab';
import { getAutoTickerItems } from '@/lib/ticker-auto-data';
import type { AutoTickerItem } from '@/lib/ticker-auto';
import SyncLogTab from '@/components/admin/SyncLogTab';
import TeamsTab from '@/components/admin/TeamsTab';
import TakanonTab from '@/components/admin/TakanonTab';
import DownloadFormsTab from '@/components/admin/DownloadFormsTab';
import AnalyticsTab from '@/components/admin/AnalyticsTab';
import RulesTab, { type Rule } from '@/components/admin/RulesTab';
import CupTab, { type CupGame, type CupStatRow } from '@/components/admin/CupTab';
import { type RosterPlayer } from '@/components/admin/GameStatsEditor';
import { buildRostersByName } from '@/lib/build-rosters';
import PlayoffTab from '@/components/admin/PlayoffTab';
import SubmissionsTab, { type SubmissionRow } from '@/components/admin/SubmissionsTab';
import PerGameStatsTab, { type PerGameInfo, type PerGameStatRow } from '@/components/admin/PerGameStatsTab';
import MatchPreviewsTab, { type CupGameLite, type Preview } from '@/components/admin/MatchPreviewsTab';
import SeasonReviewsTab, { type SeasonReview } from '@/components/admin/SeasonReviewsTab';
import { getSeasonSchedule } from '@/lib/season-schedule';
import type { ScheduleEntry } from '@/lib/libi-schedule';
import { listSyncLogs, type SyncLogRow } from '@/lib/excel-uploads';
import { cupTeamsKeysFor, pickCupTeamIds } from '@/lib/cup-settings';
import { makeNameResolver } from '@/lib/team-name-resolver';
import { resolveSeasonFromParams, listKnownSeasons } from '@/lib/current-season';
import SeasonPicker from '@/components/SeasonPicker';
import ArchiveBanner from '@/components/ArchiveBanner';
import MessagesTab, { type ContactMessage } from '@/components/admin/MessagesTab';
import TermsTab from '@/components/admin/TermsTab';
import AboutTab from '@/components/admin/AboutTab';
import AccessibilityTab from '@/components/admin/AccessibilityTab';
import HallOfFameTab from '@/components/admin/HallOfFameTab';
import type { GameWithTeams, Team } from '@/types';
import { savedLocations } from '@/lib/saved-locations';

// Every location already entered on a game — league, cup and playoff, all
// seasons (the venues repeat) — for the location pickers in the games, cup
// and playoff tabs.
async function getSavedLocations(): Promise<string[]> {
  const read = async (table: string) => {
    try {
      const { data } = await supabaseAdmin.from(table).select('location').not('location', 'is', null);
      return (data ?? []) as { location: string | null }[];
    } catch {
      return [];
    }
  };
  const [games, cup, playoff] = await Promise.all([read('games'), read('cup_games'), read('playoff_games')]);
  return savedLocations([...games, ...cup, ...playoff]);
}

async function getAllGames(season: string): Promise<GameWithTeams[]> {
  const { data, error } = await supabaseAdmin
    .from('games')
    .select(
      '*, home_team:teams!games_home_team_id_fkey(*), away_team:teams!games_away_team_id_fkey(*)',
    )
    .eq('season', season)
    .order('game_date', { ascending: false })
    .order('game_time', { ascending: false });

  if (error) throw error;
  return data as GameWithTeams[];
}

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; gameId?: string; season?: string }>;
}) {
  const params = await searchParams;
  const tab = params.tab ?? 'games';
  const gameId = params.gameId ?? undefined;
  const { viewing, current, isArchive } = await resolveSeasonFromParams(params);
  const season = viewing;
  const knownSeasons = await listKnownSeasons();
  const games = await getAllGames(season);
  // Sort all games chronologically. The GamesTab itself groups them into
  // "active" (status!=Finished AND date>=today) for the top section, and
  // "past" (everything else) collapsed at the bottom.
  const allGamesSorted = [...games].sort((a, b) => {
    const d = a.game_date.localeCompare(b.game_date);
    return d !== 0 ? d : (a.game_time ?? '').localeCompare(b.game_time ?? '');
  });

  let teams: Team[] = [];
  let players: { id: string; name: string; jersey_number: number | null; position: string | null; staff_role: string | null; team_id: string | null; photo_url: string | null; date_of_birth: string | null; is_active: boolean; age_visible: boolean }[] = [];

  if (tab === 'players') {
    const [{ data: teamsData }, { data: playersData }] = await Promise.all([
      supabaseAdmin.from('teams').select('*').order('name'),
      supabaseAdmin.from('players').select('id,name,jersey_number,position,staff_role,team_id,photo_url,date_of_birth,is_active,age_visible').order('name'),
    ]);
    teams   = (teamsData  ?? []) as Team[];
    players = (playersData ?? []) as typeof players;
  }

  // Teams tab
  let teamsForTab: { id: string; name: string; logo_url: string | null; captain_name: string | null; contact_info: string | null; division: string | null; active?: boolean }[] = [];
  if (tab === 'teams') {
    const { data } = await supabaseAdmin.from('teams').select('id,name,logo_url,captain_name,contact_info,division,active').order('name');
    teamsForTab = (data ?? []) as typeof teamsForTab;
  }

  // Excel-sync tab — the client parser recognises standings rows by division,
  // so hand it each team's division to merge over the hard-coded fallback.
  let syncTeamDivisions: { name: string; division: string | null }[] = [];
  if (tab === 'sync') {
    const { data } = await supabaseAdmin.from('teams').select('name,division').order('name');
    syncTeamDivisions = (data ?? []) as typeof syncTeamDivisions;
  }

  // Seasons tab
  let seasons: { id: string; name: string; year: string | null; status: string; start_date: string | null; end_date: string | null; created_at: string }[] = [];
  if (tab === 'seasons') {
    const { data } = await supabaseAdmin.from('seasons').select('*').order('created_at', { ascending: false });
    seasons = (data ?? []) as typeof seasons;
  }

  // Officials tab
  let officials: { id: string; name: string; role: string; phone: string | null; email: string | null }[] = [];
  if (tab === 'officials') {
    const { data } = await supabaseAdmin.from('officials').select('*').order('name');
    officials = (data ?? []) as typeof officials;
  }

  // Disciplinary tab
  let disciplinaryRecords: { id: string; player_id: string | null; player_name: string; team_name: string | null; type: string; round: number | null; suspension_until_round: number | null; notes: string | null; created_at: string }[] = [];
  let playerOptions: { id: string; name: string; team_name: string | null }[] = [];
  if (tab === 'disciplinary') {
    const [{ data: recData }, { data: plData }, { data: tmData }] = await Promise.all([
      supabaseAdmin.from('disciplinary_records').select('*').eq('season', season).order('created_at', { ascending: false }),
      supabaseAdmin.from('players').select('id,name,team_id').order('name'),
      supabaseAdmin.from('teams').select('id,name'),
    ]);
    disciplinaryRecords = (recData ?? []) as typeof disciplinaryRecords;
    const teamMap: Record<string, string> = {};
    for (const t of (tmData ?? [])) teamMap[(t as { id: string; name: string }).id] = (t as { id: string; name: string }).name;
    playerOptions = ((plData ?? []) as { id: string; name: string; team_id: string | null }[]).map((p) => ({
      id: p.id,
      name: p.name,
      team_name: p.team_id ? (teamMap[p.team_id] ?? null) : null,
    }));
  }

  // League settings tab
  let leagueSettings: { key: string; value: string }[] = [];
  if (tab === 'settings') {
    const { data } = await supabaseAdmin.from('league_settings').select('key,value').order('key');
    leagueSettings = (data ?? []) as typeof leagueSettings;
  }

  // Announcements tab
  let announcements: { id: string; message: string; type: string; active: boolean; bg_color: string; created_at: string; expires_at: string | null }[] = [];
  let tickerSpeed = 25;
  let autoTicker: AutoTickerItem[] = [];
  if (tab === 'announcements') {
    const [{ data }, { data: speedRow }, auto] = await Promise.all([
      supabaseAdmin.from('announcements').select('*').order('created_at', { ascending: false }),
      supabaseAdmin.from('league_settings').select('value').eq('key', 'ticker_speed').maybeSingle(),
      // The public ticker always reflects the current season — preview the
      // same here even when an archive season is selected in other tabs.
      getAutoTickerItems(current),
    ]);
    announcements = (data ?? []) as typeof announcements;
    tickerSpeed = speedRow?.value ? parseInt(speedRow.value, 10) : 25;
    autoTicker = auto;
  }

  // Submissions tab
  let submissions: SubmissionRow[] = [];
  if (tab === 'submissions') {
    type RawSub = {
      id: string; game_id: string; submitted_by: string; confidence_score: number;
      quality_status: string; extracted_stats: SubmissionRow['extracted_stats'];
      home_score: number; away_score: number;
      status: 'pending' | 'needs_review' | 'approved' | 'rejected';
      review_notes: string | null; created_at: string;
      scoresheet_image_url: string | null;
      game: {
        game_date: string;
        home_team: { name: string } | null;
        away_team: { name: string } | null;
      } | null;
    };
    const { data: subData } = await supabaseAdmin
      .from('game_submissions')
      .select(`
        *,
        game:games(
          game_date,
          home_team:teams!games_home_team_id_fkey(name),
          away_team:teams!games_away_team_id_fkey(name)
        )
      `)
      .eq('season', season)
      .order('created_at', { ascending: false });

    submissions = ((subData ?? []) as RawSub[]).map((s) => ({
      id: s.id,
      game_id: s.game_id,
      submitted_by: s.submitted_by,
      confidence_score: s.confidence_score ?? 0,
      quality_status: s.quality_status ?? 'pass',
      extracted_stats: s.extracted_stats,
      home_score: s.home_score ?? 0,
      away_score: s.away_score ?? 0,
      status: s.status,
      review_notes: s.review_notes,
      created_at: s.created_at,
      home_name: s.game?.home_team?.name ?? 'בית',
      away_name: s.game?.away_team?.name ?? 'חוץ',
      game_date: s.game?.game_date ?? '',
      scoresheet_image_url: s.scoresheet_image_url ?? null,
    }));
  }

  // Terms & privacy tab
  let termsOfUse = '';
  let privacyPolicy = '';
  if (tab === 'terms') {
    const [{ data: t }, { data: p }] = await Promise.all([
      supabaseAdmin.from('league_settings').select('value').eq('key', 'terms_of_use').maybeSingle(),
      supabaseAdmin.from('league_settings').select('value').eq('key', 'privacy_policy').maybeSingle(),
    ]);
    termsOfUse = t?.value ?? '';
    privacyPolicy = p?.value ?? '';
  }

  // About page tab
  let aboutHeroSubtitle = '';
  let aboutStory = '';
  let aboutAssociation = '';
  let aboutChairmanName = '';
  if (tab === 'about') {
    const { data } = await supabaseAdmin
      .from('league_settings')
      .select('key,value')
      .in('key', ['about_hero_subtitle', 'about_story', 'about_association', 'about_chairman_name']);
    const map = new Map<string, string>((data ?? []).map((r) => [r.key, r.value]));
    aboutHeroSubtitle = map.get('about_hero_subtitle') ?? '';
    aboutStory = map.get('about_story') ?? '';
    aboutAssociation = map.get('about_association') ?? '';
    aboutChairmanName = map.get('about_chairman_name') ?? '';
  }

  // Accessibility tab
  let a11yCoordinatorName = '';
  let a11yCoordinatorEmail = '';
  let a11yUpdatedAt = '';
  if (tab === 'accessibility') {
    const { data } = await supabaseAdmin
      .from('league_settings')
      .select('key,value')
      .in('key', [
        'accessibility_coordinator_name',
        'accessibility_coordinator_email',
        'accessibility_updated_at',
      ]);
    const map = new Map<string, string>((data ?? []).map((r) => [r.key, r.value]));
    a11yCoordinatorName  = map.get('accessibility_coordinator_name')  ?? '';
    a11yCoordinatorEmail = map.get('accessibility_coordinator_email') ?? '';
    a11yUpdatedAt        = map.get('accessibility_updated_at')        ?? '';
  }

  // Cup tournament tab
  let cupTeamIds: string[] = [];
  let cupTeams: { id: string; name: string }[] = [];
  let cupGames: CupGame[] = [];
  let cupRostersByTeam: Record<string, RosterPlayer[]> = {};
  let cupStats: CupStatRow[] = [];
  if (tab === 'cup') {
    const [{ data: settings }, { data: teamsList }, { data: cupGamesData }, { data: playersData }] = await Promise.all([
      supabaseAdmin
        .from('league_settings')
        .select('key,value')
        .in('key', cupTeamsKeysFor(season)),
      supabaseAdmin.from('teams').select('id,name').order('name'),
      // Only this season's cup — a new tournament must not list last year's
      // games (and "apply round date" edits every game listed in a round).
      supabaseAdmin.from('cup_games').select('*').eq('season', season).order('round_order').order('game_number'),
      supabaseAdmin.from('players').select('id,name,jersey_number,team_id').eq('is_active', true).order('name'),
    ]);
    cupTeamIds = pickCupTeamIds(settings, season);
    cupTeams = (teamsList ?? []) as { id: string; name: string }[];
    cupGames = (cupGamesData ?? []) as CupGame[];

    // Rosters keyed by the team-name strings that appear on cup games.
    const cupTeamNames = [...new Set(cupGames.flatMap(g => [g.home_team, g.away_team]))];
    cupRostersByTeam = buildRostersByName(
      cupTeamNames,
      cupTeams,
      (playersData ?? []) as { id: string; name: string; jersey_number: number | null; team_id: string | null }[],
    );

    const cupGameIds = cupGames.map(g => g.id);
    if (cupGameIds.length) {
      const { data: statRows } = await supabaseAdmin
        .from('cup_game_stats')
        .select('cup_game_id,player_id,points,three_pointers,fouls')
        .in('cup_game_id', cupGameIds);
      cupStats = (statRows ?? []) as CupStatRow[];
    }
  }

  // League rules tab
  let rules: Rule[] = [];
  if (tab === 'rules') {
    const { data } = await supabaseAdmin
      .from('league_rules')
      .select('id,title,body,sort_order')
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true });
    rules = (data ?? []) as Rule[];
  }

  // Contact messages tab
  let contactMessages: ContactMessage[] = [];
  if (tab === 'messages') {
    const { data } = await supabaseAdmin
      .from('contact_submissions')
      .select('id,name,email,message,is_read,is_handled,created_at')
      .order('created_at', { ascending: false });
    contactMessages = (data ?? []) as ContactMessage[];
  }

  // Hall of Fame tab
  let hofSeasons: { id: string; year: string; champion_name: string | null; champion_captain: string | null; runner_up_name: string | null; cup_holder_name: string | null; mvp_name: string | null; mvp_stats: string | null; final_score: string | null; final_date: string | null; final_location: string | null }[] = [];
  let hofRecords: { id: string; title: string; holder: string | null; value: string | null }[] = [];
  if (tab === 'halloffame') {
    const [{ data: s }, { data: r }] = await Promise.all([
      supabaseAdmin.from('league_history_seasons').select('id,year,champion_name,champion_captain,runner_up_name,cup_holder_name,mvp_name,mvp_stats,final_score,final_date,final_location').order('year', { ascending: false }),
      supabaseAdmin.from('league_history_records').select('id,title,holder,value').order('sort_order'),
    ]);
    hofSeasons = (s ?? []) as typeof hofSeasons;
    hofRecords = (r ?? []) as typeof hofRecords;
  }

  // Per-game stats tab (round → games → team rosters)
  let perGameInfos: PerGameInfo[] = [];
  let perGameExisting: PerGameStatRow[] = [];
  let perGameInitialRound = 1;
  if (tab === 'gamestats') {
    type GameRow = {
      id: string;
      game_date: string;
      home_team_id: string | null;
      away_team_id: string | null;
      home_score: number | null;
      away_score: number | null;
      home_quarters: number[] | null;
      away_quarters: number[] | null;
      home_team: { id: string; name: string } | { id: string; name: string }[] | null;
      away_team: { id: string; name: string } | { id: string; name: string }[] | null;
    };
    type PRow = { id: string; name: string; jersey_number: number | null; team_id: string | null };

    const [{ data: gamesRows }, { data: playersRows }, { data: pgsRows }, { data: teamsList }] = await Promise.all([
      supabaseAdmin
        .from('games')
        .select('id,game_date,home_team_id,away_team_id,home_score,away_score,home_quarters,away_quarters,home_team:teams!games_home_team_id_fkey(id,name),away_team:teams!games_away_team_id_fkey(id,name)')
        .eq('season', season)
        .order('game_date'),
      supabaseAdmin
        .from('players')
        .select('id,name,jersey_number,team_id')
        .eq('is_active', true)
        .order('name'),
      supabaseAdmin
        .from('game_stats')
        .select('player_id,game_id,points,three_pointers,fouls')
        .eq('season', season),
      supabaseAdmin.from('teams').select('id,name'),
    ]);

    // Resolver maps any name variant (LIBI_SCHEDULE, alias, abbreviation)
    // to the canonical team name — so we can build a name→team_id map
    // even after the admin renames a team (e.g. "אדיס אשדוד" → "שועלי
    // אדיס אשדוד" or "החברה הטובים גדרה" → "ה.ה. גדרה").
    const resolveName = makeNameResolver((teamsList ?? []) as { id: string; name: string }[]);
    const teamIdByName = new Map<string, string>();
    for (const t of (teamsList ?? []) as { id: string; name: string }[]) {
      teamIdByName.set(t.name, t.id);
    }

    // Build roster map: team_id → players
    const playersByTeam = new Map<string, { id: string; name: string; jersey_number: number | null }[]>();
    for (const p of (playersRows ?? []) as PRow[]) {
      if (!p.team_id) continue;
      const arr = playersByTeam.get(p.team_id) ?? [];
      arr.push({ id: p.id, name: p.name, jersey_number: p.jersey_number });
      playersByTeam.set(p.team_id, arr);
    }

    // Helpers
    const teamObj = (t: GameRow['home_team']) =>
      Array.isArray(t) ? (t[0] ?? null) : t;

    // Resolve a LIBI_SCHEDULE name to a team_id by going through the
    // alias-resolving name resolver (canonical name) → teams map.
    function nameToTeamId(name: string): string | null {
      const canonical = resolveName(name);
      return teamIdByName.get(canonical) ?? null;
    }

    // Index DB games by team-id pair (rename-proof — IDs are stable even
    // when names change in the admin "קבוצות" tab). The games table can
    // contain multiple rows for the same matchup (Excel re-syncs,
    // reschedules) — we dedupe per LIBI_SCHEDULE entry by preferring the
    // row whose game_date matches the canonical schedule date, falling
    // back to the most recent.
    type Indexed = { row: GameRow; home: { id: string; name: string }; away: { id: string; name: string } };
    const dbByIdPair = new Map<string, Indexed[]>();
    for (const g of (gamesRows ?? []) as GameRow[]) {
      const home = teamObj(g.home_team);
      const away = teamObj(g.away_team);
      if (!home || !away) continue;
      const key = `${home.id}|${away.id}`;
      const arr = dbByIdPair.get(key) ?? [];
      arr.push({ row: g, home, away });
      dbByIdPair.set(key, arr);
    }

    // Iterate this season's schedule (DB-driven; static 2025-2026 archive as
    // the fallback) so we get exactly ONE entry per scheduled matchup per round.
    const seasonSchedule = await getSeasonSchedule(season);
    perGameInfos = seasonSchedule
      .map(entry => {
        const homeId = nameToTeamId(entry.homeTeam);
        const awayId = nameToTeamId(entry.awayTeam);
        if (!homeId || !awayId) return null; // team not in DB — skip
        const matches = dbByIdPair.get(`${homeId}|${awayId}`);
        if (!matches || matches.length === 0) return null;
        const sorted = [...matches].sort((a, b) =>
          (b.row.game_date ?? '').localeCompare(a.row.game_date ?? ''),
        );
        const best = sorted.find(m => m.row.game_date === entry.date) ?? sorted[0];
        return {
          id: best.row.id,
          round: entry.round,
          date: best.row.game_date,
          homeTeamName: best.home.name,
          awayTeamName: best.away.name,
          homeScore: best.row.home_score,
          awayScore: best.row.away_score,
          homeQuarters: best.row.home_quarters ?? null,
          awayQuarters: best.row.away_quarters ?? null,
          homePlayers: playersByTeam.get(best.home.id) ?? [],
          awayPlayers: playersByTeam.get(best.away.id) ?? [],
        } as PerGameInfo;
      })
      .filter((g): g is PerGameInfo => g !== null)
      .sort((a, b) => a.round - b.round || a.date.localeCompare(b.date));

    perGameExisting = (pgsRows ?? []) as PerGameStatRow[];

    // Default to the most recently played round if any, else round 1
    const playedRounds = perGameInfos
      .filter(g => g.homeScore != null && g.awayScore != null)
      .map(g => g.round);
    perGameInitialRound = playedRounds.length ? Math.max(...playedRounds) : 1;
  }

  // Sync log tab
  let syncLogs: SyncLogRow[] = [];
  if (tab === 'synclog') {
    try {
      syncLogs = await listSyncLogs(season);
    } catch { /* sync_logs table missing — show an empty log */ }
  }

  // Excel sync + sync log tabs both show the season's game dates for the two
  // divisions (and export them to Excel) — the same schedule the public
  // לוח משחקים page serves.
  let excelTabSchedule: ScheduleEntry[] = [];
  if (tab === 'sync' || tab === 'synclog') {
    excelTabSchedule = await getSeasonSchedule(season);
  }

  // Season reviews tab
  let seasonReviews: SeasonReview[] = [];
  let cupHeroReviews: { before: string | null; after: string | null } = { before: null, after: null };
  if (tab === 'seasonreviews') {
    const [{ data }, { data: heroCfg }] = await Promise.all([
      supabaseAdmin
        .from('season_reviews')
        .select('id, season, review_type, title, content, is_published, created_at, updated_at')
        .eq('season', season)
        .order('created_at', { ascending: false }),
      supabaseAdmin.from('league_settings').select('value').eq('key', 'cup_hero_reviews').maybeSingle(),
    ]);
    seasonReviews = (data ?? []) as SeasonReview[];
    if (heroCfg?.value) {
      try {
        const p = JSON.parse(heroCfg.value) as { before?: string | null; after?: string | null };
        cupHeroReviews = { before: p.before ?? null, after: p.after ?? null };
      } catch { /* keep defaults */ }
    }
  }

  // Match-previews tab — load every cup game in the current season and any
  // existing previews so the editor knows which rows already have content.
  let previewCupGames: CupGameLite[] = [];
  let matchPreviews: Preview[] = [];
  if (tab === 'previews') {
    const [{ data: cupData }, { data: prData }] = await Promise.all([
      supabaseAdmin
        .from('cup_games')
        .select('id, round, round_order, game_number, home_team, away_team, date, played')
        .eq('season', season)
        .order('round_order', { ascending: true })
        .order('game_number', { ascending: true }),
      supabaseAdmin
        .from('match_previews')
        .select('id, cup_game_id, season, home_review, away_review, is_published, flyer_url')
        .eq('season', season),
    ]);
    previewCupGames = (cupData ?? []) as CupGameLite[];
    matchPreviews = (prData ?? []) as Preview[];
  }

  // Tabs whose displayed data is filtered by `season` — these get the picker
  // and (if viewing an archive) the warning banner. Other tabs (master data,
  // config, content) ignore the season.
  const seasonedTabs = new Set([
    'games', 'boxscore', 'media', 'gamestats', 'disciplinary',
    'synclog', 'submissions', 'playoff',
  ]);
  const showSeasonControls = seasonedTabs.has(tab);

  return (
    <>
      {showSeasonControls && (
        <div className="mb-4 space-y-3" dir="rtl">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <p className="text-xs font-bold text-[#8aaac8]">
              לשונית זו מציגה נתונים של עונת <span dir="ltr" className="font-mono">{viewing}</span>
            </p>
            <SeasonPicker current={current} viewing={viewing} seasons={knownSeasons} />
          </div>
          {isArchive && (
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-sm text-amber-200 font-bold space-y-1">
              <p>
                ⚠️ ארכיון — אתה צופה בנתוני עונת <span dir="ltr" className="font-mono">{viewing}</span>.
                עונה נוכחית: <span dir="ltr" className="font-mono">{current}</span>.
              </p>
              <p className="text-xs font-normal opacity-90">
                עריכת ציון או פרטים של משחק קיים — תעבוד.
                {' '}יצירת רשומות חדשות (תוצאה חדשה, פאול, סדרת פלייאוף וכו׳) — תשתייך לעונה הנוכחית, לא לארכיון.
                לתיקון נתוני ארכיון: ערוך ישירות דרך Supabase.
              </p>
            </div>
          )}
        </div>
      )}

      {tab === 'games'         && <GamesTab games={allGamesSorted} locations={await getSavedLocations()} />}
      {tab === 'teams'         && <TeamsTab teams={teamsForTab} />}
      {tab === 'boxscore'      && <BoxScoreTab games={games} initialGameId={gameId} />}
      {tab === 'media'         && <MediaTab games={games} />}
      {tab === 'sync'          && <ExcelSyncTab teamDivisions={syncTeamDivisions} season={season} schedule={excelTabSchedule} />}
      {tab === 'players'       && <PlayersTab teams={teams} players={players} />}
      {tab === 'seasons'       && <SeasonsTab seasons={seasons} />}
      {tab === 'officials'     && <OfficialsTab officials={officials} />}
      {tab === 'disciplinary'  && <DisciplinaryTab records={disciplinaryRecords} players={playerOptions} />}
      {tab === 'settings'      && <LeagueSettingsTab settings={leagueSettings} />}
      {tab === 'announcements' && <AnnouncementsTab announcements={announcements} tickerSpeed={tickerSpeed} autoTicker={autoTicker} />}
      {tab === 'synclog'       && <SyncLogTab logs={syncLogs} season={season} schedule={excelTabSchedule} />}
      {tab === 'previews'      && <MatchPreviewsTab cupGames={previewCupGames} previews={matchPreviews} />}
      {tab === 'takanon'       && <TakanonTab />}
      {tab === 'forms'         && <DownloadFormsTab />}
      {tab === 'analytics'     && <AnalyticsTab />}
      {tab === 'rules'         && <RulesTab rules={rules} />}
      {tab === 'cup'           && <CupTab season={season} teamIds={cupTeamIds} teams={cupTeams} games={cupGames} rostersByTeam={cupRostersByTeam} cupStats={cupStats} locations={await getSavedLocations()} />}
      {tab === 'playoff'       && <PlayoffTab locations={await getSavedLocations()} />}
      {tab === 'submissions'   && <SubmissionsTab submissions={submissions} />}
      {tab === 'gamestats'     && <PerGameStatsTab games={perGameInfos} existingStats={perGameExisting} initialRound={perGameInitialRound} />}
      {tab === 'messages'      && <MessagesTab messages={contactMessages} />}
      {tab === 'terms'         && <TermsTab termsOfUse={termsOfUse} privacyPolicy={privacyPolicy} />}
      {tab === 'about'         && <AboutTab heroSubtitle={aboutHeroSubtitle} story={aboutStory} association={aboutAssociation} chairmanName={aboutChairmanName} />}
      {tab === 'accessibility' && <AccessibilityTab coordinatorName={a11yCoordinatorName} coordinatorEmail={a11yCoordinatorEmail} updatedAt={a11yUpdatedAt} />}
      {tab === 'halloffame'    && <HallOfFameTab seasons={hofSeasons} records={hofRecords} />}
      {tab === 'seasonreviews' && <SeasonReviewsTab reviews={seasonReviews} season={season} knownSeasons={knownSeasons} cupHeroReviews={cupHeroReviews} />}
    </>
  );
}
