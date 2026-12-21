/**
 * Which of a season's league games have a box score — player stat lines with
 * a value, or a quarter breakdown on the games row — keyed by matchup
 * (home|away, canonical team names; a home/away pair meets once a season).
 * The same rule the home page's "📊 סטטיסטיקה" tags use, for a whole season.
 */
import { supabaseAdmin } from '@/lib/supabase-admin';
import { boxScoreKey } from '@/lib/box-score-key';

export { boxScoreKey };

// PostgREST returns at most 1000 rows per request; a season's stat lines can
// run past that, so they're read in pages.
const PAGE = 1000;

type TeamRef = { name: string } | { name: string }[] | null;
const nameOf = (t: TeamRef) => (Array.isArray(t) ? t[0]?.name : t?.name) ?? '';

export async function seasonBoxScoreKeys(season: string, resolveName: (name: string) => string): Promise<string[]> {
  try {
    const { data: games } = await supabaseAdmin
      .from('games')
      .select('id,home_quarters,away_quarters,home_team:teams!games_home_team_id_fkey(name),away_team:teams!games_away_team_id_fkey(name)')
      .eq('season', season);

    const keyById = new Map<string, string>();
    const keys = new Set<string>();
    type Row = { id: string; home_quarters: number[] | null; away_quarters: number[] | null; home_team: TeamRef; away_team: TeamRef };
    for (const g of (games ?? []) as unknown as Row[]) {
      const home = nameOf(g.home_team);
      const away = nameOf(g.away_team);
      if (!home || !away) continue;
      const key = boxScoreKey(resolveName(home), resolveName(away));
      keyById.set(g.id, key);
      if ((g.home_quarters?.length ?? 0) > 0 && (g.away_quarters?.length ?? 0) > 0) keys.add(key);
    }
    if (keyById.size === 0) return [...keys];

    for (let from = 0; ; from += PAGE) {
      const { data, error } = await supabaseAdmin
        .from('game_stats')
        .select('game_id')
        .eq('season', season)
        .or('points.gt.0,three_pointers.gt.0,fouls.gt.0')
        .order('id')
        .range(from, from + PAGE - 1);
      if (error || !data) break;
      for (const r of data as { game_id: string }[]) {
        const key = keyById.get(r.game_id);
        if (key) keys.add(key);
      }
      if (data.length < PAGE) break;
    }
    return [...keys];
  } catch {
    return []; // the tags are a bonus — the results always show
  }
}
