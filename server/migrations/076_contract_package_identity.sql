-- 076_contract_package_identity.sql
-- PO-001 Slice 3: dormant contractual package identity (design addendum §1, §6, §9 final
-- decision 2, §10 B2/B3).
--
-- Additive only. Existing packages default to identity_basis = 'legacy_cost_code' and keep
-- their keys, membership and behaviour. Every new table starts empty; nothing is backfilled
-- or converted. Contract identity, membership and frozen order lines are written once, at
-- PO approval, and never recomputed. Activation is a persisted, append-only, per-tenant
-- state; with no row a tenant is OFF.

-- 1. Package identity basis on the existing packages table (metadata-only defaults).
ALTER TABLE packages ADD COLUMN IF NOT EXISTS identity_basis TEXT NOT NULL DEFAULT 'legacy_cost_code';
ALTER TABLE packages ADD COLUMN IF NOT EXISTS governing_po_number TEXT;
ALTER TABLE packages ADD COLUMN IF NOT EXISTS contract_account_state TEXT NOT NULL DEFAULT 'open';

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_packages_identity_basis' AND conrelid = 'packages'::regclass) THEN
    ALTER TABLE packages ADD CONSTRAINT chk_packages_identity_basis CHECK (
      (identity_basis = 'legacy_cost_code' AND governing_po_number IS NULL)
      OR (identity_basis = 'contract' AND governing_po_number IS NOT NULL AND btrim(governing_po_number) <> '')
    ) NOT VALID;
    ALTER TABLE packages VALIDATE CONSTRAINT chk_packages_identity_basis;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_packages_contract_account_state' AND conrelid = 'packages'::regclass) THEN
    ALTER TABLE packages ADD CONSTRAINT chk_packages_contract_account_state CHECK (contract_account_state IN ('open', 'closed')) NOT VALID;
    ALTER TABLE packages VALIDATE CONSTRAINT chk_packages_contract_account_state;
  END IF;
END $$;

-- One contractual package per governing order within a tenant.
CREATE UNIQUE INDEX IF NOT EXISTS uq_packages_contract_governing_po
  ON packages (client_id, governing_po_number) WHERE identity_basis = 'contract';

-- Identity is permanent: a legacy package can never become a contract package (no
-- conversion facility) and a contract package never changes its identity, key, scope or
-- governing order. Label and timestamp refreshes by existing code remain permitted.
CREATE OR REPLACE FUNCTION protect_package_identity_basis() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.identity_basis = 'contract' AND COALESCE(current_setting('buildlite.contract_package_write', true), '') <> 'approval' THEN
      RAISE EXCEPTION 'Contractual packages are created only by Purchase Order approval';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.identity_basis IS DISTINCT FROM OLD.identity_basis
     OR NEW.governing_po_number IS DISTINCT FROM OLD.governing_po_number THEN
    RAISE EXCEPTION 'Package identity basis is permanent';
  END IF;
  IF OLD.identity_basis = 'contract' AND (
       NEW.order_key IS DISTINCT FROM OLD.order_key
    OR NEW.client_id IS DISTINCT FROM OLD.client_id
    OR NEW.development_id IS DISTINCT FROM OLD.development_id
    OR NEW.supplier_id IS DISTINCT FROM OLD.supplier_id
    OR NEW.cost_code IS DISTINCT FROM OLD.cost_code) THEN
    RAISE EXCEPTION 'Contractual package identity is immutable';
  END IF;
  RETURN NEW;
END; $$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_packages_identity_basis ON packages;
CREATE TRIGGER trg_packages_identity_basis BEFORE INSERT OR UPDATE ON packages
  FOR EACH ROW EXECUTE FUNCTION protect_package_identity_basis();

