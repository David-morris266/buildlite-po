-- 078_variation_grouping.sql
-- PO-001 Slice 6: multi-cost-code variation grouping and governed Variation Account and
-- payment-discovered attribution (design §6, addendum §2, §8, §11; S5-S8, S11, S26-S29).
--
-- Additive only. No existing row is converted, re-attributed or rewritten.
--   1. package_variation_groups (+ sequences): presentation and grouping identity only.
--      A group (CV-0001) carries a contractor reference and description; it holds no
--      money, no forecast, no commitment and no authority. It exists only on contractual
--      (identity_basis = 'contract') packages, which remain dormant until Slice 7.
--   2. package_variation_account_items gains variation_group_id, variation_group_line and
--      cost_code_id. Allocation lines are ordinary Variation Account items: each keeps its
--      own forecast, claims, assessments, authority, formalisation and retirement. Existing
--      items keep NULL (legacy single-code attribution through the package code). The
--      identity trigger is redefined with every original 033/043 protection unchanged,
--      and the new columns may each be set exactly once (NULL -> value), never changed or
--      cleared, so a relied-upon allocation can never change identity or code.
--   3. package_variation_group_claims, _claim_allocation_sets, _claim_allocations:
--      append-only evidence. A contractor claim is recorded once for the group; an
--      allocation set (contractor breakdown, QS allocation, or accepted pro-rata proposal
--      with frozen weights and provenance) distributes it in integer pence across the
--      group's lines. A deferred constraint trigger proves at commit that every set
--      reconciles exactly to its claim and only allocates to lines of the same group.
--   4. package_variation_group_requests: durable request identity for atomic group saves
--      (uncertain-response replay returns the original result once; a different payload
--      under the same identity is refused).
--   5. package_payment_discovered_items.cost_code_id: governed canonical attribution for a
--      payment-discovered item on a multi-code contractual package, set at creation and
--      immutable (redefined locked-fact trigger keeps every 032/043 protection).
--
-- Locking: CREATE TABLE takes locks only on new tables plus brief SHARE ROW EXCLUSIVE locks
-- on referenced tables for foreign keys. ADD COLUMN without a default is metadata-only (no
-- rewrite). CREATE OR REPLACE FUNCTION and trigger re-creation take brief locks on the
-- owning tables. The partial unique index is built on the (currently all-NULL) group
-- column and is effectively empty. No data backfill.

-- 1. Groups.
CREATE TABLE IF NOT EXISTS package_variation_group_sequences (
  client_id   UUID NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  package_id  UUID NOT NULL REFERENCES packages(id) ON DELETE CASCADE,
  next_number INTEGER NOT NULL DEFAULT 1 CHECK (next_number > 0),
  PRIMARY KEY (client_id, package_id)
);

CREATE TABLE IF NOT EXISTS package_variation_groups (
  id                          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id                   UUID NOT NULL REFERENCES clients(id) ON DELETE RESTRICT,
  development_id              TEXT NOT NULL REFERENCES developments(id) ON DELETE RESTRICT,
  package_id                  UUID NOT NULL REFERENCES packages(id) ON DELETE RESTRICT,
  group_reference             TEXT NOT NULL,
  contractor_reference        TEXT,
  description                 TEXT NOT NULL,
  status                      TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'withdrawn')),
  version                     INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
  created_by_user_id          UUID NOT NULL REFERENCES buildlite_users(id) ON DELETE RESTRICT,
  created_by_membership_id    UUID NOT NULL REFERENCES client_user_memberships(id) ON DELETE RESTRICT,
  created_by_provider_user_id TEXT NOT NULL,
  created_by_display_name     TEXT NOT NULL,
  created_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_pvg_reference CHECK (group_reference ~ '^CV-[0-9]{4,}$'),
  CONSTRAINT chk_pvg_description CHECK (char_length(btrim(description)) BETWEEN 1 AND 500),
  CONSTRAINT uq_pvg_reference UNIQUE (client_id, package_id, group_reference)
);
CREATE INDEX IF NOT EXISTS idx_pvg_client_package ON package_variation_groups (client_id, package_id, created_at, id);

