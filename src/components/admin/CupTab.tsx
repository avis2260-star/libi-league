'use client';

import { useMemo, useRef, useState, useTransition, type ChangeEvent } from 'react';
import { saveCupSetting, upsertCupGameStat, saveCupGameQuarters, startCupTournament } from '@/app/admin/actions';
import { CUP_ROUNDS, isPlaceholderTeam, cupGameTime, type CupRoundName } from '@/lib/cup-settings';
import { DELAY_NOTE_MAX, DELAY_NOTE_PRESETS } from '@/lib/delay-note';
import GameStatsEditor, { type RosterPlayer } from '@/components/admin/GameStatsEditor';
import LocationCombobox from '@/components/admin/LocationCombobox';
import { withLocation } from '@/lib/saved-locations';

type Team = { id: string; name: string };

export type CupStatRow = {
  cup_game_id: string;
  player_id: string;
  points: number;
  three_pointers: number;
  fouls: number;
};

/**
 * Defensive cup-date formatter — the `date` column is free text. Some rows
 * carry ISO ("2025-12-13") from the date picker; older rows imported from
 * the Excel parser carry "DD.MM" (e.g. "13.12"). `new Date('13.12')` is
 * Invalid Date, so we try ISO first and fall back to showing the raw text
 * for anything we can't parse.
 */
function formatCupDate(raw: string | null | undefined): string {
  if (!raw) return '—';
  const parsed = new Date(raw);
  if (!isNaN(parsed.getTime())) {
    return parsed.toLocaleDateString('he-IL', { day: '2-digit', month: '2-digit' });
  }
  return raw;
}

export type CupGame = {
  id: string;
  round: string;
  round_order: number;
  game_number: number;
  home_team: string;
  away_team: string;
  home_score: number | null;
  away_score: number | null;
  date: string | null;
  played: boolean;
  home_quarters: number[] | null;
  away_quarters: number[] | null;
  video_url: string | null;
  location: string | null;
  // Added by the cup time/postponed migration — absent on rows read before it.
  game_time?: string | null;
  delayed?: boolean;
  delay_note?: string | null;
};

type Props = {
  season: string;      // the season being edited (cup data is per season)
  teamIds: string[];   // selected participating-team UUIDs
  teams: Team[];       // all teams in the league
  games: CupGame[];    // existing cup_games rows
  rostersByTeam: Record<string, RosterPlayer[]>;  // team-name → roster
  cupStats: CupStatRow[];                         // existing per-game stats
  locations?: string[];                           // locations already used on games
};

