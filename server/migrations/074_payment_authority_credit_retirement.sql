-- Distinct, append-only retirement of exceptional PA following an approved
-- certificate credit. No cash reversal, formal commitment change or backfill.
ALTER TABLE package_variation_account_authority_allocations
 ADD COLUMN IF NOT EXISTS credit_assessment_id UUID REFERENCES package_variation_account_certificate_assessments(id) ON DELETE RESTRICT;
DO $$ DECLARE c RECORD; BEGIN
 FOR c IN SELECT conname FROM pg_constraint
   WHERE conrelid='package_variation_account_authority_allocations'::regclass
     AND contype='c' AND pg_get_constraintdef(oid) LIKE '%allocation_kind%'
 LOOP EXECUTE format('ALTER TABLE package_variation_account_authority_allocations DROP CONSTRAINT %I',c.conname); END LOOP;
END $$;
ALTER TABLE package_variation_account_authority_allocations
 ADD CONSTRAINT chk_va_authority_kind CHECK(allocation_kind IN('authority','reversal','credit_retirement')),
 ADD CONSTRAINT chk_va_authority_kind_reference CHECK(
  (allocation_kind='authority' AND reverses_allocation_id IS NULL) OR
  (allocation_kind IN('reversal','credit_retirement') AND reverses_allocation_id IS NOT NULL)),
 ADD CONSTRAINT chk_va_credit_retirement_source CHECK(
  (allocation_kind='credit_retirement' AND source_type='payment_authority' AND credit_assessment_id IS NOT NULL AND payment_authority_decision_line_id IS NULL)
  OR (allocation_kind<>'credit_retirement' AND credit_assessment_id IS NULL));
ALTER TABLE package_variation_account_authority_allocations DROP CONSTRAINT IF EXISTS chk_va_payment_authority_source_fk;
ALTER TABLE package_variation_account_authority_allocations ADD CONSTRAINT chk_va_payment_authority_source_fk CHECK(
 (source_type='payment_authority' AND future_source_id IS NOT NULL AND
  ((allocation_kind='credit_retirement' AND credit_assessment_id IS NOT NULL AND payment_authority_decision_line_id IS NULL)
   OR (allocation_kind<>'credit_retirement' AND payment_authority_decision_line_id IS NOT NULL)))
 OR (source_type<>'payment_authority' AND payment_authority_decision_line_id IS NULL));
CREATE UNIQUE INDEX IF NOT EXISTS uq_va_credit_retirement_assessment_origin
 ON package_variation_account_authority_allocations(client_id,credit_assessment_id,reverses_allocation_id)
 WHERE allocation_kind='credit_retirement';
DO $$ DECLARE c RECORD; BEGIN
 FOR c IN SELECT conname FROM pg_constraint WHERE conrelid='package_variation_account_authority_audit'::regclass
   AND contype='c' AND pg_get_constraintdef(oid) LIKE '%action%'
 LOOP EXECUTE format('ALTER TABLE package_variation_account_authority_audit DROP CONSTRAINT %I',c.conname); END LOOP;
END $$;
ALTER TABLE package_variation_account_authority_audit ADD CONSTRAINT chk_va_credit_retirement_audit_action
 CHECK(action IN('allocated','substituted','reversed','credit_retired'));

CREATE OR REPLACE FUNCTION validate_va_payment_authority_source() RETURNS trigger AS $$
DECLARE origin package_variation_account_authority_allocations%ROWTYPE;
 credit RECORD; consumed NUMERIC; substituted NUMERIC; retired NUMERIC; limit_amount NUMERIC;
