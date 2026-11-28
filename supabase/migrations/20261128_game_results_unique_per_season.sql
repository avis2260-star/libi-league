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

-- Checked by relation name (not only pg_constraint): a unique INDEX with this
-- name may already exist, and adding the constraint would then fail with
-- "relation ... already exists" — rolling back the DROP above with it.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_class
    WHERE relname = 'game_results_season_round_home_team_away_team_key'
  ) THEN
    ALTER TABLE public.game_results
      ADD CONSTRAINT game_results_season_round_home_team_away_team_key
      UNIQUE (season, round, home_team, away_team);
  END IF;
END $$;

-- Check afterwards (read-only): the old key must be gone, and a UNIQUE on
-- (season, round, home_team, away_team) present.
--   SELECT conname, pg_get_constraintdef(oid) FROM pg_constraint
--    WHERE conrelid = 'public.game_results'::regclass;
--   SELECT indexname, indexdef FROM pg_indexes WHERE tablename = 'game_results';
