import { requireAdmin } from '@/lib/require-admin';
import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { getCurrentSeason } from '@/lib/current-season';
import { storeUploadedExcel } from '@/lib/excel-uploads';
import { planCupSync, type SeasonCupGame, type OtherSeasonCupGame } from '@/lib/cup-sync';
import {
  normalizeTeamName,
  resolveTeamId,
  toIsoDate,
  parseStandings,
  parseRoundDates,
  parseResults,
  parseSchedule,
  parseCupGames,
  mergeDivisionNames,
  reconcileStandings,
  parseCalcSheet,
  fillStandingsFromCalc,
  type StandingRow,
  type GameResultRow,
  type ScheduleGameRow,
  type CupGameRow,
} from '@/lib/excel-sync-parsers';

export async function POST(req: NextRequest) {
  const unauthorized = await requireAdmin();
  if (unauthorized) return unauthorized;

  try {
    // Read multipart file
    const formData = await req.formData();
    const file = formData.get('file') as File | null;
    if (!file) return NextResponse.json({ error: 'No file uploaded' }, { status: 400 });

    const buffer = await file.arrayBuffer();

    // Parse Excel server-side
    const XLSX = await import('xlsx');
    const wb = XLSX.read(buffer, { type: 'array' });

    // Division rosters come from the DB (teams.division) merged over the
    // hard-coded fallback, so a team added via the admin is recognised in the
    // standings sheet without a code change. select('*') so this works with
    // or without the optional columns (division, active).
    const { data: teamData } = await supabaseAdmin.from('teams').select('*');
    const teamList = (teamData ?? []) as {
      id: string; name: string; division?: string | null; active?: boolean | null;
    }[];
    const divisions = mergeDivisionNames(teamList);

    // Parse standings
    const standingsSheet = wb.SheetNames.find((n) => n.includes('טבלאות')) ?? wb.SheetNames[0];
    const standingsRows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[standingsSheet], { header: 1 });
    const parsedStandings = parseStandings(standingsRows, divisions);

    // At the start of a season the file's טבלאות sheet can be missing teams
    // (#N/A — its ranking formula gives tied teams the same rank). The
    // חישובים sheet lists every team, so fill the gaps from it.
    const calcSheet = wb.SheetNames.find((n) => n.includes('חישובים'));
    const filled = calcSheet
      ? fillStandingsFromCalc(
          parsedStandings,
          parseCalcSheet(XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[calcSheet], { header: 1 })),
          divisions,
        )
      : { north: parsedStandings.north, south: parsedStandings.south, added: [] as string[] };
    const { north, south } = filled;
    const filledNames = new Set(filled.added.map(normalizeTeamName));
    const unplaced = parsedStandings.unplaced.filter((n) => !filledNames.has(normalizeTeamName(n)));

    // Parse results
    const resultsSheet = wb.SheetNames.find((n) => n.includes('תוצאות'));
    let results: GameResultRow[] = [];
    let schedule: ScheduleGameRow[] = [];
    let roundDatesMap: Record<number, string> = {};
    if (resultsSheet) {
      const resultsRows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[resultsSheet], { header: 1 });
      results = parseResults(resultsRows);
      // The full fixture list — played AND upcoming — so the games table can be
      // seeded with a new season's schedule, not just its finished games.
      schedule = parseSchedule(resultsRows);
      // Extract ALL round dates (including future rounds with no scores yet)
      roundDatesMap = parseRoundDates(resultsRows);
    }
    try {
      if (Object.keys(roundDatesMap).length > 0) {
        await supabaseAdmin.from('league_settings').upsert(
          { key: 'round_dates', value: JSON.stringify(roundDatesMap) },
          { onConflict: 'key' },
        );
      }
    } catch { /* silently skip if table differs */ }

    // Parse cup games (safely — never break main sync)
    let cupGames: CupGameRow[] = [];
    try {
      const cupSheet = wb.SheetNames.find((n) => n.includes('גביע') || n.includes('טורניר'));
      if (cupSheet) {
        const cupRows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[cupSheet], { header: 1 });
        cupGames = parseCupGames(cupRows ?? []);
      }
    } catch { /* cup sheet parsing failed — skip silently */ }

    if (north.length === 0 && south.length === 0 && results.length === 0 && schedule.length === 0) {
      return NextResponse.json({ error: 'No data found in Excel file' }, { status: 400 });
    }

    const season = await getCurrentSeason();

    // ── Persist the full schedule for this season (reliable, migration-free) ──
    // Store every fixture (played + upcoming) as a JSON blob in league_settings
    // keyed by season. getSeasonSchedule() reads this when the games table has
    // no round-bearing rows, so the לוח המשחקים / scoreboard / upcoming strips
    // show this season's dates the moment the file is uploaded — even before
    // the games.round migration is run. Done FIRST and best-effort so it lands
    // even if a later step (standings/results) fails.
    if (schedule.length > 0) {
      try {
        const scheduleEntries = schedule
          .map((g) => ({
            round: g.round,
            date: toIsoDate(g.date),
            homeTeam: g.home_team,
            awayTeam: g.away_team,
            division: g.division,
          }))
          .filter((e) => e.round > 0 && e.date && e.homeTeam && e.awayTeam);
        if (scheduleEntries.length > 0) {
          await supabaseAdmin.from('league_settings').upsert(
            { key: `schedule:${season}`, value: JSON.stringify(scheduleEntries) },
            { onConflict: 'key' },
          );
        }
      } catch { /* league_settings unavailable — schedule still shows via games table */ }
    }

    // Snapshot existing data before replacing (current-season only — we never
    // touch prior-season rows).
    const [{ data: prevStandings }, { data: prevResults }] = await Promise.all([
      supabaseAdmin.from('standings').select('*').eq('season', season),
      supabaseAdmin.from('game_results').select('*').eq('season', season),
    ]);

    // Cup snapshots for rollback — best-effort so a missing table/column never
    // breaks the sync. Captures the bracket, per-player stats and previews
    // BEFORE this sync runs.
    const snapshotCup = async (table: string): Promise<unknown[]> => {
      try {
        const { data } = await supabaseAdmin.from(table).select('*').eq('season', season);
        return data ?? [];
      } catch { return []; }
    };
    const prevCupGames    = await snapshotCup('cup_games');
    const prevCupStats    = await snapshotCup('cup_game_stats');
    const prevCupPreviews = await snapshotCup('match_previews');

    // ── Replace standings for the current season ──
    // Dedupe by division + normalized name: parseStandings can emit the same
    // team twice when the sheet repeats a name, and a duplicate would trip a
    // unique constraint on the standings table and fail the whole sync.
    // Rows are first lined up with the Teams tab (renamed to the team's name
    // there) and anything that doesn't line up is reported in the message.
    const reconciled = reconcileStandings(
      [
        ...north.map((r) => ({ ...r, division: 'North', season })),
        ...south.map((r) => ({ ...r, division: 'South', season })),
      ],
      teamList,
    );
    const seenStanding = new Set<string>();
    const standingRows = reconciled.rows.filter((r) => {
      const key = `${r.division}|${normalizeTeamName(r.name)}`;
      if (seenStanding.has(key)) return false;
      seenStanding.add(key);
      return true;
    });

    if (standingRows.length > 0) {
      const { error: delErr } = await supabaseAdmin
        .from('standings')
        .delete()
        .eq('season', season);
      if (delErr) throw new Error(`standings delete: ${delErr.message}`);

      const { error: insErr } = await supabaseAdmin
        .from('standings')
        .insert(standingRows);
      if (insErr) throw new Error(`standings insert: ${insErr.message}`);
    }

    // ── Replace game results for the current season ──
    // One row per game: the sheet can list a game twice (e.g. a make-up game
    // entered again under its round). Keep the later row and say so — a
    // duplicate would trip game_results' unique key and fail the whole sync.
    const resultRows: GameResultRow[] = [];
    const resultAt = new Map<string, number>();
    const duplicateResults: string[] = [];
    for (const r of results) {
      const k = `${r.round}|${normalizeTeamName(r.home_team)}|${normalizeTeamName(r.away_team)}`;
      const at = resultAt.get(k);
      if (at === undefined) {
        resultAt.set(k, resultRows.length);
        resultRows.push(r);
      } else {
        resultRows[at] = r;
        duplicateResults.push(`מחזור ${r.round}: ${r.home_team} – ${r.away_team}`);
      }
    }

    let resultsCount = 0;
    {
      const { error: delErr } = await supabaseAdmin
        .from('game_results')
        .delete()
        .eq('season', season);
      if (delErr) throw new Error(`game_results delete: ${delErr.message}`);
    }
    if (resultRows.length > 0) {
      const stamped = resultRows.map((r) => ({ ...r, season }));
      const { error: insErr } = await supabaseAdmin
        .from('game_results')
        .insert(stamped);
      if (insErr) {
        // The delete above already ran — put this season's results back so a
        // failed upload never leaves the season without results.
        if ((prevResults ?? []).length > 0) {
          const { error: restoreErr } = await supabaseAdmin.from('game_results').insert(prevResults as object[]);
          if (restoreErr) console.error('[sync-excel-file] restoring game_results failed:', restoreErr);
        }
        // The table's old unique key ignores the season, so a game with the
        // same round + home + away as an earlier season's clashes with it.
        if (/game_results_round_home_team_away_team_key/.test(insErr.message ?? '')) {
          const { data: other } = await supabaseAdmin
            .from('game_results')
            .select('season, round, home_team, away_team')
            .neq('season', season);
          const clashes = resultRows
            .map((r) => ({ r, o: (other ?? []).find((o) => o.round === r.round && o.home_team === r.home_team && o.away_team === r.away_team) }))
            .filter((x) => x.o)
            .slice(0, 5)
            .map(({ r, o }) => `מחזור ${r.round}: ${r.home_team} – ${r.away_team} (קיים גם בעונת ${o!.season})`);
          return NextResponse.json(
            {
              error:
                'התוצאות לא נשמרו: בטבלת התוצאות יש כלל ישן שמתיר כל משחק (מחזור + בית + חוץ) פעם אחת בלבד בכל העונות יחד, ' +
                'ומשחקים של העונה הזו זהים למשחקים מעונה קודמת. ' +
                `הרץ ב-Supabase את supabase/migrations/20261128_game_results_unique_per_season.sql ואז העלה את הקובץ שוב. ` +
                'תוצאות העונה הוחזרו כפי שהיו.' +
                (clashes.length ? ` משחקים שהתנגשו: ${clashes.join(' · ')}` : ''),
            },
            { status: 409 },
          );
        }
        throw new Error(`game_results insert: ${insErr.message}`);
      }
      resultsCount = resultRows.length;
    }

    // ── Auto-upsert games table from the schedule ─────────────────────────
    // The `games` table holds the schedule (used by /submit, scoreboard, the
    // public "upcoming games" strips, and the admin round groupings). We drive
    // it from the FULL fixture list (played + upcoming) so a new season's
    // schedule appears the moment the file is uploaded — not only its finished
    // games. Every row is stamped with its `round` so nothing has to guess the
    // round from a hard-coded schedule any more.
    //
    // Played fixtures become 'Finished' with their scores; unplayed fixtures
    // become 'Scheduled' at 0-0. Existing rows are updated in place (scores +
    // round), and a stale 'Scheduled' row on a different date for the same
    // matchup is migrated (its admin-filled time/location preserved) rather
    // than duplicated.
    let gamesCreated = 0;
    let gamesUpdated = 0;
    let gamesDeleted = 0;
    let gamesWarning = '';
    try {
      const { data: teamsList } = await supabaseAdmin
        .from('teams')
        .select('id, name');

      if (teamsList && teamsList.length > 0 && schedule.length > 0) {
        // Build name → id map (normalized)
        const teamMap = new Map<string, string>();
        for (const t of teamsList) teamMap.set(normalizeTeamName(t.name), t.id);

        // Load existing games for the current season — INCLUDE game_time + location so we can
        // preserve admin-filled values when migrating a rescheduled row.
        const { data: existingGames } = await supabaseAdmin
          .from('games')
          .select('id, home_team_id, away_team_id, game_date, game_time, location, status, home_score, away_score, round')
          .eq('season', season);

        type ExistingGame = {
          id: string; date: string; status: string;
          home_score: number; away_score: number;
          game_time: string; location: string; round: number | null;
        };
        const existingByKey = new Map<string, ExistingGame>();
        // Group by team-pair so we can detect stale duplicates from a
        // rescheduled fixture (same matchup, old date, still 'Scheduled').
        const existingByPair = new Map<string, ExistingGame[]>();
        for (const g of existingGames ?? []) {
          const row: ExistingGame = {
            id: g.id, date: g.game_date, status: g.status,
            home_score: g.home_score, away_score: g.away_score,
            game_time: g.game_time ?? '00:00:00',
            location: g.location ?? 'TBD',
            round: (g as { round?: number | null }).round ?? null,
          };
          existingByKey.set(`${g.home_team_id}|${g.away_team_id}|${g.game_date}`, row);
          const pairKey = `${g.home_team_id}|${g.away_team_id}`;
          if (!existingByPair.has(pairKey)) existingByPair.set(pairKey, []);
          existingByPair.get(pairKey)!.push(row);
        }

        const toInsert: {
          home_team_id: string; away_team_id: string;
          game_date: string; game_time: string; location: string;
          home_score: number; away_score: number; status: string;
          season: string; round: number;
        }[] = [];
        const toUpdate: {
          id: string; home_score: number; away_score: number; status: string; round: number;
        }[] = [];
        // For stale rescheduled rows we MIGRATE (update date) instead of
        // delete-then-insert so admin-filled time/location aren't lost.
        const toMigrate: {
          id: string; new_date: string; round: number;
          home_score: number; away_score: number; status: string;
        }[] = [];

        for (const r of schedule) {
          const homeId = resolveTeamId(r.home_team, teamMap);
          const awayId = resolveTeamId(r.away_team, teamMap);
          const isoDate = toIsoDate(r.date);
          if (!homeId || !awayId || !isoDate) continue;

          const status = r.played ? 'Finished' : 'Scheduled';
          const homeScore = r.played ? (r.home_score ?? 0) : 0;
          const awayScore = r.played ? (r.away_score ?? 0) : 0;

          const key = `${homeId}|${awayId}|${isoDate}`;
          const existing = existingByKey.get(key);
          const pairKey = `${homeId}|${awayId}`;
          const allForPair = existingByPair.get(pairKey) ?? [];

          if (existing) {
            // Exact-date match. Keep an already-Finished game's scores intact if
            // the schedule row has no result yet; otherwise sync scores/status.
            const scoreChanged =
              r.played &&
              (existing.status !== 'Finished' ||
                existing.home_score !== homeScore ||
                existing.away_score !== awayScore);
            const roundMissing = existing.round !== r.round;
            if (scoreChanged || roundMissing) {
              toUpdate.push({
                id: existing.id,
                // Don't blank a played game just because this row is unplayed.
                home_score: r.played ? homeScore : existing.home_score,
                away_score: r.played ? awayScore : existing.away_score,
                status: r.played ? 'Finished' : existing.status,
                round: r.round,
              });
            }
            continue;
          }

          // No exact-date match. Look for a stale row on a different date for
          // the same matchup — a rescheduled fixture from when the sheet had a
          // different date. Migrate it (preserve admin-filled time/location)
          // instead of inserting a duplicate.
          const stale = allForPair.find((c) => c.date !== isoDate && c.status !== 'Finished');
          if (stale) {
            toMigrate.push({
              id: stale.id,
              new_date: isoDate,
              round: r.round,
              home_score: r.played ? homeScore : stale.home_score,
              away_score: r.played ? awayScore : stale.away_score,
              status: r.played ? 'Finished' : stale.status,
            });
            // Mark consumed so a second fixture for the same pair doesn't reuse it.
            stale.date = isoDate;
            if (r.played) stale.status = 'Finished';
          } else {
            toInsert.push({
              home_team_id: homeId, away_team_id: awayId,
              game_date: isoDate, game_time: '19:00:00', location: 'TBD',
              home_score: homeScore, away_score: awayScore, status,
              season, round: r.round,
            });
          }
        }

        if (toInsert.length > 0) {
          const { error: insErr } = await supabaseAdmin.from('games').insert(toInsert);
          if (!insErr) gamesCreated = toInsert.length;
          else { console.error('games insert failed:', insErr.message); gamesWarning = insErr.message; }
        }
        for (const u of toUpdate) {
          const { error: updErr } = await supabaseAdmin
            .from('games')
            .update({ home_score: u.home_score, away_score: u.away_score, status: u.status, round: u.round })
            .eq('id', u.id);
          if (!updErr) gamesUpdated++;
        }
        // Migrate rescheduled rows: update date + round (+ score/status when
        // played), KEEP the existing game_time and location.
        for (const m of toMigrate) {
          const { error: migErr } = await supabaseAdmin
            .from('games')
            .update({
              game_date: m.new_date,
              round: m.round,
              home_score: m.home_score,
              away_score: m.away_score,
              status: m.status,
            })
            .eq('id', m.id);
          if (!migErr) gamesDeleted++; // reusing the counter for "moved" rows
        }
      }
    } catch (e) {
      console.error('auto-upsert games failed:', e);
      // Don't fail the whole sync — auto-create is a nice-to-have. Surface the
      // reason so a missing `round` column (migration not run) is visible.
      gamesWarning = e instanceof Error ? e.message
        : (typeof e === 'object' && e && 'message' in e ? String((e as { message: unknown }).message) : String(e));
    }

    // ── Cup games: NON-destructive sync ───────────────────────────────────
    // The cup bracket is managed in the admin (scores, per-player stats,
    // quarters, video, location, match previews). This used to delete every
    // cup_games row for the season and reinsert from the Excel — which wiped
    // all of that (and cascade-deleted cup_game_stats / match_previews via
    // their ON DELETE CASCADE foreign keys). Now existing games are never
    // touched: the sheet only fills the empty TBD slots of a tournament the
    // admin opened, or adds games that aren't there yet — and never re-adds
    // an earlier season's results (a workbook carried over from last year
    // still holds last year's cup sheet). Rules in lib/cup-sync.ts.
    let cupInserted = 0;
    let cupStaleSkipped = 0;
    try {
      if (cupGames.length > 0) {
        const [{ data: seasonCup }, { data: otherCup }] = await Promise.all([
          supabaseAdmin
            .from('cup_games')
            .select('id, round, game_number, home_team, away_team, home_score, away_score, played')
            .eq('season', season),
          supabaseAdmin
            .from('cup_games')
            .select('round, home_team, away_team, home_score, away_score')
            .neq('season', season),
        ]);

        const plan = planCupSync(
          cupGames,
          (seasonCup ?? []) as SeasonCupGame[],
          (otherCup ?? []) as OtherSeasonCupGame[],
        );
        cupStaleSkipped = plan.staleSkipped;

        for (const { id, game } of plan.fill) {
          const { error } = await supabaseAdmin
            .from('cup_games')
            .update({
              home_team: game.home_team,
              away_team: game.away_team,
              home_score: game.home_score,
              away_score: game.away_score,
              played: game.played,
              ...(game.date ? { date: game.date } : {}),
            })
            .eq('id', id);
          if (!error) cupInserted++;
        }

        if (plan.insert.length > 0) {
          const { error: cupErr } = await supabaseAdmin
            .from('cup_games')
            .insert(plan.insert.map((g) => ({ ...g, season })));
          if (!cupErr) cupInserted += plan.insert.length;
        }
      }
    } catch { /* cup_games table not created yet — run SQL in Supabase */ }

    // Keep the uploaded workbook so it can be downloaded again from the sync
    // log. Done only now, after the sync succeeded, and best-effort: a storage
    // problem never fails the sync.
    const storedPath = await storeUploadedExcel(buffer, file.name, season, file.type);
    let fileNote = '';

    // Insert sync log (silently skip if table doesn't exist yet). The cup
    // snapshots are attached in a SEPARATE best-effort update so that, before
    // the 20260530 migration adds those columns, the base log still records.
    try {
      const { data: logRow } = await supabaseAdmin.from('sync_logs').insert({
        filename: file.name,
        north_count: north.length,
        south_count: south.length,
        results_count: resultsCount,
        snapshot_standings: prevStandings ?? [],
        snapshot_results: prevResults ?? [],
        season,
      }).select('id').single();

      if (logRow?.id) {
        try {
          await supabaseAdmin.from('sync_logs').update({
            snapshot_cup_games:    prevCupGames,
            snapshot_cup_stats:    prevCupStats,
            snapshot_cup_previews: prevCupPreviews,
          }).eq('id', logRow.id);
        } catch { /* cup snapshot columns not added yet — base log still saved */ }
      }

      // The stored file's path, in its own update for the same reason: before
      // the 20261018 migration adds file_path, the log row must still save.
      if (logRow?.id && storedPath) {
        try {
          const { error: fileErr } = await supabaseAdmin
            .from('sync_logs')
            .update({ file_path: storedPath })
            .eq('id', logRow.id);
          if (!fileErr) {
            fileNote = '\n📁 הקובץ נשמר — ניתן להוריד אותו מיומן הסנכרון.';
          } else if (/file_path/i.test(fileErr.message)) {
            fileNote = '\n⚠️ הקובץ לא נשמר ביומן — הרץ את המיגרציה 20261018_sync_logs_file.sql ב-Supabase.';
          }
        } catch { /* file stays in storage; only the link on the log is missing */ }
      }
    } catch { /* sync_logs table not created yet — run SQL in Supabase */ }

    const parts = [];
    if (north.length > 0) parts.push(`${north.length} קבוצות צפון`);
    if (south.length > 0) parts.push(`${south.length} קבוצות דרום`);
    if (resultsCount > 0) parts.push(`${resultsCount} תוצאות משחקים`);
    if (duplicateResults.length > 0) parts.push(`${duplicateResults.length} תוצאות הופיעו פעמיים בקובץ ונשמרו פעם אחת (השורה המאוחרת): ${duplicateResults.join(' · ')}`);
    if (cupInserted > 0) parts.push(`${cupInserted} משחקי גביע חדשים`);
    if (cupStaleSkipped > 0) parts.push(`${cupStaleSkipped} משחקי גביע מעונה קודמת לא יובאו (גיליון הגביע בקובץ עדיין של עונה קודמת)`);
    if (gamesCreated > 0) parts.push(`${gamesCreated} משחקים נוצרו אוטומטית`);
    if (gamesUpdated > 0) parts.push(`${gamesUpdated} משחקים עודכנו`);
    if (gamesDeleted > 0) parts.push(`${gamesDeleted} משחקים שמוקמו מחדש (שעה+מיקום נשמרו)`);
    if (parts.length === 0) parts.push('לא נמצאו נתונים לעדכון');

    // If the schedule/games couldn't be created, say so loudly — the most
    // common cause is the games.round column not existing yet (migration not
    // run). Standings/results still synced, so this is a warning, not a failure.
    let message = `✅ עודכנו: ${parts.join(' + ')}`;
    if (gamesWarning) {
      const migrationHint = /round/i.test(gamesWarning)
        ? ' — כנראה שעמודת games.round חסרה. הרץ את המיגרציה 20260919_game_round.sql ב-Supabase ונסה שוב.'
        : '';
      message += `\n⚠️ לוח המשחקים לא נוצר (${gamesWarning})${migrationHint}`;
    }

    if (filled.added.length > 0) {
      message += `\nℹ️ בגיליון "טבלאות" בקובץ חסרו ${filled.added.length} קבוצות (#N/A — נוסחת המיקום בגיליון "חישובים" נותנת לקבוצות בתיקו אותו מיקום), והן הושלמו מגיליון "חישובים": ${filled.added.join(', ')}`;
    }

    // The standings table is REPLACED by what the file's table holds, so say
    // plainly when it doesn't line up with the Teams tab.
    if (standingRows.length > 0) {
      if (reconciled.missing.length > 0) {
        message += `\n⚠️ קבוצות מלשונית "קבוצות" שאינן מופיעות בטבלת הקובץ: ${reconciled.missing.join(', ')}`;
      }
      if (reconciled.unmatched.length > 0) {
        message += `\n⚠️ שמות בטבלת הקובץ שלא זוהו כקבוצה קיימת (נשמרו כפי שנכתבו — כדאי להתאים את השם בלשונית "קבוצות"): ${reconciled.unmatched.join(', ')}`;
      }
    }
    if (unplaced.length > 0) {
      message += `\n⚠️ שורות בטבלה שלא שויכו למחוז ולכן לא נשמרו (הגדר להן מחוז בלשונית "קבוצות"): ${unplaced.join(', ')}`;
    }

    message += fileNote;

    return NextResponse.json({ success: true, message });
  } catch (err: unknown) {
    // Surface the REAL reason. Supabase throws plain objects (not Error
    // instances), so pull `.message` off those too instead of a generic string.
    let msg =
      err instanceof Error ? err.message
      : (typeof err === 'object' && err && 'message' in err
          ? String((err as { message: unknown }).message)
          : 'Sync failed');
    // A season-scoped duplicate on standings means the old (name, division)
    // unique constraint is still in place — point the admin at the fix.
    if (/standings_name_division_key/i.test(msg) || (/standings/i.test(msg) && /duplicate key/i.test(msg))) {
      msg += ' — הרץ את המיגרציה 20260921_standings_unique_season.sql ב-Supabase (מוסיף season לאילוץ הייחודיות של הטבלה) ונסה שוב.';
    }
    console.error('sync-excel-file error:', err);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
