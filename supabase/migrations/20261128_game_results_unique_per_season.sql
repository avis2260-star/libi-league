-- game_results was unique on (round, home_team, away_team) across ALL seasons
-- — a rule from before the table had a season column, which the season
-- migration (20260521_add_season_column.sql) extended for the playoff tables
-- but not for this one. Most fixtures repeat from season to season (same
-- round, same home/away), so a new season's result clashed with last
-- season's and the Excel upload failed with:
--   duplicate key value violates unique constraint
--   "game_results_round_home_team_away_team_key"
--
-- Make it one result per game PER SEASON. Nothing upserts on the old key (the
-- upload and the sync-log rollback only insert), so no code depends on it.

ALTER TABLE public.game_results
  DROP CONSTRAINT IF EXISTS game_results_round_home_team_away_team_key;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'game_results_season_round_home_team_away_team_key'
  ) THEN
    ALTER TABLE public.game_results
      ADD CONSTRAINT game_results_season_round_home_team_away_team_key
      UNIQUE (season, round, home_team, away_team);
  END IF;
END $$;
