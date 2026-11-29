import { roundLeaders, type RoundStatLine } from '@/lib/round-leaders';

const line = (player_id: string, name: string, points: number, three_pointers: number, fouls: number): RoundStatLine => ({
  player_id, name, team_id: 't1', photo_url: null, points, three_pointers, fouls,
});

describe('roundLeaders', () => {
  it('finds the leader in points, 3-pointers and fouls', () => {
    const l = roundLeaders([
      line('a', 'נדב בן ברוך', 24, 2, 3),
      line('b', 'יעקב זמנה', 23, 5, 1),
      line('c', 'סהר אישטה', 12, 1, 5),
    ]);
    expect(l.points).toEqual({ value: 24, players: [expect.objectContaining({ player_id: 'a' })] });
    expect(l.threes).toEqual({ value: 5, players: [expect.objectContaining({ player_id: 'b' })] });
    expect(l.fouls).toEqual({ value: 5, players: [expect.objectContaining({ player_id: 'c' })] });
  });

  it('lets tied players share the lead', () => {
    const l = roundLeaders([line('a', 'ב', 20, 3, 2), line('b', 'א', 18, 3, 2)]);
    expect(l.threes?.players.map((p) => p.player_id)).toEqual(['b', 'a']); // by name
    expect(l.fouls?.value).toBe(2);
  });

  it('counts a player once when a game has duplicate rows', () => {
    const l = roundLeaders([line('a', 'א', 10, 0, 0), line('a', 'א', 30, 4, 1), line('b', 'ב', 25, 0, 0)]);
    expect(l.points).toEqual({ value: 30, players: [expect.objectContaining({ player_id: 'a' })] });
  });

  it('has no leader in a category nobody has a value in', () => {
    const l = roundLeaders([line('a', 'א', 10, 0, 0)]);
    expect(l.threes).toBeNull();
    expect(l.fouls).toBeNull();
    expect(roundLeaders([]).points).toBeNull();
  });
});
