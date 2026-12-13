export const dynamic = 'force-dynamic';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { type GameResult } from '@/lib/league-data';
import ResultsContent from './ResultsContent';
import { makeNameResolver } from '@/lib/team-name-resolver';
import { resolveSeasonFromParams, listKnownSeasons } from '@/lib/current-season';
import SeasonPicker from '@/components/SeasonPicker';
import { getSeasonSchedule } from '@/lib/season-schedule';
import { roundDatesForSeason } from '@/lib/schedule-format';
import ArchiveBanner from '@/components/ArchiveBanner';
import { seasonBoxScoreKeys } from '@/lib/box-score-games';

async function getResults(season: string): Promise<GameResult[]> {
  try {
    const { data, error } = await supabaseAdmin
      .from('game_results')
      .select('*')
      .eq('season', season)
      .order('round', { ascending: true });

    if (error) throw new Error('no data');
    if (!data || data.length === 0) return []; // empty season → no results, never last season's

    return data.map((r) => ({
      round: r.round,
      date: r.date,
      division: r.division as 'North' | 'South',
      home: r.home_team,
      away: r.away_team,
      sh: r.home_score,
      sa: r.away_score,
      techni: r.techni ? r.techni_note : '',
    }));
  } catch {
    return []; // DB error — empty, never fabricated results
  }
}

async function getTeamLogos(): Promise<Record<string, string>> {
  try {
    const { data } = await supabaseAdmin.from('teams').select('name, logo_url');
    const map: Record<string, string> = {};
    for (const t of data ?? []) {
      if (t.name && t.logo_url) map[t.name] = t.logo_url;
    }
    return map;
  } catch {
    return {};
  }
}

export default async function ResultsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const { viewing, current, isArchive } = await resolveSeasonFromParams(params);
  const [games, logos, { data: teamRows }, seasons, schedule] = await Promise.all([
    getResults(viewing),
    getTeamLogos(),
    supabaseAdmin.from('teams').select('id, name'),
    listKnownSeasons(),
    getSeasonSchedule(viewing),
  ]);

  // Resolve every cached game_results row name through the admin Teams
  // tab so renames there propagate to the Results page immediately.
  const resolveName = makeNameResolver((teamRows ?? []) as { id: string; name: string }[]);
  // Which games have a box score — their cards get the 📊 tag.
  const boxScoreKeys = await seasonBoxScoreKeys(viewing, resolveName);
  const gamesResolved: GameResult[] = games.map((g) => ({
    ...g,
    home: resolveName(g.home),
    away: resolveName(g.away),
  }));

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-end gap-3 flex-wrap" dir="rtl">
        <SeasonPicker current={current} viewing={viewing} seasons={seasons} />
      </div>
      {isArchive && <ArchiveBanner viewing={viewing} current={current} pathname="/results" />}
      <ResultsContent
        games={gamesResolved}
        logos={logos}
        roundDates={roundDatesForSeason(viewing, schedule)}
        boxScoreKeys={boxScoreKeys}
        archiveSeason={isArchive ? viewing : undefined}
      />
    </div>
  );
}
