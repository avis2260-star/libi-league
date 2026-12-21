jest.mock('@/lib/supabase-admin', () => ({ supabaseAdmin: { from: jest.fn() } }));

import { supabaseAdmin } from '@/lib/supabase-admin';
import { queryResult } from '../helpers/supabase-mock';
import { seasonBoxScoreKeys, boxScoreKey } from '@/lib/box-score-games';

const fromMock = supabaseAdmin.from as jest.Mock;
const game = (id: string, home: string, away: string, quarters = false) => ({
  id, home_team: { name: home }, away_team: { name: away },
  home_quarters: quarters ? [10, 10, 10, 10] : null, away_quarters: quarters ? [9, 9, 9, 9] : null,
});

function mockDb(games: unknown[], statPages: { game_id: string }[][]) {
  const ranges: [number, number][] = [];
  fromMock.mockImplementation((table: string) => {
    if (table === 'games') return queryResult({ data: games, error: null });
    const b = queryResult({ data: [], error: null });
    let page = 0;
    b.range = (from: number, to: number) => { ranges.push([from, to]); page = from / 1000; return b; };
    b.then = (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) =>
      Promise.resolve({ data: statPages[page] ?? [], error: null }).then(res, rej);
    return b;
  });
  return ranges;
}

beforeEach(() => jest.clearAllMocks());

describe('seasonBoxScoreKeys', () => {
  it('marks games with player stats or a quarter breakdown, by resolved matchup', async () => {
    mockDb(
      [game('g1', 'חולון', 'בני נתניה'), game('g2', 'גלי בת-ים', 'ידרסל חדרה', true), game('g3', 'א', 'ב')],
      [[{ game_id: 'g1' }, { game_id: 'g1' }]],
    );
    const resolve = (n: string) => (n === 'חולון' ? 'הפועל חולון' : n);
    const keys = await seasonBoxScoreKeys('2026-2027', resolve);
    expect(new Set(keys)).toEqual(new Set([
      boxScoreKey('הפועל חולון', 'בני נתניה'),
      boxScoreKey('גלי בת-ים', 'ידרסל חדרה'),
    ]));
  });

  it('reads stat lines past the 1000-row page limit', async () => {
    const full = Array.from({ length: 1000 }, () => ({ game_id: 'g1' }));
    const ranges = mockDb([game('g1', 'א', 'ב'), game('g2', 'ג', 'ד')], [full, [{ game_id: 'g2' }]]);
    const keys = await seasonBoxScoreKeys('2026-2027', (n) => n);
    expect(ranges).toEqual([[0, 999], [1000, 1999]]);
    expect(keys).toContain(boxScoreKey('ג', 'ד'));
  });

  it('returns nothing rather than failing when the lookup breaks', async () => {
    fromMock.mockImplementation(() => { throw new Error('db down'); });
    await expect(seasonBoxScoreKeys('2026-2027', (n) => n)).resolves.toEqual([]);
  });
});