-- Groups exist only on a contractual package of the same tenant and development; identity
-- is permanent and a group is never deleted. Only presentation fields and status change.
CREATE OR REPLACE FUNCTION protect_variation_groups() RETURNS trigger AS $$
BEGIN
  -- PO-001-S6 variation grouping v1
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'Variation group identity is permanent'; END IF;
  IF TG_OP = 'INSERT' THEN
    IF NOT EXISTS (SELECT 1 FROM packages p WHERE p.id = NEW.package_id AND p.client_id = NEW.client_id
                    AND p.development_id = NEW.development_id AND p.identity_basis = 'contract') THEN
      RAISE EXCEPTION 'A variation group must belong to a contractual package of the same tenant and development';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.id <> OLD.id OR NEW.client_id <> OLD.client_id OR NEW.development_id <> OLD.development_id
     OR NEW.package_id <> OLD.package_id OR NEW.group_reference <> OLD.group_reference
     OR NEW.created_by_user_id <> OLD.created_by_user_id OR NEW.created_by_membership_id <> OLD.created_by_membership_id
     OR NEW.created_by_provider_user_id <> OLD.created_by_provider_user_id OR NEW.created_by_display_name <> OLD.created_by_display_name
     OR NEW.created_at <> OLD.created_at THEN
    RAISE EXCEPTION 'Variation group identity is permanent';
  END IF;
  RETURN NEW;
END; $$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_pvg_protect ON package_variation_groups;
CREATE TRIGGER trg_pvg_protect BEFORE INSERT OR UPDATE OR DELETE ON package_variation_groups
  FOR EACH ROW EXECUTE FUNCTION protect_variation_groups();

-- 2. Allocation-line identity on Variation Account items.
ALTER TABLE package_variation_account_items ADD COLUMN IF NOT EXISTS variation_group_id UUID REFERENCES package_variation_groups(id) ON DELETE RESTRICT;
ALTER TABLE package_variation_account_items ADD COLUMN IF NOT EXISTS variation_group_line INTEGER;
ALTER TABLE package_variation_account_items ADD COLUMN IF NOT EXISTS cost_code_id UUID REFERENCES cost_codes(id) ON DELETE RESTRICT;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_pvai_group_line' AND conrelid = 'package_variation_account_items'::regclass) THEN
    ALTER TABLE package_variation_account_items ADD CONSTRAINT chk_pvai_group_line CHECK (
      (variation_group_id IS NULL AND variation_group_line IS NULL)
      OR (variation_group_id IS NOT NULL AND variation_group_line >= 1 AND cost_code_id IS NOT NULL)
    ) NOT VALID;
    ALTER TABLE package_variation_account_items VALIDATE CONSTRAINT chk_pvai_group_line;
  END IF;
END $$;
CREATE UNIQUE INDEX IF NOT EXISTS uq_pvai_group_line
  ON package_variation_account_items (variation_group_id, variation_group_line) WHERE variation_group_id IS NOT NULL;

-- Every 033/043 protection is retained verbatim; the three new columns may each be set once
-- from NULL and are never changed or cleared afterwards.
CREATE OR REPLACE FUNCTION protect_variation_account_identity() RETURNS trigger AS $$
BEGIN
  -- PO-001-S6 variation grouping v1
  IF TG_OP='DELETE' AND is_disposable_draft_variation(OLD.client_id,OLD.id) AND OLD.variation_group_id IS NULL THEN RETURN OLD; END IF;
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'variation account identity is immutable'; END IF;
  IF NEW.id<>OLD.id OR NEW.client_id<>OLD.client_id OR NEW.development_id<>OLD.development_id OR
     NEW.package_id<>OLD.package_id OR NEW.cost_code<>OLD.cost_code OR NEW.variation_reference<>OLD.variation_reference OR
     NEW.created_by_user_id<>OLD.created_by_user_id OR NEW.created_by_membership_id<>OLD.created_by_membership_id OR
     NEW.created_by_provider_user_id<>OLD.created_by_provider_user_id OR NEW.created_by_display_name<>OLD.created_by_display_name OR
     NEW.created_at<>OLD.created_at OR NEW.originating_certificate_id IS DISTINCT FROM OLD.originating_certificate_id THEN RAISE EXCEPTION 'variation account identity is immutable'; END IF;
  IF (OLD.variation_group_id IS NOT NULL AND NEW.variation_group_id IS DISTINCT FROM OLD.variation_group_id)
     OR (OLD.variation_group_line IS NOT NULL AND NEW.variation_group_line IS DISTINCT FROM OLD.variation_group_line)
     OR (OLD.cost_code_id IS NOT NULL AND NEW.cost_code_id IS DISTINCT FROM OLD.cost_code_id) THEN
    RAISE EXCEPTION 'variation account allocation identity is immutable';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Tenant and package referential integrity for the new columns (a cost_codes or group row
-- of another tenant or package can never be referenced).
CREATE OR REPLACE FUNCTION guard_variation_account_allocation_identity() RETURNS trigger AS $$
BEGIN
  -- PO-001-S6 variation grouping v1
  IF NEW.cost_code_id IS NOT NULL AND (TG_OP = 'INSERT' OR OLD.cost_code_id IS NULL) THEN
    IF NOT EXISTS (SELECT 1 FROM cost_codes c WHERE c.id = NEW.cost_code_id AND c.client_id = NEW.client_id) THEN
      RAISE EXCEPTION 'A Variation Account cost code must be a Cost Code Master record of the same tenant';
    END IF;
  END IF;
  IF NEW.variation_group_id IS NOT NULL AND (TG_OP = 'INSERT' OR OLD.variation_group_id IS NULL) THEN
    IF NOT EXISTS (SELECT 1 FROM package_variation_groups g WHERE g.id = NEW.variation_group_id
                    AND g.client_id = NEW.client_id AND g.package_id = NEW.package_id AND g.development_id = NEW.development_id) THEN
      RAISE EXCEPTION 'A Variation Account allocation line must belong to a variation group of the same tenant and package';
    END IF;
  END IF;
  RETURN NEW;