BEGIN
 IF NEW.source_type<>'payment_authority' THEN RETURN NEW; END IF;
 IF NEW.allocation_kind<>'credit_retirement' THEN
  IF NOT EXISTS(SELECT 1 FROM payment_authority_decision_lines l
    JOIN payment_authority_decisions d ON d.id=l.decision_id AND d.client_id=l.client_id
    WHERE l.id=NEW.payment_authority_decision_line_id AND l.client_id=NEW.client_id
      AND l.package_id=NEW.package_id AND l.variation_account_item_id=NEW.variation_account_item_id
      AND l.signed_new_commercial_authority=NEW.signed_allocated_amount)
  THEN RAISE EXCEPTION 'Payment Authority VA allocation must exactly reference its decision line'; END IF;
  RETURN NEW;
 END IF;
 SELECT a.*,c.certificate_number INTO credit
  FROM package_variation_account_certificate_assessments a
  JOIN package_payment_certificates c ON c.client_id=a.client_id AND c.id=a.certificate_id
  WHERE a.id=NEW.credit_assessment_id AND a.client_id=NEW.client_id
    AND a.package_id=NEW.package_id AND a.variation_account_item_id=NEW.variation_account_item_id
    AND a.development_id=NEW.development_id
    AND a.status='locked' AND c.status='locked' FOR UPDATE OF a;
 SELECT * INTO origin FROM package_variation_account_authority_allocations
  WHERE id=NEW.reverses_allocation_id AND client_id=NEW.client_id
    AND package_id=NEW.package_id AND variation_account_item_id=NEW.variation_account_item_id
    AND source_type='payment_authority' AND allocation_kind='authority' FOR UPDATE;
 IF origin.id IS NULL OR credit.id IS NULL
   OR NEW.future_source_id<>NEW.credit_assessment_id::text
   OR sign(NEW.signed_allocated_amount)<>sign(credit.signed_current_assessment)
   OR sign(NEW.signed_allocated_amount)=sign(origin.signed_allocated_amount)
   OR credit.previous_certified_at_lock IS NULL
   OR sign(credit.previous_certified_at_lock)=sign(credit.signed_current_assessment)
   OR NOT EXISTS(SELECT 1 FROM payment_authority_decision_lines origin_line
      JOIN package_payment_certificates pc ON pc.client_id=origin_line.client_id AND pc.id=origin_line.certificate_id
      WHERE origin_line.id=origin.payment_authority_decision_line_id AND origin_line.client_id=NEW.client_id
        AND pc.certificate_number<credit.certificate_number)
 THEN RAISE EXCEPTION 'Credit retirement requires an earlier PA and the canonical Locked credit identity'; END IF;
 SELECT COALESCE(SUM(ABS(signed_allocated_amount)),0) INTO consumed
  FROM package_variation_account_authority_allocations WHERE client_id=NEW.client_id AND reverses_allocation_id=origin.id;
 SELECT COALESCE(SUM(ABS(signed_substituted_amount)),0) INTO substituted
  FROM package_variation_account_authority_substitutions WHERE client_id=NEW.client_id AND predecessor_allocation_id=origin.id;
 IF consumed+substituted+ABS(NEW.signed_allocated_amount)>ABS(origin.signed_allocated_amount)
 THEN RAISE EXCEPTION 'Credit retirement exceeds effective unsubstituted Payment Authority'; END IF;
 limit_amount:=LEAST(ABS(credit.signed_current_assessment),ABS(credit.previous_certified_at_lock));
 SELECT COALESCE(SUM(ABS(r.signed_allocated_amount)),0) INTO retired
  FROM package_variation_account_authority_allocations r
  WHERE r.client_id=NEW.client_id AND r.allocation_kind='credit_retirement' AND r.credit_assessment_id=credit.id;
 IF retired+ABS(NEW.signed_allocated_amount)>limit_amount
 THEN RAISE EXCEPTION 'Cumulative retirement exceeds the eligible certificate credit'; END IF;
 RETURN NEW;
END; $$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION prevent_credit_retirement_substitution() RETURNS trigger AS $$ BEGIN
 IF EXISTS(SELECT 1 FROM package_variation_account_authority_allocations a
   WHERE a.client_id=NEW.client_id AND a.id IN(NEW.predecessor_allocation_id,NEW.successor_allocation_id)
     AND a.allocation_kind='credit_retirement')
 THEN RAISE EXCEPTION 'Credit retirement is not reusable authority for substitution'; END IF;
 RETURN NEW;
END; $$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS trg_va_no_credit_retirement_substitution ON package_variation_account_authority_substitutions;
CREATE TRIGGER trg_va_no_credit_retirement_substitution BEFORE INSERT ON package_variation_account_authority_substitutions
 FOR EACH ROW EXECUTE FUNCTION prevent_credit_retirement_substitution();
