-- 079_application_variation_grouping.sql
-- PO-001 Slice 7A correction: governed resolution of a contractor application variation line
-- into a multi-cost-code variation group (design addendum §18.3, §18.8).
--
-- Problem corrected: an application variation line could be resolved only by matching ONE
-- Variation Account item. A contractor variation recorded once and assessed through a
-- multi-code group left its application line "unresolved", so the ordinary reconcile route could
-- assess the same claim again as a separate liability (duplicate certified exposure).
--
-- Additive only. No existing row is converted, re-attributed or rewritten.
--   1. subcontract_payment_application_variation_lines gains variation_group_id and
--      variation_group_claim_id (both nullable; existing rows stay NULL) and a fourth explicit
--      reconciliation state, 'grouped'. A grouped line is resolved against the specific
--      append-only group claim it evidences (claim sequence N of CV-xxxx). The claim's
--      allocation sets and allocations remain reachable through that claim, so the original
--      claim and its accepted allocation stay traceable after later claim revisions.
--      The group reference is held alongside so one application cannot resolve two lines into
--      the same group, and so the claim-to-group consistency is provable.
--   2. The two 034 CHECK constraints are widened (NOT VALID + VALIDATE; every existing row
--      already satisfies them): 'grouped' requires a group and claim and NO Variation Account
--      item; 'matched' / 'unresolved' / 'new' require no group linkage. A line is therefore
--      either single-code matched or grouped, never both.
--   3. Exclusivity: one line per group claim (partial unique index) and one grouped line per
--      application per group.
--   4. guard_application_variation_group_linkage() (a NEW trigger; the 034/043 guard is not
--      redefined, so a suite re-applying 034/043 cannot strip it):
--        - grouping is valid only for a claim of the same tenant whose group belongs to the
--          same tenant and package, whose source is this line's payment application
--          certificate, and whose contractor claim equals the line's cumulative claim;
--        - a matched line can never become grouped (no silent detachment of a VA item);
--        - once grouped, the line is immutable: state, linkage and claim values cannot be
--          changed or cleared (correction is a later governed claim, never an unlink).
--      The existing 043 guard still confines every change to a recorded application on a Draft
--      certificate and still permits deletion only with a disposable Draft certificate (which a
--      group claim, RESTRICT-referencing that certificate, already prevents).
--
-- Locking: ADD COLUMN without default is metadata-only. Dropping and re-adding the two CHECKs
-- takes a brief ACCESS EXCLUSIVE lock; the re-added constraints are validated under SHARE
-- UPDATE EXCLUSIVE. Partial unique indexes are built over all-NULL columns. The new trigger
-- takes a brief lock on the lines table. No backfill.
--
-- Rollback: the pre-079 API never writes the new columns or 'grouped'. If grouped lines exist,
-- a pre-079 API would show them as unmatched again (it filters on the VA item only), and any
-- attempt to reconcile them is refused by the 079 trigger, so no duplicate liability can be
-- created; rolling the API back is therefore schema-compatible but loses the grouped view until
-- re-release (capability-aware rollback). Removing 079 itself would discard linkage evidence and
-- is not a routine rollback.

ALTER TABLE subcontract_payment_application_variation_lines
  ADD COLUMN IF NOT EXISTS variation_group_id UUID REFERENCES package_variation_groups(id) ON DELETE RESTRICT;
ALTER TABLE subcontract_payment_application_variation_lines
  ADD COLUMN IF NOT EXISTS variation_group_claim_id UUID REFERENCES package_variation_group_claims(id) ON DELETE RESTRICT;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='chk_application_variation_reconciliation'
                  AND conrelid='subcontract_payment_application_variation_lines'::regclass
                  AND pg_get_constraintdef(oid) LIKE '%grouped%') THEN
    ALTER TABLE subcontract_payment_application_variation_lines DROP CONSTRAINT IF EXISTS chk_application_variation_reconciliation;
    ALTER TABLE subcontract_payment_application_variation_lines ADD CONSTRAINT chk_application_variation_reconciliation
      CHECK (reconciliation_state IN ('unresolved','matched','new','grouped')) NOT VALID;
    ALTER TABLE subcontract_payment_application_variation_lines VALIDATE CONSTRAINT chk_application_variation_reconciliation;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='chk_application_variation_match_state'
                  AND conrelid='subcontract_payment_application_variation_lines'::regclass
                  AND pg_get_constraintdef(oid) LIKE '%grouped%') THEN
    ALTER TABLE subcontract_payment_application_variation_lines DROP CONSTRAINT IF EXISTS chk_application_variation_match_state;
    ALTER TABLE subcontract_payment_application_variation_lines ADD CONSTRAINT chk_application_variation_match_state CHECK (
      (reconciliation_state = 'matched' AND variation_account_item_id IS NOT NULL AND variation_group_id IS NULL AND variation_group_claim_id IS NULL) OR
      (reconciliation_state IN ('unresolved','new') AND variation_account_item_id IS NULL AND variation_group_id IS NULL AND variation_group_claim_id IS NULL) OR
      (reconciliation_state = 'grouped' AND variation_account_item_id IS NULL AND variation_group_id IS NOT NULL AND variation_group_claim_id IS NOT NULL)
    ) NOT VALID;
    ALTER TABLE subcontract_payment_application_variation_lines VALIDATE CONSTRAINT chk_application_variation_match_state;
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_application_variation_group_claim
  ON subcontract_payment_application_variation_lines(variation_group_claim_id)
  WHERE variation_group_claim_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_application_variation_group_per_application
  ON subcontract_payment_application_variation_lines(client_id, application_id, variation_group_id)
  WHERE variation_group_id IS NOT NULL;