END; $$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_pvai_allocation_identity ON package_variation_account_items;
CREATE TRIGGER trg_pvai_allocation_identity BEFORE INSERT OR UPDATE OF cost_code_id, variation_group_id ON package_variation_account_items
  FOR EACH ROW EXECUTE FUNCTION guard_variation_account_allocation_identity();

-- 3. Claim evidence (append-only).
CREATE TABLE IF NOT EXISTS package_variation_group_claims (
  id                          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id                   UUID NOT NULL REFERENCES clients(id) ON DELETE RESTRICT,
  variation_group_id          UUID NOT NULL REFERENCES package_variation_groups(id) ON DELETE RESTRICT,
  claim_sequence              INTEGER NOT NULL CHECK (claim_sequence >= 1),
  contractor_claim            NUMERIC(14,2) NOT NULL,
  contractor_reference        TEXT,
  source_type                 TEXT NOT NULL DEFAULT 'manual' CHECK (source_type IN ('manual', 'payment_application')),
  source_certificate_id       UUID REFERENCES package_payment_certificates(id) ON DELETE RESTRICT,
  request_id                  UUID NOT NULL,
  actor_user_id               UUID NOT NULL REFERENCES buildlite_users(id) ON DELETE RESTRICT,
  actor_membership_id         UUID NOT NULL REFERENCES client_user_memberships(id) ON DELETE RESTRICT,
  actor_provider_user_id      TEXT NOT NULL,
  actor_display_name          TEXT NOT NULL,
  created_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_pvgc_sequence UNIQUE (variation_group_id, claim_sequence)
);

CREATE TABLE IF NOT EXISTS package_variation_group_claim_allocation_sets (
  id                          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id                   UUID NOT NULL REFERENCES clients(id) ON DELETE RESTRICT,
  claim_id                    UUID NOT NULL REFERENCES package_variation_group_claims(id) ON DELETE RESTRICT,
  revision                    INTEGER NOT NULL CHECK (revision >= 1),
  basis                       TEXT NOT NULL CHECK (basis IN ('contractor_breakdown', 'qs_allocation', 'pro_rata_accepted', 'pro_rata_amended')),
  provenance                  JSONB NOT NULL DEFAULT '{}'::jsonb,
  reason                      TEXT,
  request_id                  UUID NOT NULL,
  actor_user_id               UUID NOT NULL REFERENCES buildlite_users(id) ON DELETE RESTRICT,
  actor_membership_id         UUID NOT NULL REFERENCES client_user_memberships(id) ON DELETE RESTRICT,
  actor_provider_user_id      TEXT NOT NULL,
  actor_display_name          TEXT NOT NULL,
  created_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_pvgas_revision UNIQUE (claim_id, revision)
);

CREATE TABLE IF NOT EXISTS package_variation_group_claim_allocations (
  id                          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id                   UUID NOT NULL REFERENCES clients(id) ON DELETE RESTRICT,
  allocation_set_id           UUID NOT NULL REFERENCES package_variation_group_claim_allocation_sets(id) ON DELETE RESTRICT,
  variation_account_item_id   UUID NOT NULL REFERENCES package_variation_account_items(id) ON DELETE RESTRICT,
  allocated_value             NUMERIC(14,2) NOT NULL,
  CONSTRAINT uq_pvga_line UNIQUE (allocation_set_id, variation_account_item_id)
);
CREATE INDEX IF NOT EXISTS idx_pvga_item ON package_variation_group_claim_allocations (client_id, variation_account_item_id);

