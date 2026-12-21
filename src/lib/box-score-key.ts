/**
 * The matchup key for "does this game have a box score" — home|away by
 * canonical team name (a home/away pair meets once a season). Kept in its own
 * module so client components (the results page cards) can use it without
 * importing the server-only lookup in box-score-games.ts.
 */
const norm = (s: string) => s.replace(/["""''`״׳]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();

/** Pass names already resolved to the Teams tab's names. */
export const boxScoreKey = (home: string, away: string) => `${norm(home)}|${norm(away)}`;
