-- Cumulative workflow evidence; no historical reinterpretation or financial backfill.
DO $$ DECLARE c RECORD; BEGIN
 FOR c IN SELECT conname FROM pg_constraint WHERE conrelid='package_variation_account_certificate_assessments'::regclass
  AND contype='c' AND pg_get_constraintdef(oid) LIKE '%signed_current_assessment <>%'
 LOOP EXECUTE format('ALTER TABLE package_variation_account_certificate_assessments DROP CONSTRAINT %I',c.conname); END LOOP;
END $$;
ALTER TABLE package_variation_account_certificate_assessments
 ADD COLUMN IF NOT EXISTS assessment_decision TEXT NOT NULL DEFAULT 'assessed';
ALTER TABLE package_variation_account_certificate_assessments
 DROP CONSTRAINT IF EXISTS chk_va_assessment_decision,
 DROP CONSTRAINT IF EXISTS chk_va_assessment_zero_meaning;
ALTER TABLE package_variation_account_certificate_assessments
 ADD CONSTRAINT chk_va_assessment_decision CHECK(assessment_decision IN('assessed','rejected','no_current_draw')),
 ADD CONSTRAINT chk_va_assessment_zero_meaning CHECK(
  (assessment_decision='assessed' AND signed_current_assessment<>0) OR
  (assessment_decision='no_current_draw' AND signed_current_assessment=0 AND
   (status<>'locked' OR (previous_certified_at_lock IS NOT NULL AND cumulative_certified_at_lock IS NOT NULL AND cumulative_certified_at_lock=previous_certified_at_lock))) OR
  (assessment_decision='rejected' AND (status<>'locked' OR
   (previous_certified_at_lock IS NOT NULL AND cumulative_certified_at_lock IS NOT NULL AND cumulative_certified_at_lock=0 AND signed_current_assessment+previous_certified_at_lock=0))));
-- A claim can be recorded while still unassessed. Its existing audit therefore
-- owns the whole-operation receipt, including initial VA creation, not a cash or
-- assessment-only record. Immutable before/after evidence remains in detail.
ALTER TABLE subcontract_payment_application_variation_audit ADD COLUMN IF NOT EXISTS workflow_request_id UUID;
CREATE UNIQUE INDEX IF NOT EXISTS uq_application_variation_workflow_request
 ON subcontract_payment_application_variation_audit(client_id,workflow_request_id) WHERE workflow_request_id IS NOT NULL;
