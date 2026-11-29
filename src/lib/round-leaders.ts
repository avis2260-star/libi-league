/**
 * Leaders of a league round — most points, most 3-pointers, most fouls —
 * from the player stat lines of that round's games. Pure, so it's testable.
 *
 * A player can appear twice when a matchup has duplicate games rows (an
 * Excel re-sync); the line with the most activity counts, as on the game
 * page. Ties share the lead; a category nobody has a value in has no leader.
 */

export type RoundStatLine = {
  player_id: string;
  name: string;
  team_id: string | null;
  photo_url: string | null;
  points: number;
  three_pointers: number;
  fouls: number;
};

export type LeaderPlayer = Pick<RoundStatLine, 'player_id' | 'name' | 'team_id' | 'photo_url'>;
export type Leader = { value: number; players: LeaderPlayer[] } | null;
export type RoundLeaders = { points: Leader; threes: Leader; fouls: Leader };

const total = (l: RoundStatLine) => (l.points ?? 0) + (l.three_pointers ?? 0) + (l.fouls ?? 0);

export function roundLeaders(lines: RoundStatLine[]): RoundLeaders {
  const best = new Map<string, RoundStatLine>();
  for (const l of lines) {
    const prev = best.get(l.player_id);
    if (!prev || total(l) > total(prev)) best.set(l.player_id, l);
  }
  const players = [...best.values()];

  const leaderBy = (pick: (l: RoundStatLine) => number): Leader => {
    const top = Math.max(0, ...players.map((l) => pick(l) ?? 0));
    if (top <= 0) return null;
    return {
      value: top,
      players: players
        .filter((l) => pick(l) === top)
        .sort((a, b) => a.name.localeCompare(b.name, 'he'))
        .map(({ player_id, name, team_id, photo_url }) => ({ player_id, name, team_id, photo_url })),
    };
  };

  return {
    points: leaderBy((l) => l.points),
    threes: leaderBy((l) => l.three_pointers),
    fouls: leaderBy((l) => l.fouls),
  };
}
