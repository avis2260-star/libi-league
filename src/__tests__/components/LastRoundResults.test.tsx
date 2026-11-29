/** @jest-environment jsdom */
import '@testing-library/jest-dom';
import { render, screen, within } from '@testing-library/react';

jest.mock('@/lib/supabase-admin', () => ({ supabaseAdmin: { from: jest.fn() } }));
jest.mock('@/lib/supabase', () => ({ getTeams: jest.fn() }));
jest.mock('@/lib/get-lang', () => ({ getLang: jest.fn().mockResolvedValue('he'), st: (he: string) => he }));
jest.mock('@/lib/current-season', () => ({ getCurrentSeason: jest.fn().mockResolvedValue('2026-2027') }));
jest.mock('@/lib/season-schedule', () => ({ getSeasonSchedule: jest.fn().mockResolvedValue([]) }));

import { supabaseAdmin } from '@/lib/supabase-admin';
import { getTeams } from '@/lib/supabase';

// A chainable, awaitable stand-in for a Supabase query (the shared helper in
// ../helpers imports next/server, which doesn't load under jsdom).
function queryResult(response: { data?: unknown; error?: unknown }) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const b: any = {};
  for (const m of ['select', 'eq', 'neq', 'in', 'or', 'not', 'order', 'limit']) b[m] = () => b;
  b.then = (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => Promise.resolve(response).then(res, rej);
  return b;
}
import LastRoundResults from '@/components/LastRoundResults';

const fromMock = supabaseAdmin.from as jest.Mock;
const names = ['ידרסל חדרה', 'חולון', 'ראשון גפן לציון', 'בני נתניה', 'גוטלמן השרון', 'גלי בת-ים'];
(getTeams as jest.Mock).mockResolvedValue(names.map((name, i) => ({ id: `t${i}`, name, logo_url: null })));

const result = (home: string, away: string, hs: number, as: number) => ({
  round: 4, date: '28.11.26', home_team: home, away_team: away, home_score: hs, away_score: as, techni: false, division: 'North',
});
const gameRow = (id: string, home: string, away: string, quarters = false) => ({
  id, home_team: { name: home }, away_team: { name: away },
  home_quarters: quarters ? [20, 20, 20, 27] : null, away_quarters: quarters ? [15, 15, 20, 20] : null,
});

const DEFAULT_STATS = [
  { game_id: 'g1', player_id: 'p1', points: 24, three_pointers: 2, fouls: 3, player: { id: 'p1', name: 'יוסי כהן', team_id: 't0', photo_url: null } },
  { game_id: 'g1', player_id: 'p2', points: 15, three_pointers: 4, fouls: 5, player: { id: 'p2', name: 'דני לוי', team_id: 't1', photo_url: null } },
];
let statRowsData: unknown[] = DEFAULT_STATS;

beforeEach(() => {
  statRowsData = DEFAULT_STATS;
  fromMock.mockImplementation((table: string) => {
    if (table === 'game_results') {
      return queryResult({
        data: [
          result('ידרסל חדרה', 'חולון', 87, 70),          // player stats
          result('ראשון גפן לציון', 'בני נתניה', 63, 56), // quarters only
          result('גוטלמן השרון', 'גלי בת-ים', 44, 38),    // nothing
        ],
        error: null,
      });
    }
    if (table === 'games') {
      const b = queryResult({ data: [], error: null });
      // the video query filters with .not(); the season-games query doesn't
      let videos = false;
      b.not = () => { videos = true; return b; };
      b.then = (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) =>
        Promise.resolve({
          data: videos ? [] : [
            gameRow('g1', 'ידרסל חדרה', 'חולון'),
            gameRow('g2', 'ראשון גפן לציון', 'בני נתניה', true),
            gameRow('g3', 'גוטלמן השרון', 'גלי בת-ים'),
          ],
          error: null,
        }).then(res, rej);
      return b;
    }
    if (table === 'game_stats') return queryResult({ data: statRowsData, error: null });
    return queryResult({ data: [], error: null });
  });
});

