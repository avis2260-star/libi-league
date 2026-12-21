/** @jest-environment jsdom */
import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';

jest.mock('@/components/TranslationProvider', () => ({
  useLang: () => ({ t: (s: string) => s, lang: 'he' }),
}));

import ResultsContent from '@/app/results/ResultsContent';
import { boxScoreKey } from '@/lib/box-score-key';
import type { GameResult } from '@/lib/league-data';

const result = (round: number, home: string, away: string, sh: number, sa: number): GameResult => ({
  round, date: '28.11.26', division: 'North', home, away, sh, sa, techni: '',
});
const games = [
  result(4, 'ידרסל חדרה', 'חולון', 87, 70),
  result(4, 'גוטלמן השרון', 'גלי בת-ים', 44, 38),
  result(3, 'בני נתניה', 'ראשון גפן לציון', 56, 63),
];
const keys = [boxScoreKey('ידרסל חדרה', 'חולון'), boxScoreKey('בני נתניה', 'ראשון גפן לציון')];
const linkOf = (team: string) => screen.getByText(team).closest('a')!;

describe('ResultsContent — stats icon', () => {
  it('tags the games with a box score and links them straight to it', () => {
    render(<ResultsContent games={games} logos={{}} roundDates={{}} boxScoreKeys={keys} />);
    expect(screen.getAllByText(/📊/)).toHaveLength(2);
    expect(linkOf('ידרסל חדרה')).toHaveAttribute('href', `/games/4/${encodeURIComponent('ידרסל חדרה')}#box-score`);
    expect(linkOf('גוטלמן השרון')).toHaveAttribute('href', `/games/4/${encodeURIComponent('גוטלמן השרון')}`);
  });

  it('keeps the archived season in the link, before the box-score anchor', () => {
    render(<ResultsContent games={games} logos={{}} roundDates={{}} boxScoreKeys={keys} archiveSeason="2025-2026" />);
    expect(linkOf('בני נתניה')).toHaveAttribute(
      'href', `/games/3/${encodeURIComponent('בני נתניה')}?season=2025-2026#box-score`,
    );
  });

  it('shows no tags without box scores', () => {
    render(<ResultsContent games={games} logos={{}} roundDates={{}} />);
    expect(screen.queryByText(/📊/)).not.toBeInTheDocument();
  });
});