CREATE OR REPLACE FUNCTION protect_variation_group_evidence() RETURNS trigger AS $$
BEGIN
  -- PO-001-S6 variation grouping v1
  IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'Variation group claim evidence is append-only'; END IF;
  IF TG_TABLE_NAME = 'package_variation_group_claims' THEN
    IF NOT EXISTS (SELECT 1 FROM package_variation_groups g WHERE g.id = NEW.variation_group_id AND g.client_id = NEW.client_id) THEN
      RAISE EXCEPTION 'A group claim must belong to a variation group of the same tenant';
    END IF;
  ELSIF TG_TABLE_NAME = 'package_variation_group_claim_allocation_sets' THEN
    IF NOT EXISTS (SELECT 1 FROM package_variation_group_claims c WHERE c.id = NEW.claim_id AND c.client_id = NEW.client_id) THEN
      RAISE EXCEPTION 'A claim allocation must belong to a group claim of the same tenant';
    END IF;
  ELSE
    IF NOT EXISTS (
      SELECT 1 FROM package_variation_group_claim_allocation_sets s
        JOIN package_variation_group_claims c ON c.id = s.claim_id AND c.client_id = s.client_id
        JOIN package_variation_account_items v ON v.id = NEW.variation_account_item_id AND v.client_id = s.client_id
                                              AND v.variation_group_id = c.variation_group_id
       WHERE s.id = NEW.allocation_set_id AND s.client_id = NEW.client_id) THEN
      RAISE EXCEPTION 'A claim may be allocated only to allocation lines of its own variation group';
    END IF;
  END IF;
  RETURN NEW;
END; $$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_pvgc_protect ON package_variation_group_claims;
CREATE TRIGGER trg_pvgc_protect BEFORE INSERT OR UPDATE OR DELETE ON package_variation_group_claims
  FOR EACH ROW EXECUTE FUNCTION protect_variation_group_evidence();
DROP TRIGGER IF EXISTS trg_pvgas_protect ON package_variation_group_claim_allocation_sets;
CREATE TRIGGER trg_pvgas_protect BEFORE INSERT OR UPDATE OR DELETE ON package_variation_group_claim_allocation_sets
  FOR EACH ROW EXECUTE FUNCTION protect_variation_group_evidence();
DROP TRIGGER IF EXISTS trg_pvga_protect ON package_variation_group_claim_allocations;
CREATE TRIGGER trg_pvga_protect BEFORE INSERT OR UPDATE OR DELETE ON package_variation_group_claim_allocations
  FOR EACH ROW EXECUTE FUNCTION protect_variation_group_evidence();

-- At commit, every allocation set has at least one line and reconciles exactly (to the
-- penny) to its claim. A partial or unbalanced allocation can never be committed.
CREATE OR REPLACE FUNCTION verify_variation_group_allocation_set() RETURNS trigger AS $$
DECLARE set_id UUID; claim_value NUMERIC(14,2); allocated NUMERIC(14,2); line_count INTEGER;
BEGIN
  -- PO-001-S6 variation grouping v1
  -- Separate branches: PL/pgSQL resolves every NEW field named in one expression.
  IF TG_TABLE_NAME = 'package_variation_group_claim_allocation_sets' THEN set_id := NEW.id;
  ELSE set_id := NEW.allocation_set_id;
  END IF;
  SELECT c.contractor_claim INTO claim_value
    FROM package_variation_group_claim_allocation_sets s JOIN package_variation_group_claims c ON c.id = s.claim_id
   WHERE s.id = set_id;
  SELECT COALESCE(SUM(a.allocated_value), 0), COUNT(*) INTO allocated, line_count
    FROM package_variation_group_claim_allocations a WHERE a.allocation_set_id = set_id;
  IF line_count = 0 OR allocated <> claim_value THEN
    RAISE EXCEPTION 'Variation group claim allocation % does not reconcile to its claim (claim %, allocated %)', set_id, claim_value, allocated;
  END IF;
  RETURN NULL;