-- 2. Per-tenant activation: append-only events; the latest event is the current state.
CREATE TABLE IF NOT EXISTS package_contract_activation_events (
  id          BIGSERIAL PRIMARY KEY,
  client_id   UUID NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  enabled     BOOLEAN NOT NULL,
  actor       TEXT NOT NULL CHECK (btrim(actor) <> ''),
  reason      TEXT NOT NULL CHECK (btrim(reason) <> ''),
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_package_contract_activation_client
  ON package_contract_activation_events (client_id, id DESC);

-- 3. Intended package mode, recorded by the server at submission for approval. Rewritten
-- only by a later resubmission of a never-approved order (enforced by the trigger below).
CREATE TABLE IF NOT EXISTS purchase_order_package_intents (
  client_id                UUID NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  po_number                TEXT NOT NULL,
  intended_mode            TEXT NOT NULL CHECK (intended_mode IN ('legacy_cost_code', 'contract')),
  activation_event_id      BIGINT REFERENCES package_contract_activation_events(id) ON DELETE RESTRICT,
  join_package_id          UUID REFERENCES packages(id) ON DELETE RESTRICT,
  join_reason              TEXT,
  submitted_terms_version_id UUID,
  recorded_by              TEXT NOT NULL,
  recorded_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (client_id, po_number),
  FOREIGN KEY (client_id, po_number) REFERENCES purchase_orders(client_id, po_number) ON DELETE CASCADE,
  CONSTRAINT chk_po_package_intent_join CHECK (
    (join_package_id IS NULL AND join_reason IS NULL)
    OR (intended_mode = 'contract' AND join_package_id IS NOT NULL AND btrim(COALESCE(join_reason, '')) <> '')
  ),
  CONSTRAINT chk_po_package_intent_activation CHECK (intended_mode = 'legacy_cost_code' OR activation_event_id IS NOT NULL)
);

-- An intent is the submission record of the mode approval must honour. Once the order is
-- approved (or holds a contractual membership) it is permanent evidence.
CREATE OR REPLACE FUNCTION protect_purchase_order_package_intent() RETURNS trigger AS $$
DECLARE target RECORD;
BEGIN
  target := CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  IF TG_OP = 'UPDATE' AND (NEW.client_id IS DISTINCT FROM OLD.client_id OR NEW.po_number IS DISTINCT FROM OLD.po_number) THEN
    RAISE EXCEPTION 'Purchase Order package intent cannot move to another order';
  END IF;
  IF TG_OP <> 'INSERT' AND EXISTS (
       SELECT 1 FROM purchase_orders po
        WHERE po.client_id = OLD.client_id AND po.po_number = OLD.po_number
          AND (lower(COALESCE(po.payload->>'status', '')) = 'approved'
               OR lower(COALESCE(po.payload->'approval'->>'status', '')) = 'approved')) THEN
    RAISE EXCEPTION 'The package intent of an approved Purchase Order is permanent';
  END IF;
  RETURN target;
END; $$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_po_package_intent_protect ON purchase_order_package_intents;
CREATE TRIGGER trg_po_package_intent_protect BEFORE UPDATE OR DELETE ON purchase_order_package_intents
  FOR EACH ROW EXECUTE FUNCTION protect_purchase_order_package_intent();

-- 4. Exclusive contractual membership: an order belongs to at most one contract package.
CREATE TABLE IF NOT EXISTS package_contract_memberships (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id           UUID NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  package_id          UUID NOT NULL REFERENCES packages(id) ON DELETE RESTRICT,
  po_number           TEXT NOT NULL,
  role                TEXT NOT NULL CHECK (role IN ('governing', 'joined')),
  state               TEXT NOT NULL DEFAULT 'active' CHECK (state IN ('active', 'cancelled')),
  replaces_po_number  TEXT,
  join_reason         TEXT,
  terms_version_id    UUID,
  order_net_value     NUMERIC(14, 2) NOT NULL,
  approved_by         TEXT NOT NULL CHECK (btrim(approved_by) <> ''),
  approved_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  cancelled_by        TEXT,
  cancelled_at        TIMESTAMPTZ,
  cancellation_reason TEXT,
  UNIQUE (client_id, po_number),
  FOREIGN KEY (client_id, po_number) REFERENCES purchase_orders(client_id, po_number) ON DELETE RESTRICT,
  CONSTRAINT chk_contract_membership_join CHECK (role = 'governing' OR btrim(COALESCE(join_reason, '')) <> ''),
  CONSTRAINT chk_contract_membership_cancel CHECK (
    (state = 'active' AND cancelled_by IS NULL AND cancelled_at IS NULL AND cancellation_reason IS NULL)
    OR (state = 'cancelled' AND btrim(COALESCE(cancelled_by, '')) <> '' AND cancelled_at IS NOT NULL AND btrim(COALESCE(cancellation_reason, '')) <> '')
  )
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_contract_membership_governing
  ON package_contract_memberships (package_id) WHERE role = 'governing';
CREATE INDEX IF NOT EXISTS idx_contract_membership_package
  ON package_contract_memberships (client_id, package_id);

-- 5. Frozen approved order lines with canonical cost-code attribution.
CREATE TABLE IF NOT EXISTS package_order_lines (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id          UUID NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  package_id         UUID NOT NULL REFERENCES packages(id) ON DELETE RESTRICT,
  po_number          TEXT NOT NULL,
  line_number        INTEGER NOT NULL CHECK (line_number >= 1),
  -- Classified once, at approval: 'financial' lines carry commitment value (including
  -- zero-value and signed commercial lines); 'descriptive' lines are unpriced notes kept
  -- as approved evidence and never enter financial attribution.
  line_kind          TEXT NOT NULL CHECK (line_kind IN ('financial', 'descriptive')),
  cost_code_id       UUID REFERENCES cost_codes(id) ON DELETE RESTRICT,
  cost_code_snapshot TEXT,
  cost_code_key      TEXT,
  description        TEXT NOT NULL DEFAULT '',
  net_value          NUMERIC(14, 2) NOT NULL,
  frozen_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (client_id, po_number, line_number),
  FOREIGN KEY (client_id, po_number) REFERENCES package_contract_memberships(client_id, po_number) ON DELETE RESTRICT,
  -- A financial line always carries a canonical code; a descriptive note never carries a
  -- code or a value.
  CONSTRAINT chk_package_order_line_attribution CHECK (
    (line_kind = 'financial' AND cost_code_id IS NOT NULL AND btrim(COALESCE(cost_code_snapshot, '')) <> '' AND btrim(COALESCE(cost_code_key, '')) <> '')
    OR (line_kind = 'descriptive' AND cost_code_id IS NULL AND cost_code_snapshot IS NULL AND cost_code_key IS NULL AND net_value = 0)
  )
);
CREATE INDEX IF NOT EXISTS idx_package_order_lines_package
  ON package_order_lines (client_id, package_id);

-- Contract records are written only inside the approval transaction (which sets the
-- transaction-local marker) and are never deleted. Memberships allow exactly one
-- governed change: active -> cancelled with actor, time and reason.
CREATE OR REPLACE FUNCTION protect_contract_package_records() RETURNS trigger AS $$
BEGIN
  -- PO-001-S3 contract records v3
  IF TG_OP = 'INSERT' THEN
    IF COALESCE(current_setting('buildlite.contract_package_write', true), '') <> 'approval' THEN
      RAISE EXCEPTION '% rows are written only by Purchase Order approval', TG_TABLE_NAME;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM packages p WHERE p.id = NEW.package_id AND p.client_id = NEW.client_id AND p.identity_basis = 'contract') THEN
      RAISE EXCEPTION '% must reference a contractual package of the same tenant', TG_TABLE_NAME;
    END IF;
    RETURN NEW;
  END IF;
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION '% rows are permanent contractual evidence', TG_TABLE_NAME;
  END IF;
  -- Fields are compared through jsonb so this one function serves both tables (PL/pgSQL
  -- would reject OLD.state on package_order_lines, which has no state column).
  IF TG_TABLE_NAME = 'package_contract_memberships'
     AND to_jsonb(OLD)->>'state' = 'active' AND to_jsonb(NEW)->>'state' = 'cancelled'
     AND (to_jsonb(NEW) - ARRAY['state', 'cancelled_by', 'cancelled_at', 'cancellation_reason'])
       = (to_jsonb(OLD) - ARRAY['state', 'cancelled_by', 'cancelled_at', 'cancellation_reason']) THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION '% rows are immutable', TG_TABLE_NAME;
END; $$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_contract_memberships_protect ON package_contract_memberships;
CREATE TRIGGER trg_contract_memberships_protect BEFORE INSERT OR UPDATE OR DELETE ON package_contract_memberships
  FOR EACH ROW EXECUTE FUNCTION protect_contract_package_records();
DROP TRIGGER IF EXISTS trg_package_order_lines_protect ON package_order_lines;
CREATE TRIGGER trg_package_order_lines_protect BEFORE INSERT OR UPDATE OR DELETE ON package_order_lines
  FOR EACH ROW EXECUTE FUNCTION protect_contract_package_records();

CREATE OR REPLACE FUNCTION protect_contract_activation_events() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'Contract package activation history is append-only';
END; $$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS trg_contract_activation_append_only ON package_contract_activation_events;
CREATE TRIGGER trg_contract_activation_append_only BEFORE UPDATE OR DELETE ON package_contract_activation_events
  FOR EACH ROW EXECUTE FUNCTION protect_contract_activation_events();

-- 6. The legacy membership table mirrors contractual membership for existing readers.
-- It can never place a contract-member order in another package, nor drop the mirror.
-- (Also protects against rollback to pre-PO-001 code re-grouping contract orders.)
CREATE OR REPLACE FUNCTION protect_contract_package_purchase_orders() RETURNS trigger AS $$
DECLARE member RECORD;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT package_id INTO member FROM package_contract_memberships m
     WHERE m.client_id = NEW.client_id AND m.po_number = NEW.po_number;
    IF FOUND AND member.package_id <> NEW.package_id THEN
      -- Skip, do not fail: legacy regrouping (including pre-PO-001 code after a rollback)
      -- must keep working for the other orders it is rebuilding. The contract order simply
      -- stays in its own package.
      RETURN NULL;
    END IF;
    IF EXISTS (SELECT 1 FROM packages p WHERE p.id = NEW.package_id AND p.identity_basis = 'contract') AND NOT FOUND THEN
      RAISE EXCEPTION 'Contractual package membership is created only by Purchase Order approval';
    END IF;
    RETURN NEW;
  END IF;
  IF EXISTS (SELECT 1 FROM package_contract_memberships m
              WHERE m.client_id = OLD.client_id AND m.po_number = OLD.po_number AND m.package_id = OLD.package_id) THEN
    RAISE EXCEPTION 'Contractual package membership is permanent';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END; $$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_package_purchase_orders_contract ON package_purchase_orders;
CREATE TRIGGER trg_package_purchase_orders_contract BEFORE INSERT OR UPDATE OR DELETE ON package_purchase_orders
  FOR EACH ROW EXECUTE FUNCTION protect_contract_package_purchase_orders();
