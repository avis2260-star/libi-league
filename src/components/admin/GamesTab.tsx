'use client';

import { useState, useTransition } from 'react';
import { updateGameScore, updateGameDetails, resetAllGameDetails, setGameDelayed, setGameDelayNote } from '@/app/admin/actions';
import { DELAY_NOTE_MAX, DELAY_NOTE_PRESETS } from '@/lib/delay-note';
import type { GameStatus, GameWithTeams } from '@/types';
import BulkImportButton from './BulkImportButton';
import LocationCombobox from './LocationCombobox';
import { LIBI_SCHEDULE } from '@/lib/libi-schedule';

const STATUS_OPTIONS: GameStatus[] = ['Scheduled', 'Live', 'Finished'];

const STATUS_COLORS: Record<GameStatus, string> = {
  Scheduled: 'bg-blue-900/50 text-blue-300',
  Live:      'bg-red-900/50  text-red-400',
  Finished:  'bg-gray-800    text-gray-400',
};

// ── Round lookup: direction-aware (home, away) tuple → round ────────────
// In a home-and-away league, the SAME team pair appears in TWO different
// rounds (once with each side as home). Using a side-agnostic key would
// collapse both rounds into one, causing >7 games to bucket under a single
// round. Instead, key by the directional tuple (home, away) — that's
// unique per fixture across the season.
const TEAM_TUPLE_TO_ROUND: Record<string, number> = {};
function normTeam(s: string): string {
  return s.replace(/["“”„‟״'‘’`]/g, '').replace(/-/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
}
function tupleKey(home: string, away: string): string {
  return `${normTeam(home)}>${normTeam(away)}`;
}
for (const g of LIBI_SCHEDULE) {
  TEAM_TUPLE_TO_ROUND[tupleKey(g.homeTeam, g.awayTeam)] = g.round;
}

const DATE_TO_ROUND: Record<string, number> = {};
for (const g of LIBI_SCHEDULE) {
  if (!DATE_TO_ROUND[g.date]) DATE_TO_ROUND[g.date] = g.round;
}

// Canonical date per round (from LIBI_SCHEDULE) so the round header
// always shows the *current* scheduled date, not whatever stale date
// the DB game row happens to carry.
const ROUND_TO_DATE: Record<number, string> = {};
for (const g of LIBI_SCHEDULE) {
  if (!ROUND_TO_DATE[g.round]) ROUND_TO_DATE[g.round] = g.date;
}

// Substring-aware round lookup: handles the case where an admin
// renamed a team in the DB ("אדיס אשדוד" → "שועלי אדיס אשדוד")
// but the static LIBI_SCHEDULE still uses the old name. Without this
// fallback the tuple lookup misses, the game falls into round 0 and
// renders as the orphan "מחזור —" bucket.
function tupleRoundFuzzy(home: string, away: string): number | null {
  const exact = TEAM_TUPLE_TO_ROUND[tupleKey(home, away)];
  if (exact) return exact;
  const h = normTeam(home);
  const a = normTeam(away);
  for (const g of LIBI_SCHEDULE) {
    const sh = normTeam(g.homeTeam);
    const sa = normTeam(g.awayTeam);
    const homeMatches = sh === h || sh.includes(h) || h.includes(sh);
    const awayMatches = sa === a || sa.includes(a) || a.includes(sa);
    if (homeMatches && awayMatches) return g.round;
  }
  return null;
}

function getRoundForGame(game: GameWithTeams): number {
  // Prefer the round stored on the row (set by the Excel schedule importer).
  // This is what makes non-2025-2026 seasons work: their fixtures aren't in the
  // static LIBI_SCHEDULE, so the tuple/date lookups below would bucket them all
  // into round 0 (and the round-0 bucket is dropped from the UI).
  if (game.round != null && game.round > 0) return game.round;
  const home = game.home_team?.name;
  const away = game.away_team?.name;
  if (home && away) {
    const byTuple = tupleRoundFuzzy(home, away);
    if (byTuple) return byTuple;
  }
  return DATE_TO_ROUND[game.game_date] ?? 0;
}

interface Props {
  games: GameWithTeams[];
  /** Locations already used on games — offered in each game's location field. */
  locations?: string[];
}

// ── Reset All button ──────────────────────────────────────────────────────────
function ResetAllButton() {
  const [isPending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<{ ok?: boolean; msg?: string }>({});
  const [confirmed, setConfirmed] = useState(false);

  function handleClick() {
    if (!confirmed) { setConfirmed(true); return; }
    setFeedback({});
    startTransition(async () => {
      const result = await resetAllGameDetails();
      if (result?.error) {
        setFeedback({ ok: false, msg: result.error });
      } else {
        setFeedback({ ok: true, msg: 'כל המשחקים עודכנו ל-TBD!' });
      }
      setConfirmed(false);
    });
  }

  return (
    <div className="rounded-2xl border border-yellow-600/30 bg-yellow-900/10 p-4">
      <p className="mb-2 text-xs text-yellow-400/80">
        🔄 איפוס שעה ומיקום לכל המשחקים — יציג &quot;TBD / יתווסף בקרוב&quot; עד שתעדכן ידנית
      </p>
      {feedback.msg && (
        <p className={`mb-2 rounded-lg px-3 py-2 text-sm ${feedback.ok ? 'bg-green-900/40 text-green-400' : 'bg-red-900/40 text-red-400'}`}>
          {feedback.msg}
        </p>
      )}
      <button
        onClick={handleClick}
        disabled={isPending}
        className={`h-10 w-full rounded-xl text-sm font-bold transition active:scale-[0.98] disabled:opacity-60 ${
          confirmed
            ? 'bg-yellow-500 text-black'
            : 'border border-yellow-600/50 text-yellow-400 hover:bg-yellow-600/20'
        }`}
      >
        {isPending ? 'מאפס…' : confirmed ? '⚠️ לחץ שוב לאישור' : '🔄 אפס שעה ומיקום לכל המשחקים'}
      </button>
    </div>
  );
}

// ── Main tab ──────────────────────────────────────────────────────────────────
export default function GamesTab({ games, locations = [] }: Props) {
  // Group games by round number
  const roundMap = new Map<number, GameWithTeams[]>();
  for (const g of games) {
    const r = getRoundForGame(g);
    if (!roundMap.has(r)) roundMap.set(r, []);
    roundMap.get(r)!.push(g);
  }

  // Within each round, deduplicate by (home, away) tuple. If multiple DB
  // rows exist for the same fixture (e.g. a rescheduled-fixture leftover),
  // keep the one whose game_date matches the round's canonical date; if no
  // exact-date match, prefer Finished > Live > Scheduled, then most recent.
  for (const [round, rgames] of roundMap) {
    const canonicalDate = ROUND_TO_DATE[round];
    const byFixture = new Map<string, GameWithTeams>();
    for (const g of rgames) {
      const key = `${g.home_team?.name ?? ''}>${g.away_team?.name ?? ''}`;
      const existing = byFixture.get(key);
      if (!existing) {
        byFixture.set(key, g);
        continue;
      }
      // Tiebreaker logic
      const score = (row: GameWithTeams): number => {
        let s = 0;
        if (canonicalDate && row.game_date === canonicalDate) s += 100;
        if (row.status === 'Finished') s += 10;
        else if (row.status === 'Live') s += 5;
        s += row.game_date.localeCompare('0000-00-00'); // newer date wins
        return s;
      };
      if (score(g) > score(existing)) byFixture.set(key, g);
    }
    roundMap.set(round, Array.from(byFixture.values()));
  }

  const todayIso = new Date().toISOString().slice(0, 10);

  // Skip the catch-all "round 0" bucket — those are orphan games whose
  // team pair didn't match any LIBI_SCHEDULE entry (typically duplicates
  // left behind after a reschedule, or rows with a corrupt date). Showing
  // them as "מחזור —" creates noise; they should be cleaned up at the
  // data layer instead of cluttering the admin UI.
  roundMap.delete(0);

  // Split rounds into "upcoming/active" (any game still pending in the future)
  // vs "past" (every game is Finished OR date is before today).
  const allRounds = [...roundMap.keys()].sort((a, b) => a - b);
  const upcomingRounds: number[] = [];
  const pastRounds: number[] = [];
  for (const r of allRounds) {
    const roundGames = roundMap.get(r)!;
    const hasUpcoming = roundGames.some(
      (g) => g.status !== 'Finished' && g.game_date >= todayIso,
    );
    if (hasUpcoming) upcomingRounds.push(r);
    else pastRounds.push(r);
  }

  // Active round = first upcoming round (the next one to play)
  const activeRound = upcomingRounds[0] ?? 0;

  return (
    <div className="space-y-4">
      <h2 className="text-lg font-bold text-white">Game Management</h2>
      <BulkImportButton />
      <ResetAllButton />

      {games.length === 0 ? (
        <div className="py-12 text-center text-gray-500">
          No games found. Import the schedule above or add games manually.
        </div>
      ) : (
        <div className="space-y-3">
          {upcomingRounds.length > 0 && (
            <SectionHeader
              label="מחזורים קרובים"
              sublabel={`${upcomingRounds.length} מחזורים`}
              accent="orange"
            />
          )}
          {/* Upcoming rounds first (ascending — next round at top) */}
          {upcomingRounds.map((round) => (
            <RoundSection
              key={`up-${round}`}
              round={round}
              games={roundMap.get(round)!}
              locations={locations}
              defaultOpen={false}
              isActive={round === activeRound}
            />
          ))}

          {pastRounds.length > 0 && (
            <SectionHeader
              label="מחזורים קודמים"
              sublabel={`${pastRounds.length} מחזורים שהושלמו`}
              accent="gray"
            />
          )}
          {/* Past rounds (descending — most recent at top, all collapsed) */}
          {[...pastRounds].sort((a, b) => b - a).map((round) => (
            <RoundSection
              key={`past-${round}`}
              round={round}
              games={roundMap.get(round)!}
              locations={locations}
              defaultOpen={false}
              isActive={false}
            />
          ))}
        </div>
      )}
    </div>
  );
}

// ── Section divider header ───────────────────────────────────────────────────
function SectionHeader({
  label,
  sublabel,
  accent,
}: {
  label: string;
  sublabel: string;
  accent: 'orange' | 'gray';
}) {
  const lineCls = accent === 'orange' ? 'bg-orange-500/30' : 'bg-gray-700/40';
  const labelCls = accent === 'orange' ? 'text-orange-400' : 'text-gray-400';
  return (
    <div className="flex items-center gap-3 pt-3 first:pt-0">
      <div className={`h-px flex-1 ${lineCls}`} />
      <div className="flex items-baseline gap-2 shrink-0">
        <span className={`text-xs font-black uppercase tracking-widest ${labelCls}`}>{label}</span>
        <span className="text-[10px] font-bold text-gray-500">· {sublabel}</span>
      </div>
      <div className={`h-px flex-1 ${lineCls}`} />
    </div>
  );
}

// ── Round collapsible section ─────────────────────────────────────────────────
function RoundSection({
  round, games, defaultOpen, isActive, locations,
}: {
  round: number;
  games: GameWithTeams[];
  defaultOpen: boolean;
  isActive: boolean;
  locations: string[];
}) {
  const [open, setOpen] = useState(defaultOpen);

  const total    = games.length;
  const finished = games.filter(g => g.status === 'Finished').length;
  const live     = games.filter(g => g.status === 'Live').length;
  // For DB-scheduled seasons (rows carry their own round) use the row's own
  // date; ROUND_TO_DATE only knows the static 2025-2026 dates. Otherwise prefer
  // the canonical schedule date, falling back to the row date for round 0.
  const dbScheduled = games[0]?.round != null && games[0].round > 0;
  const isoDate  = dbScheduled
    ? (games[0]?.game_date ?? '')
    : (ROUND_TO_DATE[round] ?? games[0]?.game_date ?? '');
  const date     = isoDate
    ? new Date(isoDate).toLocaleDateString('he-IL', { day: 'numeric', month: 'long', year: 'numeric' })
    : '';

  return (
    <div className={`overflow-hidden rounded-2xl border ${
      isActive
        ? 'border-orange-500/40 bg-orange-500/[0.04]'
        : 'border-gray-800 bg-gray-900/40'
    }`}>
      {/* Round header */}
      <button
        onClick={() => setOpen(v => !v)}
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-right transition hover:bg-white/[0.03]"
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className={`text-xs font-black px-2.5 py-0.5 rounded-full ${
            isActive
              ? 'bg-orange-500/20 text-orange-400 border border-orange-500/30'
              : finished === total
              ? 'bg-gray-700/60 text-gray-400 border border-gray-700'
              : 'bg-blue-900/30 text-blue-400 border border-blue-700/30'
          }`}>
            {isActive ? '← הבא' : finished === total ? '✓' : `${finished}/${total}`}
          </span>
          {live > 0 && (
            <span className="animate-pulse text-xs font-black px-2 py-0.5 rounded-full bg-red-900/40 text-red-400 border border-red-700/30">
              🔴 LIVE
            </span>
          )}
        </div>

        <div className="flex items-center gap-3">
          <div className="text-right">
            <p className={`text-sm font-black ${isActive ? 'text-orange-400' : 'text-white'}`}>
              מחזור {round === 0 ? '—' : round}
            </p>
            {date && <p className="text-xs font-bold text-gray-500">{date}</p>}
          </div>
          <span className={`text-gray-500 transition-transform duration-200 text-xs ${open ? 'rotate-180' : ''}`}>▾</span>
        </div>
      </button>

      {/* Games list */}
      {open && (
        <div className="border-t border-gray-800/60 divide-y divide-gray-800/60">
          {games.map(game => (
            <GameScoreCard key={game.id} game={game} locations={locations} />
          ))}
        </div>
      )}
    </div>
  );
}

// ── Per-game card ─────────────────────────────────────────────────────────────
function GameScoreCard({ game, locations = [] }: { game: GameWithTeams; locations?: string[] }) {
  const [open, setOpen] = useState(false);
  const [homeScore, setHomeScore] = useState(String(game.home_score));
  const [awayScore, setAwayScore] = useState(String(game.away_score));
  const [status, setStatus] = useState<GameStatus>(game.status);
  const [gameTime, setGameTime] = useState(game.game_time ?? '');
  const [location, setLocation] = useState(game.location ?? '');
  const [gameDate, setGameDate] = useState(game.game_date ?? '');
  const [delayed, setDelayed] = useState<boolean>(!!game.delayed);
  const [delayNote, setDelayNote] = useState(game.delay_note ?? '');
  const [savedDelayNote, setSavedDelayNote] = useState(game.delay_note ?? '');
  const [noteFeedback, setNoteFeedback] = useState<{ ok?: boolean; msg?: string }>({});
  const [isNotePending, startNoteTransition] = useTransition();
  const [feedback, setFeedback] = useState<{ ok?: boolean; msg?: string }>({});
  const [detailsFeedback, setDetailsFeedback] = useState<{ ok?: boolean; msg?: string }>({});
  const [isPending, startTransition] = useTransition();
  const [isDetailsPending, startDetailsTransition] = useTransition();
  const [isDelayedPending, startDelayedTransition] = useTransition();

  function handleToggleDelayed() {
    const next = !delayed;
    setDelayed(next); // optimistic
    startDelayedTransition(async () => {
      const result = await setGameDelayed(game.id, next);
      if (result?.error) setDelayed(!next); // revert on failure
    });
  }

  function handleSaveDelayNote() {
    setNoteFeedback({});
    const note = delayNote;
    startNoteTransition(async () => {
      const result = await setGameDelayNote(game.id, note);
      if (result?.error) {
        setNoteFeedback({ ok: false, msg: result.error });
      } else {
        const clean = note.replace(/\s+/g, ' ').trim();
        setDelayNote(clean);
        setSavedDelayNote(clean);
        setNoteFeedback({ ok: true, msg: clean ? 'ההערה נשמרה' : 'ההערה נמחקה' });
      }
    });
  }

  function handleSave() {
    const hs = parseInt(homeScore, 10);
    const as_ = parseInt(awayScore, 10);
    if (isNaN(hs) || isNaN(as_)) {
      setFeedback({ ok: false, msg: 'Scores must be valid numbers.' });
      return;
    }
    setFeedback({});
    startTransition(async () => {
      const result = await updateGameScore(game.id, hs, as_, status);
      if (result?.error) {
        setFeedback({ ok: false, msg: result.error });
      } else {
        setFeedback({ ok: true, msg: 'Saved!' });
        setOpen(false);
      }
    });
  }

  function handleSaveDetails() {
    setDetailsFeedback({});
    startDetailsTransition(async () => {
      const result = await updateGameDetails(game.id, gameTime, location, gameDate);
      if (result?.error) {
        setDetailsFeedback({ ok: false, msg: result.error });
      } else {
        setDetailsFeedback({ ok: true, msg: 'Updated!' });
      }
    });
  }

  const homeTeam = game.home_team.name;
  const awayTeam = game.away_team.name;
  const hasTime = game.game_time && game.game_time !== '00:00:00';
  const dateStr = new Date(`${game.game_date}T${hasTime ? game.game_time : '00:00:00'}`).toLocaleString('en-US', {
    weekday: 'short', month: 'short', day: 'numeric',
    ...(hasTime ? { hour: 'numeric', minute: '2-digit', hour12: true } : {}),
  }) + (hasTime ? '' : ' · TBD');

  return (
    <div className="bg-transparent">
      {/* Card header */}
      <div className="flex items-center justify-between gap-3 px-4 py-3">
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold text-white text-sm">
            {homeTeam} <span className="text-gray-500">vs</span> {awayTeam}
          </p>
          <p className="mt-0.5 text-xs text-gray-500">{dateStr} · {game.location}</p>
          {delayed && savedDelayNote && (
            <p className="mt-0.5 truncate text-xs text-amber-400/90">💬 {savedDelayNote}</p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {game.status === 'Finished' && (
            <span className="text-xs text-gray-500 tabular-nums">
              {game.home_score} – {game.away_score}
            </span>
          )}
          {delayed && (
            <span className="rounded-full bg-amber-500/20 px-2.5 py-0.5 text-xs font-semibold text-amber-400">
              ⏱️ דחוי
            </span>
          )}
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS_COLORS[game.status]}`}>
            {game.status}
          </span>
          <button
            onClick={() => setOpen(v => !v)}
            className="h-9 rounded-xl bg-orange-500 px-3 text-sm font-semibold text-white transition hover:bg-orange-600 active:scale-95"
          >
            {open ? 'ביטול' : 'Edit Score'}
          </button>
        </div>
      </div>

      {/* Expandable edit form */}
      {open && (
        <div className="border-t border-gray-800/60 bg-gray-950 p-4">
          <div className="mb-4 grid grid-cols-2 gap-4">
            <ScoreInput label={homeTeam} value={homeScore} onChange={setHomeScore} />
            <ScoreInput label={awayTeam} value={awayScore} onChange={setAwayScore} />
          </div>

          <div className="mb-5">
            <p className="mb-2 text-xs font-medium uppercase tracking-wide text-gray-500">Status</p>
            <div className="flex gap-2">
              {STATUS_OPTIONS.map(s => (
                <button
                  key={s}
                  onClick={() => setStatus(s)}
                  className={`h-11 flex-1 rounded-xl text-sm font-semibold transition active:scale-95 ${
                    status === s
                      ? 'bg-orange-500 text-white'
                      : 'border border-gray-700 text-gray-400 hover:border-gray-500'
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>

          <div className="mb-5">
            <p className="mb-2 text-xs font-medium uppercase tracking-wide text-gray-500">משחק דחוי</p>
            <button
              onClick={handleToggleDelayed}
              disabled={isDelayedPending}
              aria-pressed={delayed}
              className={`flex h-11 w-full items-center justify-center gap-2 rounded-xl text-sm font-semibold transition active:scale-95 disabled:opacity-60 ${
                delayed
                  ? 'bg-amber-500 text-black'
                  : 'border border-gray-700 text-gray-400 hover:border-gray-500'
              }`}
            >
              {isDelayedPending ? '…' : delayed ? '⏱️ מסומן כדחוי — לחץ לביטול' : '⏱️ סמן כמשחק דחוי'}
            </button>
            <p className="mt-1.5 text-[11px] leading-relaxed text-gray-600">
              משחק דחוי נשמר מיד ויוצג בדף הבית — ככרטיס ממתין כל עוד לא שוחק, ולאחר עדכון התוצאה כתוצאה המתויגת במספר המחזור, עד שהמחזור הבא ישוחק.
            </p>

            {delayed && (
              <div className="mt-3 rounded-xl border border-amber-500/25 bg-amber-500/[0.05] p-3">
                <label htmlFor={`delay-note-${game.id}`} className="mb-2 block text-xs font-semibold text-amber-300">
                  💬 הערה לאוהדים — סיבת הדחייה / ההפסקה
                </label>
                <div className="mb-2 flex flex-wrap gap-1.5">
                  {DELAY_NOTE_PRESETS.map(p => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => { setDelayNote(p); setNoteFeedback({}); }}
                      className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                        delayNote === p
                          ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                          : 'border-gray-700 text-gray-400 hover:border-amber-500/50 hover:text-amber-200'
                      }`}
                    >
                      {p}
                    </button>
                  ))}
                </div>
                <div className="flex gap-2">
                  <input
                    id={`delay-note-${game.id}`}
                    type="text"
                    dir="rtl"
                    value={delayNote}
                    maxLength={DELAY_NOTE_MAX}
                    onChange={e => { setDelayNote(e.target.value); setNoteFeedback({}); }}
                    placeholder="למשל: המשחק הופסק ברבע השלישי בגלל גשם, יושלם במועד חדש"
                    className="h-10 min-w-0 flex-1 rounded-xl border border-gray-700 bg-gray-900 px-3 text-sm text-white placeholder-gray-600 focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/30"
                  />
                  <button
                    type="button"
                    onClick={handleSaveDelayNote}
                    disabled={isNotePending || delayNote.trim() === savedDelayNote.trim()}
                    className="h-10 shrink-0 rounded-xl bg-amber-500 px-4 text-sm font-semibold text-black transition hover:bg-amber-400 active:scale-95 disabled:opacity-40"
                  >
                    {isNotePending ? '…' : delayNote.trim() || !savedDelayNote ? 'שמור הערה' : 'מחק הערה'}
                  </button>
                </div>
                <p className="mt-1.5 text-[11px] leading-relaxed text-gray-600">
                  מוצגת בדף הבית ובעמוד המשחק כל עוד המשחק מסומן כדחוי. {delayNote.length}/{DELAY_NOTE_MAX}
                </p>
                {noteFeedback.msg && (
                  <p className={`mt-2 rounded-lg px-3 py-1.5 text-xs ${noteFeedback.ok ? 'bg-green-900/40 text-green-400' : 'bg-red-900/40 text-red-400'}`}>
                    {noteFeedback.msg}
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="mb-4">
            <p className="mb-1.5 text-xs font-medium uppercase tracking-wide text-gray-500">תאריך המשחק <span className="normal-case text-amber-400/80">(לקביעת מועד חדש לדחיות)</span></p>
            <input
              type="date"
              value={gameDate}
              onChange={e => setGameDate(e.target.value)}
              className="h-11 w-full rounded-xl border border-gray-700 bg-gray-900 px-3 text-sm text-white focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/30"
            />
          </div>

          <div className="mb-2 grid grid-cols-2 gap-4">
            <div>
              <p className="mb-1.5 text-xs font-medium uppercase tracking-wide text-gray-500">Time</p>
              <input
                type="time"
                value={gameTime}
                onChange={e => setGameTime(e.target.value)}
                className="h-11 w-full rounded-xl border border-gray-700 bg-gray-900 px-3 text-sm text-white focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/30"
              />
            </div>
            <div>
              <p className="mb-1.5 text-xs font-medium uppercase tracking-wide text-gray-500">Location</p>
              <LocationCombobox
                value={location === 'TBD' ? '' : location}
                onChange={setLocation}
                options={locations}
                placeholder={locations.length ? 'בחר מיקום שמור או הקלד כתובת חדשה' : 'e.g. Arena name'}
                inputClassName="h-11 w-full rounded-xl border border-gray-700 bg-gray-900 px-3 text-sm text-white placeholder-gray-600 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/30"
              />
            </div>
          </div>

          {detailsFeedback.msg && (
            <p className={`mb-2 rounded-lg px-4 py-2 text-sm ${detailsFeedback.ok ? 'bg-green-900/40 text-green-400' : 'bg-red-900/40 text-red-400'}`}>
              {detailsFeedback.msg}
            </p>
          )}
          <button
            onClick={handleSaveDetails}
            disabled={isDetailsPending}
            className="mb-5 h-10 w-full rounded-xl border border-blue-600 text-sm font-semibold text-blue-400 transition hover:bg-blue-600 hover:text-white active:scale-[0.98] disabled:opacity-60"
          >
            {isDetailsPending ? 'Applying…' : '📅 Apply Date, Time & Location'}
          </button>

          {feedback.msg && (
            <p className={`mb-3 rounded-lg px-4 py-2.5 text-sm ${feedback.ok ? 'bg-green-900/40 text-green-400' : 'bg-red-900/40 text-red-400'}`}>
              {feedback.msg}
            </p>
          )}
          <button
            onClick={handleSave}
            disabled={isPending}
            className="h-12 w-full rounded-xl bg-green-600 text-base font-bold text-white transition hover:bg-green-500 active:scale-[0.98] disabled:opacity-60"
          >
            {isPending ? 'Saving…' : '✓ Save Score'}
          </button>
        </div>
      )}
    </div>
  );
}

// ── Score input ───────────────────────────────────────────────────────────────
function ScoreInput({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div>
      <p className="mb-1.5 truncate text-xs font-medium text-gray-400">{label}</p>
      <input
        type="number"
        inputMode="numeric"
        min={0}
        value={value}
        onChange={e => onChange(e.target.value)}
        className="h-16 w-full rounded-xl border border-gray-700 bg-gray-900 text-center text-2xl font-bold text-white focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/30"
      />
    </div>
  );
}
