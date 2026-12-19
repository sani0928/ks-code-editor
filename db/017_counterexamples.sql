BEGIN;
SELECT pg_advisory_xact_lock(184236297, 17);
ALTER TABLE member_sync_documents
  DROP CONSTRAINT IF EXISTS member_sync_documents_kind_check,
  ADD CONSTRAINT member_sync_documents_kind_check CHECK (
    kind IN ('preferences','presets','exams','hints','recommendations','evaluations','counterexamples')
  );
COMMIT;