describe('LastRoundResults — stats icon', () => {
  it('marks the games that have a box score and links them straight to it', async () => {
    render(await LastRoundResults());
    expect(screen.getAllByText(/📊/)).toHaveLength(2);

    // the game card's link (a team name can also appear in the leaders strip)
    const linkOf = (team: string) =>
      screen.getAllByText(team).map((e) => e.closest('a')).find((a) => a?.getAttribute('href')?.startsWith('/games'))!;
    expect(linkOf('ידרסל חדרה')).toHaveAttribute('href', `/games/4/${encodeURIComponent('ידרסל חדרה')}#box-score`);
    expect(linkOf('ראשון גפן לציון')).toHaveAttribute('href', `/games/4/${encodeURIComponent('ראשון גפן לציון')}#box-score`);
    expect(linkOf('גוטלמן השרון')).toHaveAttribute('href', `/games/4/${encodeURIComponent('גוטלמן השרון')}`);
  });
});

describe('LastRoundResults — round leaders', () => {
  it('shows the leaders in points, 3-pointers and fouls, with how many games they come from', async () => {
    render(await LastRoundResults());
    expect(screen.getByText('🏆 מובילי המחזור')).toBeInTheDocument();
    expect(screen.getByText('לפי 1 מתוך 3 משחקים עם סטטיסטיקה')).toBeInTheDocument();

    const card = (label: string) => screen.getByText(label).closest('div.flex.items-center') as HTMLElement;
    expect(card('🏀 מוביל הנקודות')).toHaveTextContent('יוסי כהן');
    expect(card('🏀 מוביל הנקודות')).toHaveTextContent('24');
    expect(card('🎯 מוביל השלשות')).toHaveTextContent('דני לוי');
    expect(card('🎯 מוביל השלשות')).toHaveTextContent('4');
    expect(card('⚠️ מוביל העבירות')).toHaveTextContent('דני לוי');
    expect(screen.getAllByRole('link', { name: 'יוסי כהן' })[0]).toHaveAttribute('href', '/players/p1');
  });
});

describe('LastRoundResults — tied leaders', () => {
  const tiedFouls = (n: number) =>
    Array.from({ length: n }, (_, i) => ({
      game_id: 'g1', player_id: `p${i}`, points: 20 - i, three_pointers: 0, fouls: 5,
      player: { id: `p${i}`, name: `שחקן ${i + 1}`, team_id: `t${i % 3}`, photo_url: i === 0 ? 'https://x/p0.jpg' : null },
    }));
  const foulsCard = () => screen.getByText(/מוביל העבירות/).closest('div.flex') as HTMLElement;

  it('lists every tied player with their own team', async () => {
    statRowsData = tiedFouls(3);
    render(await LastRoundResults());
    const card = foulsCard();
    expect(card).toHaveTextContent('שוויון (3)');
    const rows = within(card).getAllByRole('listitem');
    expect(rows.map((r) => r.textContent)).toEqual([
      'שחקן 1ידרסל חדרה', 'שחקן 2חולון', 'שחקן 3ראשון גפן לציון',
    ]);
    expect(within(card).getByRole('link', { name: 'שחקן 3' })).toHaveAttribute('href', '/players/p2');
    // a tie shows the category icon, not one player's photo
    expect(card.querySelector('img')).toBeNull();
  });

  it('names the players beyond five in a "+N" tooltip', async () => {
    statRowsData = tiedFouls(7);
    render(await LastRoundResults());
    const card = foulsCard();
    expect(within(card).getAllByRole('link')).toHaveLength(5);
    expect(card.querySelector('[title]')).toHaveAttribute('title', 'שחקן 6 (ראשון גפן לציון), שחקן 7 (ידרסל חדרה)');
  });
});
