BEGIN;
SELECT pg_advisory_xact_lock(184236297, 15);

ALTER TABLE members
  ADD COLUMN IF NOT EXISTS pet_peak smallint NOT NULL DEFAULT 0 CHECK (pet_peak BETWEEN 0 AND 7),
  ADD COLUMN IF NOT EXISTS pet_settings jsonb NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS pet_revision integer NOT NULL DEFAULT 0;

-- Keep the high-water mark even when different devices refresh the profile.
CREATE OR REPLACE FUNCTION preserve_pet_peak() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.pet_peak := greatest(OLD.pet_peak, (NEW.tier + 4) / 5, 0);
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS member_pet_peak ON members;
CREATE TRIGGER member_pet_peak BEFORE INSERT OR UPDATE OF tier, pet_peak ON members
  FOR EACH ROW EXECUTE FUNCTION preserve_pet_peak();
UPDATE members SET pet_peak = (tier + 4) / 5 WHERE pet_peak < (tier + 4) / 5;
COMMIT;