END; $$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_pvgas_reconciles ON package_variation_group_claim_allocation_sets;
CREATE CONSTRAINT TRIGGER trg_pvgas_reconciles AFTER INSERT ON package_variation_group_claim_allocation_sets
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION verify_variation_group_allocation_set();
DROP TRIGGER IF EXISTS trg_pvga_reconciles ON package_variation_group_claim_allocations;
CREATE CONSTRAINT TRIGGER trg_pvga_reconciles AFTER INSERT ON package_variation_group_claim_allocations
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION verify_variation_group_allocation_set();

-- 4. Durable request identity for atomic group saves.
CREATE TABLE IF NOT EXISTS package_variation_group_requests (
  client_id                   UUID NOT NULL REFERENCES clients(id) ON DELETE RESTRICT,
  request_id                  UUID NOT NULL,
  package_id                  UUID NOT NULL REFERENCES packages(id) ON DELETE RESTRICT,
  operation                   TEXT NOT NULL CHECK (operation IN ('group_save')),
  request_digest              TEXT NOT NULL CHECK (request_digest ~ '^[0-9a-f]{64}$'),
  variation_group_id          UUID NOT NULL REFERENCES package_variation_groups(id) ON DELETE RESTRICT,
  result                      JSONB NOT NULL,
  actor_user_id               UUID NOT NULL REFERENCES buildlite_users(id) ON DELETE RESTRICT,
  actor_membership_id         UUID NOT NULL REFERENCES client_user_memberships(id) ON DELETE RESTRICT,
  actor_provider_user_id      TEXT NOT NULL,
  actor_display_name          TEXT NOT NULL,
  created_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (client_id, request_id)
);

CREATE OR REPLACE FUNCTION protect_variation_group_requests() RETURNS trigger AS $$
BEGIN
  -- PO-001-S6 variation grouping v1
  RAISE EXCEPTION 'Variation group request receipts are append-only';
END; $$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS trg_pvgr_protect ON package_variation_group_requests;
CREATE TRIGGER trg_pvgr_protect BEFORE UPDATE OR DELETE ON package_variation_group_requests
  FOR EACH ROW EXECUTE FUNCTION protect_variation_group_requests();

-- 5. Governed payment-discovered attribution.
ALTER TABLE package_payment_discovered_items ADD COLUMN IF NOT EXISTS cost_code_id UUID REFERENCES cost_codes(id) ON DELETE RESTRICT;

-- Every 032/043 protection is retained verbatim; cost_code_id is fixed at creation.
CREATE OR REPLACE FUNCTION protect_payment_discovered_locked_fact() RETURNS trigger AS $$
BEGIN
  -- PO-001-S6 variation grouping v1
  IF TG_OP='DELETE' AND is_disposable_draft_certificate(OLD.client_id,OLD.certificate_id) AND OLD.status<>'locked' THEN RETURN OLD; END IF;
  IF OLD.status<>'draft' THEN RAISE EXCEPTION 'non-draft payment-discovered item is immutable'; END IF;
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'payment-discovered identity is immutable'; END IF;
  IF NEW.id<>OLD.id OR NEW.client_id<>OLD.client_id OR NEW.development_id<>OLD.development_id OR
     NEW.package_id<>OLD.package_id OR NEW.certificate_id<>OLD.certificate_id OR NEW.cost_code<>OLD.cost_code OR
     NEW.description<>OLD.description OR NEW.signed_amount<>OLD.signed_amount OR NEW.basis<>OLD.basis OR
     NEW.created_by_user_id<>OLD.created_by_user_id OR NEW.created_by_membership_id<>OLD.created_by_membership_id OR
     NEW.created_by_provider_user_id<>OLD.created_by_provider_user_id OR NEW.created_by_display_name<>OLD.created_by_display_name OR
     NEW.created_at<>OLD.created_at OR NEW.cost_code_id IS DISTINCT FROM OLD.cost_code_id THEN RAISE EXCEPTION 'payment-discovered fact fields are immutable'; END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION guard_payment_discovered_cost_code() RETURNS trigger AS $$
BEGIN
  -- PO-001-S6 variation grouping v1
  IF NEW.cost_code_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM cost_codes c WHERE c.id = NEW.cost_code_id AND c.client_id = NEW.client_id) THEN
    RAISE EXCEPTION 'A payment-discovered cost code must be a Cost Code Master record of the same tenant';
  END IF;
  RETURN NEW;
END; $$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS trg_payment_discovered_cost_code ON package_payment_discovered_items;
CREATE TRIGGER trg_payment_discovered_cost_code BEFORE INSERT ON package_payment_discovered_items
  FOR EACH ROW EXECUTE FUNCTION guard_payment_discovered_cost_code();