CREATE OR REPLACE FUNCTION guard_application_variation_group_linkage() RETURNS trigger AS $$
-- PO-001-S7A application grouping v1
DECLARE claim_row RECORD; app_row RECORD;
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.reconciliation_state = 'grouped' THEN
    IF NEW.reconciliation_state IS DISTINCT FROM OLD.reconciliation_state
       OR NEW.variation_group_id IS DISTINCT FROM OLD.variation_group_id
       OR NEW.variation_group_claim_id IS DISTINCT FROM OLD.variation_group_claim_id
       OR NEW.variation_account_item_id IS DISTINCT FROM OLD.variation_account_item_id
       OR NEW.contractor_variation_value IS DISTINCT FROM OLD.contractor_variation_value
       OR NEW.previous_claim IS DISTINCT FROM OLD.previous_claim
       OR NEW.current_claim IS DISTINCT FROM OLD.current_claim
       OR NEW.cumulative_claim IS DISTINCT FROM OLD.cumulative_claim
       OR NEW.client_id IS DISTINCT FROM OLD.client_id
       OR NEW.package_id IS DISTINCT FROM OLD.package_id
       OR NEW.application_id IS DISTINCT FROM OLD.application_id THEN
      RAISE EXCEPTION 'A grouped application variation line is resolved against its variation group claim and cannot be changed, detached or reconciled separately'
        USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.reconciliation_state <> 'grouped' THEN
    IF TG_OP = 'UPDATE' AND (NEW.variation_group_id IS NOT NULL OR NEW.variation_group_claim_id IS NOT NULL) THEN
      RAISE EXCEPTION 'Variation group linkage requires the grouped reconciliation state' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' AND (OLD.reconciliation_state = 'matched' OR OLD.variation_account_item_id IS NOT NULL) THEN
    RAISE EXCEPTION 'A matched application variation line cannot be regrouped; its Variation Account match is retained'
      USING ERRCODE = 'check_violation';
  END IF;
  SELECT c.id, c.client_id, c.variation_group_id, c.contractor_claim, c.source_type, c.source_certificate_id,
         g.client_id AS group_client_id, g.package_id AS group_package_id
    INTO claim_row
    FROM package_variation_group_claims c
    JOIN package_variation_groups g ON g.id = c.variation_group_id
   WHERE c.id = NEW.variation_group_claim_id;
  IF NOT FOUND OR claim_row.client_id <> NEW.client_id OR claim_row.group_client_id <> NEW.client_id
     OR claim_row.group_package_id <> NEW.package_id OR claim_row.variation_group_id <> NEW.variation_group_id THEN
    RAISE EXCEPTION 'Variation group claim must belong to the same company, package and group as the application line'
      USING ERRCODE = 'check_violation';
  END IF;
  SELECT a.client_id, a.package_id, a.certificate_id, a.status INTO app_row
    FROM subcontract_payment_applications a WHERE a.id = NEW.application_id;
  IF NOT FOUND OR app_row.client_id <> NEW.client_id OR app_row.package_id <> NEW.package_id OR app_row.status <> 'recorded'
     OR app_row.certificate_id IS NULL OR claim_row.source_type <> 'payment_application'
     OR claim_row.source_certificate_id IS DISTINCT FROM app_row.certificate_id THEN
    RAISE EXCEPTION 'Variation group claim must be sourced from this application''s certificate'
      USING ERRCODE = 'check_violation';
  END IF;
  IF claim_row.contractor_claim <> NEW.cumulative_claim THEN
    RAISE EXCEPTION 'Variation group claim must equal the application line cumulative claim'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_application_variation_group_linkage ON subcontract_payment_application_variation_lines;
CREATE TRIGGER trg_application_variation_group_linkage BEFORE INSERT OR UPDATE
  ON subcontract_payment_application_variation_lines FOR EACH ROW EXECUTE FUNCTION guard_application_variation_group_linkage();