export default function CupTab({ season, teamIds: tInit, teams, games: gInit, rostersByTeam, cupStats, locations: locInit = [] }: Props) {
  // Saved locations; a new one joins as soon as its game is saved.
  const [locations, setLocations] = useState<string[]>(locInit);
  // ── Section A — participating teams ────────────────────────────────────
  const [selected, setSelected] = useState<Set<string>>(new Set(tInit));
  const [savedTeams, setSavedTeams] = useState<string[]>(tInit);
  const [savingTeams, setSavingTeams] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [, startTransition] = useTransition();

  function flash(text: string, ok: boolean) {
    setMsg({ ok, text });
    setTimeout(() => setMsg(null), 2500);
  }

  function toggleTeam(id: string) {
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function saveTeams() {
    setSavingTeams(true);
    const list = [...selected];
    startTransition(async () => {
      const result = await saveCupSetting('cup_tournament_teams', JSON.stringify(list), season);
      setSavingTeams(false);
      if (result.error) flash(result.error, false);
      else { setSavedTeams(list); flash('✓ רשימת קבוצות נשמרה', true); }
    });
  }

  const teamsChanged = JSON.stringify([...selected].sort()) !== JSON.stringify([...savedTeams].sort());

  // ── Section B — bracket builder ────────────────────────────────────────
  const [games, setGames] = useState<CupGame[]>(gInit);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<CupGame | null>(null);
  const [statsOpenId, setStatsOpenId] = useState<string | null>(null);

  // Stats rows, kept in state so an Excel import can swap one game's rows in
  // place; statsVersion remounts that game's editor so it shows them.
  const [statRows, setStatRows] = useState<CupStatRow[]>(cupStats);
  const [statsVersion, setStatsVersion] = useState<Record<string, number>>({});

  function applyImport(gameId: string, rows: CupStatRow[], game: CupGame | null) {
    setStatRows(prev => [...prev.filter(s => s.cup_game_id !== gameId), ...rows]);
    if (game) setGames(prev => prev.map(g => (g.id === gameId ? { ...g, ...game } : g)));
    setStatsVersion(prev => ({ ...prev, [gameId]: (prev[gameId] ?? 0) + 1 }));
  }

  // cup_game_id → { player_id → stat values }
  const statsByGame = useMemo(() => {
    const m: Record<string, Record<string, { points: number; three_pointers: number; fouls: number }>> = {};
    for (const s of statRows) {
      (m[s.cup_game_id] ??= {})[s.player_id] = {
        points: s.points, three_pointers: s.three_pointers, fouls: s.fouls,
      };
    }
    return m;
  }, [statRows]);
  // Per-round date drafts. Keyed by round name. The admin sets one date
  // per round and it gets stamped on every game in the round — saves
  // re-typing the same date 4-8 times.
  const [roundDate, setRoundDate] = useState<Record<string, string>>({});
  const [applyingRound, setApplyingRound] = useState<string | null>(null);

  // Group games by round, preserving each round's earliest round_order.
  const rounds = useMemo(() => {
    const map = new Map<string, { round: string; round_order: number; games: CupGame[] }>();
    for (const g of [...games].sort((a, b) => a.round_order - b.round_order || a.game_number - b.game_number)) {
      const existing = map.get(g.round);
      if (existing) existing.games.push(g);
      else map.set(g.round, { round: g.round, round_order: g.round_order, games: [g] });
    }
    return [...map.values()].sort((a, b) => a.round_order - b.round_order);
  }, [games]);

  // Winners of the most recently-played round (best-effort sanity check for admin).
  const previousWinners = useMemo(() => {
    if (rounds.length < 2) return null;
    // Take the second-to-last group as "previous round"; show winners from it.
    const prev = rounds[rounds.length - 2];
    const winners = prev.games
      .filter(g => g.played && g.home_score != null && g.away_score != null)
      .map(g => (g.home_score! > g.away_score! ? g.home_team : g.away_team));
    if (!winners.length) return null;
    return { roundName: prev.round, winners };
  }, [rounds]);

  async function addGame(round: string, round_order: number, defaults?: Partial<CupGame>) {
    setBusyId('add');
    try {
      const game_number = (rounds.find(r => r.round === round)?.games.length ?? 0) + 1;
      const res = await fetch('/api/admin/cup-games', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          round,
          round_order,
          game_number,
          home_team: defaults?.home_team ?? teams[0]?.name ?? '',
          away_team: defaults?.away_team ?? teams[1]?.name ?? '',
          date: defaults?.date ?? null,
          season,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'שגיאה');
      setGames(prev => [...prev, data.game as CupGame]);
      flash(`✅ משחק נוסף ל-${round}`, true);
    } catch (err: unknown) {
      flash(err instanceof Error ? err.message : 'שגיאה', false);
    } finally {
      setBusyId(null);
    }
  }

  function startEdit(game: CupGame) {
    setEditingId(game.id);
    setEditDraft({ ...game });
  }

  async function saveEdit() {
    if (!editDraft) return;
    setBusyId(editDraft.id);
    try {
      const res = await fetch('/api/admin/cup-games', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editDraft),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'שגיאה');
      setGames(prev => prev.map(g => g.id === editDraft.id ? editDraft : g));
      setLocations(prev => withLocation(prev, editDraft.location));
      setEditingId(null);
      setEditDraft(null);
      flash('✓ נשמר', true);
    } catch (err: unknown) {
      flash(err instanceof Error ? err.message : 'שגיאה', false);
    } finally {
      setBusyId(null);
    }
  }

  async function deleteGame(id: string) {
    if (!confirm('למחוק את המשחק הזה?')) return;
    setBusyId(id);
    try {
      const res = await fetch(`/api/admin/cup-games?id=${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('מחיקה נכשלה');
      setGames(prev => prev.filter(g => g.id !== id));
      flash('🗑 משחק נמחק', true);
    } catch (err: unknown) {
      flash(err instanceof Error ? err.message : 'שגיאה', false);
    } finally {
      setBusyId(null);
    }
  }

  async function applyDateToRound(round: string, date: string) {
    if (!date) {
      flash('בחר תאריך לפני החלה', false);
      return;
    }
    const target = rounds.find(r => r.round === round);
    if (!target || target.games.length === 0) return;

    setApplyingRound(round);
    try {
      // Sequential PATCHes — fine for ≤8 games per round. Doing them one by
      // one keeps the existing single-game endpoint as-is and avoids partial
      // batch-failure ambiguity.
      let updated = 0;
      for (const g of target.games) {
        if (g.date === date) continue; // skip no-ops
        const res = await fetch('/api/admin/cup-games', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: g.id, date }),
        });
        if (!res.ok) throw new Error(`עדכון נכשל למשחק ${g.game_number}`);
        updated++;
      }
      setGames(prev => prev.map(g =>
        g.round === round ? { ...g, date } : g
      ));
      flash(updated === 0 ? '✓ כבר היה התאריך' : `📅 התאריך הוחל על ${updated} משחקים בסיבוב`, true);
    } catch (err: unknown) {
      flash(err instanceof Error ? err.message : 'שגיאה', false);
    } finally {
      setApplyingRound(null);
    }
  }

  // ── Start the season's tournament ──────────────────────────────────────
  // A season "has" a tournament once any game names a real team or has been
  // played. Until then (no games, or only empty TBD slots) the admin gets the
  // start card, which builds the whole empty bracket for this season.
  const hasTournament = games.some(
    g => g.played || !isPlaceholderTeam(g.home_team) || !isPlaceholderTeam(g.away_team),
  );
  const fullGames = (name: CupRoundName) => CUP_ROUNDS.find(r => r.name === name)!.games;
  // Suggest the opening round from the number of selected teams: the smallest
  // round that fits them, and as many games as it takes to cut the field to
  // the next round (e.g. 15 teams → שמינית גמר with 7 games, one bye).
  const suggestedRound: CupRoundName =
    selected.size > 8 ? 'שמינית גמר' : selected.size > 4 ? 'רבע גמר' : 'חצי גמר';
  const suggestedGames = (name: CupRoundName) =>
    Math.min(fullGames(name), Math.max(1, selected.size - fullGames(name)));
  const [startRound, setStartRound] = useState<CupRoundName | null>(null);
  const [startGames, setStartGames] = useState<number | null>(null);
  const [startDate, setStartDate] = useState('');
  const [starting, setStarting] = useState(false);
  const firstRound = startRound ?? suggestedRound;
  const firstRoundGames = Math.min(fullGames(firstRound), startGames ?? suggestedGames(firstRound));

  async function startTournament() {
    const later = CUP_ROUNDS.slice(CUP_ROUNDS.findIndex(r => r.name === firstRound) + 1).map(r => r.name);
    const placeholders = games.length;
    const lines = [
      `לפתוח טורניר גביע לעונת ${season}?`,
      `• ${firstRound}: ${firstRoundGames} משחקים`,
      ...(later.length ? [`• ואחריו: ${later.join(' ← ')}`] : []),
      `• ${selected.size} קבוצות משתתפות יישמרו לעונה הזו`,
      ...(placeholders ? [`• ${placeholders} משבצות ריקות (TBD) של העונה יוחלפו`] : []),
      '',
      'כל המשחקים ייווצרו כ-TBD — תזין את ההגרלה של כל סיבוב בבראקט.',
    ];
    if (!confirm(lines.join('\n'))) return;
    setStarting(true);
    const list = [...selected];
    try {
      const result = await startCupTournament({
        season, firstRound, firstRoundGames, teamIds: list, date: startDate || null,
      });
      if (result.error) { flash(result.error, false); return; }
      setGames(result.games ?? []);
      if (list.length > 0) setSavedTeams(list);
      flash(`🏆 טורניר הגביע לעונת ${season} נפתח — הזן את ההגרלה של ${firstRound}`, true);
    } catch (err: unknown) {
      flash(err instanceof Error ? err.message : 'שגיאה', false);
    } finally {
      setStarting(false);
    }
  }

  async function addNewRound() {
    const name = prompt('שם הסיבוב החדש (לדוגמה: סיבוב ראשון, רבע גמר, חצי גמר, גמר):');
    if (!name?.trim()) return;
    const orderStr = prompt('סדר תצוגה (מספר — גבוה יותר = מאוחר יותר):', String(rounds.length + 1));
    const order = parseInt(orderStr ?? '', 10);
    if (!Number.isFinite(order)) return;
    await addGame(name.trim(), order);
  }

  // ──────────────────────────────────────────────────────────────────────
  return (
    <div dir="rtl" className="space-y-8 max-w-4xl">
      <div>
        <h2 className="text-lg font-black text-white">
          🏆 טורניר הגביע
          <span className="text-sm font-bold text-orange-300 mr-2">· עונת <span dir="ltr">{season}</span></span>
        </h2>
        <p className="text-sm text-[#5a7a9a] mt-1">
          נהל את הקבוצות המשתתפות ואת הבראקט (לפי תוצאות ההגרלה).{' '}
          <a href="/cup" target="_blank" className="text-orange-400 hover:underline">/cup ↗</a>
        </p>
      </div>

      {msg && (
        <div className={`rounded-xl px-4 py-2 text-sm font-bold ${msg.ok ? 'bg-green-900/30 text-green-300 border border-green-600/30' : 'bg-red-900/30 text-red-300 border border-red-600/30'}`}>
          {msg.text}
        </div>
      )}

      {/* Section A — Participating teams */}
      <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] p-5 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-base font-black text-white">👥 קבוצות משתתפות</h3>
          <span className="text-xs text-[#5a7a9a]">{selected.size} מתוך {teams.length} נבחרו</span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {teams.map((t) => {
            const on = selected.has(t.id);
            return (
              <label
                key={t.id}
                className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-sm cursor-pointer transition ${
                  on
                    ? 'bg-orange-500/15 border-orange-500/40 text-white'
                    : 'bg-white/[0.02] border-white/[0.08] text-[#8aaac8] hover:border-white/[0.15]'
                }`}
              >
                <input
                  type="checkbox"
                  checked={on}
                  onChange={() => toggleTeam(t.id)}
                  className="accent-orange-500"
                />
                <span className="truncate font-bold">{t.name}</span>
              </label>
            );
          })}
        </div>
        <div className="flex gap-2">
          <button
            onClick={saveTeams}
            disabled={savingTeams || !teamsChanged}
            className="rounded-xl bg-orange-500 px-4 py-2 text-sm font-bold text-white hover:bg-orange-400 disabled:opacity-40 disabled:cursor-not-allowed transition"
          >
            {savingTeams ? 'שומר...' : 'שמור רשימת קבוצות'}
          </button>
          {teams.length > 0 && (
            <button
              type="button"
              onClick={() => setSelected(new Set(teams.map((t) => t.id)))}
              className="rounded-xl border border-white/[0.12] px-4 py-2 text-sm text-[#8aaac8] hover:text-white hover:border-white/20 transition"
            >
              בחר הכל
            </button>
          )}
          {selected.size > 0 && (
            <button
              type="button"
              onClick={() => setSelected(new Set())}
              className="rounded-xl border border-white/[0.12] px-4 py-2 text-sm text-[#8aaac8] hover:text-white hover:border-white/20 transition"
            >
              נקה
            </button>
          )}
        </div>
      </div>

      {/* Start this season's tournament — shown until the season has one */}
      {!hasTournament && (
        <div className="rounded-2xl border border-orange-500/30 bg-orange-500/[0.05] p-5 space-y-4">
          <div>
            <h3 className="text-base font-black text-white">🏆 פתח טורניר גביע לעונה {season}</h3>
            <p className="text-xs text-[#8aaac8] mt-1 leading-relaxed">
              לכל עונה טורניר גביע משלה. בחר את הקבוצות המשתתפות למעלה, ואת סיבוב הפתיחה —
              ייווצר בראקט ריק עד הגמר (כל המשבצות TBD), ואז תזין את ההגרלה של כל סיבוב.
              הטורנירים של עונות קודמות נשארים בארכיון ולא משתנים.
            </p>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1 text-xs font-bold text-[#8aaac8]">
              סיבוב פתיחה
              <select
                value={firstRound}
                onChange={(e) => { setStartRound(e.target.value as CupRoundName); setStartGames(null); }}
                className="rounded-md border border-white/[0.1] bg-[#0a1525] px-2 py-1.5 text-sm text-white focus:border-orange-500/40 focus:outline-none"
              >
                {CUP_ROUNDS.filter(r => r.name !== 'גמר').map(r => (
                  <option key={r.name} value={r.name} style={{ backgroundColor: '#0a1525' }}>
                    {r.name} (עד {r.games} משחקים)
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs font-bold text-[#8aaac8]">
              משחקים בסיבוב הפתיחה
              <input
                type="number"
                min={1}
                max={fullGames(firstRound)}
                value={firstRoundGames}
                onChange={(e) => {
                  const n = parseInt(e.target.value, 10);
                  setStartGames(Number.isFinite(n) ? Math.max(1, Math.min(fullGames(firstRound), n)) : null);
                }}
                className="w-24 rounded-md border border-white/[0.1] bg-[#0a1525] px-2 py-1.5 text-center text-sm text-white focus:border-orange-500/40 focus:outline-none"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-bold text-[#8aaac8]">
              📅 תאריך סיבוב הפתיחה (רשות)
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="rounded-md border border-white/[0.1] bg-[#0a1525] px-2 py-1.5 text-sm text-white focus:border-orange-500/40 focus:outline-none"
              />
            </label>
            <button
              onClick={startTournament}
              disabled={starting}
              className="rounded-xl bg-orange-500 px-4 py-2 text-sm font-black text-white hover:bg-orange-400 disabled:opacity-40 transition"
            >
              {starting ? 'יוצר...' : '🏆 פתח טורניר'}
            </button>
          </div>
          <p className="text-[11px] text-[#5a7a9a]">
            {selected.size} קבוצות נבחרו
            {firstRoundGames < fullGames(firstRound) && (
              <> · {fullGames(firstRound) - firstRoundGames} משבצות ב{CUP_ROUNDS[CUP_ROUNDS.findIndex(r => r.name === firstRound) + 1]?.name ?? 'סיבוב הבא'} יתמלאו בקבוצות שעולות ישירות (פטור)</>
            )}
          </p>
        </div>
      )}

      {/* Section B — Bracket builder */}
      <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-base font-black text-white">🏟️ בניית הבראקט</h3>
          <span className="text-xs text-[#5a7a9a]">סה״כ {games.length} משחקים ב-{rounds.length} סיבובים</span>
        </div>

        <p className="text-xs text-[#8aaac8] leading-relaxed">
          הזן את תוצאות ההגרלה: הקבוצה שמוצגת כ&quot;בית&quot; היא זו שזכתה ביתרון הביתי בהגרלה.
          כל סיבוב מנוהל בנפרד — לאחר תום הסיבוב מתבצעת הגרלה חדשה לסיבוב הבא.
        </p>

        {previousWinners && (
          <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/[0.05] p-3 text-xs">
            <p className="font-black text-emerald-300 mb-1">🏁 מנצחים מ-{previousWinners.roundName}</p>
            <p className="text-[#c0d4e8] leading-relaxed">{previousWinners.winners.join(' · ')}</p>
            <p className="text-[10px] text-[#5a7a9a] mt-1">השתמש ברשימה הזו כשאתה מזין את ההגרלה לסיבוב הבא.</p>
          </div>
        )}

        {rounds.length === 0 ? (
          <div className="rounded-xl border border-dashed border-white/[0.08] py-10 text-center text-sm text-[#5a7a9a]">
            עדיין אין משחקים בבראקט. לחץ &quot;הוסף סיבוב חדש&quot; למטה כדי להתחיל.
          </div>
        ) : (
          rounds.map((group) => {
            // Suggest the most common date already on the round's games so
            // the admin can fix outliers without retyping from scratch.
            const dateCounts = new Map<string, number>();
            for (const g of group.games) {
              if (g.date) dateCounts.set(g.date, (dateCounts.get(g.date) ?? 0) + 1);
            }
            const commonDate = [...dateCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
            const draft = roundDate[group.round] ?? commonDate;
            const isApplying = applyingRound === group.round;
            // The field only saves on "apply" — say so while it differs from
            // what's stored, or while some games in the round have no date
            // (the public bracket reads every game's date).
            const unsaved = !!draft && draft !== commonDate;
            const undated = group.games.filter(g => !g.date).length;
            const needsApply = unsaved || (!!draft && undated > 0);
            return (
            <div key={group.round} className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h4 className="text-sm font-black text-white">
                  {group.round}
                  <span className="text-xs font-bold text-[#5a7a9a] mr-2">· {group.games.length} משחקים</span>
                </h4>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="flex items-center gap-1.5 text-xs font-bold text-[#8aaac8]">
                    📅 תאריך הסיבוב:
                    <input
                      type="date"
                      value={draft}
                      onChange={(e) => setRoundDate(prev => ({ ...prev, [group.round]: e.target.value }))}
                      onKeyDown={(e) => { if (e.key === 'Enter' && draft) applyDateToRound(group.round, draft); }}
                      className={`rounded-md border bg-[#0a1525] px-2 py-1 text-xs text-white focus:outline-none ${
                        unsaved ? 'border-amber-400/70 focus:border-amber-400' : 'border-white/[0.1] focus:border-orange-500/40'
                      }`}
                    />
                  </label>
                  <button
                    onClick={() => applyDateToRound(group.round, draft)}
                    disabled={isApplying || !draft}
                    title="עדכן את התאריך של כל המשחקים בסיבוב"
                    className={`rounded-lg px-2 py-1 text-xs font-bold transition disabled:opacity-40 ${
                      needsApply
                        ? 'bg-orange-500 text-white hover:bg-orange-400'
                        : 'border border-orange-500/40 bg-orange-500/[0.08] text-orange-300 hover:bg-orange-500/[0.15]'
                    }`}
                  >
                    {isApplying ? 'מחיל...' : '↻ החל על הסיבוב'}
                  </button>
                  {unsaved ? (
                    <span className="text-[11px] font-bold text-amber-300">● לא נשמר — לחץ &quot;החל על הסיבוב&quot;</span>
                  ) : draft && undated > 0 ? (
                    <span className="text-[11px] font-bold text-amber-300">● {undated} משחקים בסיבוב בלי תאריך</span>
                  ) : null}
                  <button
                    onClick={() => addGame(group.round, group.round_order)}
                    disabled={busyId === 'add'}
                    className="text-xs font-bold text-orange-300 hover:text-orange-200 transition disabled:opacity-40"
                  >
                    ➕ הוסף משחק
                  </button>
                </div>
              </div>
              <div className="space-y-2">
                {group.games.map((g) => (
                  <div key={g.id} className="space-y-2">
                    <GameRow
                      game={g}
                      teams={teams}
                      isEditing={editingId === g.id}
                      isBusy={busyId === g.id}
                      draft={editDraft && editingId === g.id ? editDraft : null}
                      onDraft={(d) => setEditDraft(d)}
                      onStartEdit={() => startEdit(g)}
                      onCancelEdit={() => { setEditingId(null); setEditDraft(null); }}
                      onSave={saveEdit}
                      onDelete={() => deleteGame(g.id)}
                      statsOpen={statsOpenId === g.id}
                      onToggleStats={() => setStatsOpenId(prev => prev === g.id ? null : g.id)}
                      locations={locations}
                    />
                    {statsOpenId === g.id && (
                      <div className="rounded-xl border border-orange-500/20 bg-orange-500/[0.03] p-3 space-y-3">
                        <CupStatsExcelTools
                          gameId={g.id}
                          onImported={(rows, updated) => applyImport(g.id, rows, updated)}
                        />
                        <GameStatsEditor
                          key={`${g.id}-${statsVersion[g.id] ?? 0}`}
                          homeTeamName={g.home_team}
                          awayTeamName={g.away_team}
                          homePlayers={rostersByTeam[g.home_team] ?? []}
                          awayPlayers={rostersByTeam[g.away_team] ?? []}
                          homeScore={g.home_score}
                          awayScore={g.away_score}
                          initialStats={statsByGame[g.id] ?? {}}
                          initialHomeQuarters={g.home_quarters ?? null}
                          initialAwayQuarters={g.away_quarters ?? null}
                          onSavePlayer={(playerId, v) => upsertCupGameStat({
                            playerId, cupGameId: g.id,
                            points: v.points, threePointers: v.three_pointers, fouls: v.fouls,
                          })}
                          onSaveQuarters={(home, away) => saveCupGameQuarters({
                            cupGameId: g.id, homeQuarters: home, awayQuarters: away,
                          })}
                        />
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
            );
          })
        )}

        <button
          onClick={addNewRound}
          disabled={busyId === 'add'}
          className="w-full rounded-xl border border-dashed border-orange-500/40 bg-orange-500/[0.04] px-4 py-3 text-sm font-bold text-orange-300 hover:bg-orange-500/[0.08] disabled:opacity-40 transition"
        >
          ➕ הוסף סיבוב חדש
        </button>
      </div>
    </div>
  );
}

// ── Excel import for one cup game ─────────────────────────────────────────
// Same flow as the league box score: download a template pre-filled with both
// rosters (or use the official referee scoresheet), fill it in and upload it.
// The upload replaces this game's player stats; the scoresheet's quarter line
// fills the quarters, and the score is filled only if none was entered yet.

type CupImportReport =
  | { ok: true; text: string; unmatched: string[] }
  | { ok: false; text: string; unmatched?: string[] };

function CupStatsExcelTools({
  gameId,
  onImported,
}: {
  gameId: string;
  onImported: (rows: CupStatRow[], game: CupGame | null) => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<CupImportReport | null>(null);

  async function handleFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ''; // allow re-selecting the same filename
    if (!file) return;
    setBusy(true);
    setReport(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('cupGameId', gameId);
      const res = await fetch('/api/admin/cup-stats/import', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok || data.error) {
        setReport({ ok: false, text: data.error ?? 'שגיאה בייבוא', unmatched: data.unmatched });
        return;
      }
      setReport({ ok: true, text: data.message ?? '✅ יובא', unmatched: data.unmatched ?? [] });
      onImported((data.stats ?? []) as CupStatRow[], (data.game ?? null) as CupGame | null);
    } catch (err) {
      setReport({ ok: false, text: err instanceof Error ? err.message : 'שגיאת רשת' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/[0.03] p-3 space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-black text-emerald-300">📊 ייבוא סטטיסטיקה מ-Excel</span>
        <div className="flex-1" />
        <a
          href={`/api/admin/cup-stats/template?cupGameId=${gameId}`}
          className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-1.5 text-xs font-bold text-[#c8d8e8] transition hover:border-emerald-500/40 hover:text-emerald-300"
        >
          ⬇️ הורד תבנית
        </a>
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          disabled={busy}
          className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-emerald-400 disabled:opacity-40"
        >
          {busy ? 'מעלה…' : '⬆️ העלה קובץ'}
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".xlsx,.xls"
          onChange={handleFile}
          aria-label="קובץ סטטיסטיקה"
          className="hidden"
        />
      </div>

      <p className="text-[11px] leading-relaxed text-[#5a7a9a]">
        הורד את התבנית (כוללת את סגלי שתי הקבוצות), מלא נקודות / שלשות / עבירות לכל שחקן, והעלה חזרה.
        אפשר גם להעלות ישירות את טופס השיפוט הרשמי — הנתונים נמשכים אוטומטית מגליון &quot;סיכום&quot; (שם, מספר, סה&quot;כ נק&apos;, שלשות, עבירות, וניקוד הרבעים).
        הייבוא יחליף את הסטטיסטיקות הקיימות למשחק הגביע הזה. תוצאה שכבר הוזנה לא משתנה.
      </p>

      {report?.ok && (
        <div className="rounded-lg bg-green-900/30 px-3 py-2 text-xs font-bold text-green-300">
          {report.text}
          {report.unmatched.length > 0 && (
            <span className="mt-1 block text-yellow-300">לא זוהו: {report.unmatched.join(', ')}</span>
          )}
        </div>
      )}
      {report && !report.ok && (
        <div className="rounded-lg bg-red-900/30 px-3 py-2 text-xs font-bold text-red-300">
          ❌ {report.text}
          {report.unmatched && report.unmatched.length > 0 && (
            <span className="mt-1 block text-yellow-300">לא זוהו: {report.unmatched.join(', ')}</span>
          )}
        </div>
      )}
    </div>
  );
}

// ── Single game row (display + inline edit) ───────────────────────────────
function GameRow({
  game, teams, isEditing, isBusy, draft, onDraft, onStartEdit, onCancelEdit, onSave, onDelete,
  statsOpen, onToggleStats, locations = [],
}: {
  game: CupGame;
  teams: Team[];
  isEditing: boolean;
  isBusy: boolean;
  draft: CupGame | null;
  onDraft: (d: CupGame) => void;
  onStartEdit: () => void;
  onCancelEdit: () => void;
  onSave: () => void;
  onDelete: () => void;
  statsOpen: boolean;
  onToggleStats: () => void;
  locations?: string[];
}) {
  if (isEditing && draft) {
    return (
      <div className="rounded-lg border border-orange-500/30 bg-orange-500/[0.04] p-3 space-y-2">
        <div className="grid grid-cols-2 sm:grid-cols-[2fr,2fr,1.4fr,1fr,1fr,1fr,auto] gap-2 items-center text-sm">
          <select
            value={draft.home_team}
            onChange={(e) => onDraft({ ...draft, home_team: e.target.value })}
            className="rounded-md border border-white/[0.1] bg-[#0a1525] px-2 py-1.5 text-white focus:border-orange-500/40 focus:outline-none"
          >
            <option value="" style={{ backgroundColor: '#0a1525' }}>בית</option>
            {teams.map((t) => (
              <option key={t.id} value={t.name} style={{ backgroundColor: '#0a1525' }}>{t.name}</option>
            ))}
          </select>
          <select
            value={draft.away_team}
            onChange={(e) => onDraft({ ...draft, away_team: e.target.value })}
            className="rounded-md border border-white/[0.1] bg-[#0a1525] px-2 py-1.5 text-white focus:border-orange-500/40 focus:outline-none"
          >
            <option value="" style={{ backgroundColor: '#0a1525' }}>חוץ</option>
            {teams.map((t) => (
              <option key={t.id} value={t.name} style={{ backgroundColor: '#0a1525' }}>{t.name}</option>
            ))}
          </select>
          <input
            type="date"
            value={draft.date ?? ''}
            onChange={(e) => onDraft({ ...draft, date: e.target.value || null })}
            className="rounded-md border border-white/[0.1] bg-[#0a1525] px-2 py-1.5 text-white focus:border-orange-500/40 focus:outline-none"
          />
          <input
            type="time"
            aria-label="שעת המשחק"
            title="שעת המשחק"
            value={cupGameTime(draft.game_time) ?? ''}
            onChange={(e) => onDraft({ ...draft, game_time: e.target.value || null })}
            className="rounded-md border border-white/[0.1] bg-[#0a1525] px-2 py-1.5 text-white focus:border-orange-500/40 focus:outline-none"
          />
          <input
            type="number"
            placeholder="בית"
            value={draft.home_score ?? ''}
            onChange={(e) => onDraft({ ...draft, home_score: e.target.value === '' ? null : parseInt(e.target.value, 10) })}
            className="w-16 rounded-md border border-white/[0.1] bg-[#0a1525] px-2 py-1.5 text-center text-white focus:border-orange-500/40 focus:outline-none"
          />
          <input
            type="number"
            placeholder="חוץ"
            value={draft.away_score ?? ''}
            onChange={(e) => onDraft({ ...draft, away_score: e.target.value === '' ? null : parseInt(e.target.value, 10) })}
            className="w-16 rounded-md border border-white/[0.1] bg-[#0a1525] px-2 py-1.5 text-center text-white focus:border-orange-500/40 focus:outline-none"
          />
          <label className="flex items-center gap-1.5 text-xs font-bold text-[#8aaac8]">
            <input
              type="checkbox"
              checked={draft.played}
              onChange={(e) => onDraft({ ...draft, played: e.target.checked })}
              className="accent-orange-500"
            />
            שוחק
          </label>
        </div>
        {/* Location — full-width row */}
        <div className="flex items-center gap-2 text-sm">
          <span className="text-[#5a7a9a] text-base">📍</span>
          <LocationCombobox
            className="flex-1 min-w-0"
            value={draft.location ?? ''}
            onChange={(v) => onDraft({ ...draft, location: v || null })}
            options={locations}
            placeholder={locations.length ? 'בחר מיקום שמור או הקלד כתובת חדשה' : 'מיקום המשחק (אולם / כתובת)'}
            inputClassName="w-full rounded-md border border-white/[0.1] bg-[#0a1525] px-3 py-1.5 text-sm text-white placeholder:text-[#3a5a7a] focus:border-orange-500/40 focus:outline-none"
          />
        </div>
        {/* Video URL — full-width row */}
        <div dir="ltr" className="flex items-center gap-2 text-sm">
          <span className="text-[#5a7a9a] text-base">🎥</span>
          <input
            type="url"
            value={draft.video_url ?? ''}
            onChange={(e) => onDraft({ ...draft, video_url: e.target.value || null })}
            placeholder="https://youtube.com/watch?v=…"
            className="flex-1 rounded-md border border-white/[0.1] bg-[#0a1525] px-3 py-1.5 text-sm text-white placeholder:text-[#3a5a7a] focus:border-orange-500/40 focus:outline-none"
          />
        </div>
        {/* Postponed — the same flag + public note the league games have */}
        <div className={`rounded-lg border p-2.5 ${draft.delayed ? 'border-amber-500/30 bg-amber-500/[0.06]' : 'border-white/[0.06]'}`}>
          <label className="flex items-center gap-2 text-xs font-bold text-[#8aaac8] cursor-pointer">
            <input
              type="checkbox"
              checked={!!draft.delayed}
              onChange={(e) => onDraft({ ...draft, delayed: e.target.checked })}
              className="accent-amber-500"
            />
            <span className={draft.delayed ? 'text-amber-300' : ''}>⏱️ משחק דחוי</span>
            <span className="font-normal text-[#5a7a9a]">— נדחה או הופסק, ויושלם במועד חדש</span>
          </label>
          {draft.delayed && (
            <div className="mt-2 space-y-2">
              <div className="flex flex-wrap gap-1.5">
                {DELAY_NOTE_PRESETS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => onDraft({ ...draft, delay_note: p })}
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold transition ${
                      draft.delay_note === p
                        ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                        : 'border-white/[0.12] text-[#8aaac8] hover:border-amber-500/50 hover:text-amber-200'
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>
              <input
                type="text"
                aria-label="הערה לאוהדים"
                value={draft.delay_note ?? ''}
                maxLength={DELAY_NOTE_MAX}
                onChange={(e) => onDraft({ ...draft, delay_note: e.target.value || null })}
                placeholder="💬 הערה לאוהדים — למשל: הופסק ברבע השלישי בגלל גשם"
                className="w-full rounded-md border border-white/[0.1] bg-[#0a1525] px-3 py-1.5 text-sm text-white placeholder:text-[#3a5a7a] focus:border-amber-500/40 focus:outline-none"
              />
            </div>
          )}
        </div>
        <div className="flex gap-2 justify-end">
          <button
            onClick={onSave}
            disabled={isBusy || !draft.home_team || !draft.away_team}
            className="rounded-lg bg-orange-500 px-3 py-1 text-xs font-bold text-white hover:bg-orange-400 disabled:opacity-40 transition"
          >
            {isBusy ? 'שומר...' : 'שמור'}
          </button>
          <button
            onClick={onCancelEdit}
            className="rounded-lg border border-white/[0.12] px-3 py-1 text-xs text-[#8aaac8] hover:text-white transition"
          >
            ביטול
          </button>
        </div>
      </div>
    );
  }

  const winner = game.played && game.home_score != null && game.away_score != null
    ? game.home_score > game.away_score ? 'home' : game.away_score > game.home_score ? 'away' : null
    : null;

  const time = cupGameTime(game.game_time);
  const note = game.delayed ? game.delay_note?.trim() : null;

  return (
    <div className={`rounded-lg border px-3 py-2 text-sm ${game.delayed ? 'border-amber-500/30 bg-amber-500/[0.04]' : 'border-white/[0.06] bg-white/[0.02]'}`}>
    <div className="grid grid-cols-[2fr,auto,2fr,auto,auto,auto,auto] items-center gap-2">
      <span className={`truncate font-bold ${winner === 'home' ? 'text-orange-400' : 'text-white'}`}>
        {game.home_team}
        <span className="text-[10px] font-bold text-[#5a7a9a] mr-1">בית</span>
      </span>
      <span className="font-stats text-base font-black text-[#8aaac8] tabular-nums">
        {game.played && game.home_score != null && game.away_score != null
          ? `${game.home_score} : ${game.away_score}`
          : 'VS'}
      </span>
      <span className={`truncate font-bold ${winner === 'away' ? 'text-orange-400' : 'text-white'}`}>
        {game.away_team}
        <span className="text-[10px] font-bold text-[#5a7a9a] mr-1">חוץ</span>
      </span>
      <span className="text-xs text-[#5a7a9a] tabular-nums whitespace-nowrap flex items-center gap-1">
        {game.delayed && (
          <span title={note || 'משחק דחוי'} className="rounded-full bg-amber-500/20 px-1.5 py-px text-[10px] font-bold text-amber-300">⏱️ דחוי</span>
        )}
        {formatCupDate(game.date)}
        {time && <><span>·</span><span dir="ltr">{time}</span></>}
        {game.location && (
          <span title={game.location} className="text-emerald-400/80">📍</span>
        )}
        {game.video_url && (
          <a
            href={game.video_url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            title="פתח את סרטון המשחק"
            className="text-rose-400 hover:text-rose-300 transition"
          >
            🎥
          </a>
        )}
      </span>
      <button
        onClick={onToggleStats}
        title="סטטיסטיקת שחקנים ורבעים"
        className={`rounded px-2 py-0.5 text-sm transition ${statsOpen ? 'bg-orange-500/20 text-orange-300' : 'text-[#8aaac8] hover:bg-white/[0.05] hover:text-orange-300'}`}
      >
        📊
      </button>
      <button
        onClick={onStartEdit}
        disabled={isBusy}
        title="ערוך"
        className="rounded px-2 py-0.5 text-sm text-green-400 hover:bg-green-900/30 disabled:opacity-40"
      >
        ✏️
      </button>
      <button
        onClick={onDelete}
        disabled={isBusy}
        title="מחק"
        className="rounded px-2 py-0.5 text-sm text-red-400 hover:bg-red-900/30 disabled:opacity-40"
      >
        {isBusy ? '...' : '🗑'}
      </button>
    </div>
    {note && <p className="mt-1 break-words text-xs font-bold text-amber-300/90">💬 {note}</p>}
    </div>
  );
}
