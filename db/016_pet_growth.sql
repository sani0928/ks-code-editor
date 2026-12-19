BEGIN;
SELECT pg_advisory_xact_lock(184236297, 16);

ALTER TABLE members
  ADD COLUMN IF NOT EXISTS pet_started date,
  ADD COLUMN IF NOT EXISTS pet_seen_peak smallint DEFAULT 0 NOT NULL;

-- Existing ranks and the first rated profile are the baseline, never promotions.
UPDATE members SET pet_started = (now() AT TIME ZONE 'Asia/Seoul')::date,
  pet_seen_peak = pet_peak WHERE tier > 0 AND pet_started IS NULL;

CREATE OR REPLACE FUNCTION init_pet_growth() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.tier > 0 AND NEW.pet_started IS NULL THEN
    NEW.pet_started := (now() AT TIME ZONE 'Asia/Seoul')::date;
    NEW.pet_seen_peak := greatest(NEW.pet_peak, (NEW.tier + 4) / 5);
  ELSIF TG_OP = 'UPDATE' AND (NEW.tier + 4) / 5 < OLD.pet_peak THEN
    -- Do not replay a missed celebration on a later return to the same peak.
    NEW.pet_seen_peak := greatest(OLD.pet_seen_peak, OLD.pet_peak);
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS start_pet_growth ON members;
CREATE TRIGGER start_pet_growth BEFORE INSERT OR UPDATE OF tier ON members
  FOR EACH ROW EXECUTE FUNCTION init_pet_growth();

CREATE TABLE IF NOT EXISTS pet_rewards (
  solved_ac_id bigint NOT NULL REFERENCES members(solved_ac_id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('study','streak','weekly','pat')),
  period date NOT NULL,
  xp integer NOT NULL CHECK (xp >= 0),
  bond integer NOT NULL CHECK (bond >= 0),
  PRIMARY KEY (solved_ac_id, period, kind)
);

-- Remember the last target in effect for each week, including opt-outs.
CREATE TABLE IF NOT EXISTS pet_goal_history (
  solved_ac_id bigint NOT NULL REFERENCES members(solved_ac_id) ON DELETE CASCADE,
  week_start date NOT NULL,
  target integer CHECK (target BETWEEN 1 AND 100),
  PRIMARY KEY (solved_ac_id, week_start)
);
INSERT INTO pet_goal_history
  SELECT solved_ac_id, date_trunc('week', now() AT TIME ZONE 'Asia/Seoul')::date,
    CASE WHEN settings @> '{"enabled":true}' THEN (settings->>'weeklyTarget')::int END
  FROM learning_goals g WHERE NOT EXISTS
    (SELECT 1 FROM pet_goal_history h WHERE h.solved_ac_id=g.solved_ac_id)
ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION remember_pet_goal() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO pet_goal_history VALUES (NEW.solved_ac_id,
    date_trunc('week', now() AT TIME ZONE 'Asia/Seoul')::date,
    CASE WHEN NEW.settings @> '{"enabled":true}' THEN (NEW.settings->>'weeklyTarget')::int END)
  ON CONFLICT (solved_ac_id, week_start) DO UPDATE SET target = excluded.target;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS pet_goal_changed ON learning_goals;
CREATE TRIGGER pet_goal_changed AFTER INSERT OR UPDATE OF settings ON learning_goals
  FOR EACH ROW EXECUTE FUNCTION remember_pet_goal();
COMMIT;
