-- 077_matrix_valuation_reconciliation.sql
-- PO-001 Slice 4: mixed valuation methods, per-code matrix reconciliation and frozen
-- rounding version (design addendum §4, §5, §6, §15).
--
-- Additive only. Measured items and stable stage identities live inside the existing
-- package_order_matrices payload (no new valuation engine or ledger). This migration adds:
--   1. package_matrix_variance_acceptances: append-only, per cost code, deliberate QS
--      acceptance of a matrix/order-line variance, bound to the exact matrix version and
--      frozen order-line set it was given against. A later matrix or order-line change
--      never inherits it (the evidence no longer matches). Acceptance changes no commitment,
--      budget or forecast and confers no authority beyond formal contractual scope.
--   2. package_payment_certificates.valuation_rounding_version: the rounding convention a
--      certificate was valued under. Every existing row takes the convention it was
--      actually valued under ('cell_movement_v1': each cell's movement rounded
--      independently). Certificates locked after this release are stamped
--      'cumulative_entitlement_v1' (movement = rounded cumulative entitlement less the
--      actual frozen value previously certified for the same stable identity). No
--      historical certificate is recalculated.
--
-- Locking: CREATE TABLE takes locks only on the new table and brief SHARE ROW EXCLUSIVE
-- locks on referenced tables for the foreign keys. ADD COLUMN with a constant default is
-- metadata-only (no table rewrite). The CHECK is added NOT VALID, then validated under
-- SHARE UPDATE EXCLUSIVE, which does not block reads or writes.

-- 1. Variance acceptances.
CREATE TABLE IF NOT EXISTS package_matrix_variance_acceptances (
  id                      BIGSERIAL PRIMARY KEY,
  client_id               UUID NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  package_id              UUID NOT NULL REFERENCES packages(id) ON DELETE RESTRICT,
  matrix_id               UUID NOT NULL REFERENCES package_order_matrices(id) ON DELETE RESTRICT,
  matrix_version          INTEGER NOT NULL,
  order_line_fingerprint  TEXT NOT NULL,
  cost_code_id            UUID NOT NULL REFERENCES cost_codes(id) ON DELETE RESTRICT,
  cost_code_key           TEXT NOT NULL,
  cost_code_snapshot      TEXT NOT NULL,
  matrix_value            NUMERIC(14,2) NOT NULL,
  order_value             NUMERIC(14,2) NOT NULL,
  variance                NUMERIC(14,2) NOT NULL,
  reason                  TEXT NOT NULL,
  accepted_by             TEXT,
  accepted_by_user_id     TEXT,
  accepted_by_membership_id TEXT,
  accepted_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_pmva_matrix_version CHECK (matrix_version >= 1),
  CONSTRAINT chk_pmva_fingerprint CHECK (order_line_fingerprint ~ '^[0-9a-f]{64}$'),
  CONSTRAINT chk_pmva_code_key CHECK (btrim(cost_code_key) <> ''),
  CONSTRAINT chk_pmva_variance CHECK (variance <> 0 AND variance = matrix_value - order_value),
  CONSTRAINT chk_pmva_reason CHECK (char_length(btrim(reason)) BETWEEN 1 AND 500),
  CONSTRAINT uq_pmva_evidence UNIQUE (client_id, matrix_id, matrix_version, order_line_fingerprint, cost_code_id)
);

CREATE INDEX IF NOT EXISTS idx_pmva_client_package
  ON package_matrix_variance_acceptances (client_id, package_id);

-- Acceptances are written once, against the current matrix version of a contractual
-- package of the same tenant, and never changed or removed.
CREATE OR REPLACE FUNCTION protect_matrix_variance_acceptances() RETURNS trigger AS $$
BEGIN
  -- PO-001-S4 valuation reconciliation v1
  IF TG_OP <> 'INSERT' THEN
    RAISE EXCEPTION 'Matrix variance acceptances are append-only evidence';
  END IF;
  IF NOT EXISTS (
    SELECT 1
      FROM package_order_matrices m
      JOIN packages p ON p.id = m.package_id AND p.client_id = m.client_id
     WHERE m.id = NEW.matrix_id
       AND m.client_id = NEW.client_id
       AND m.package_id = NEW.package_id
       AND m.version = NEW.matrix_version
       AND p.identity_basis = 'contract'
  ) THEN
    RAISE EXCEPTION 'A variance acceptance must reference the current matrix version of a contractual package of the same tenant';
  END IF;
  RETURN NEW;
END; $$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_pmva_protect ON package_matrix_variance_acceptances;
CREATE TRIGGER trg_pmva_protect BEFORE INSERT OR UPDATE OR DELETE ON package_matrix_variance_acceptances
  FOR EACH ROW EXECUTE FUNCTION protect_matrix_variance_acceptances();

-- 2. Frozen rounding version per certificate.
ALTER TABLE package_payment_certificates
  ADD COLUMN IF NOT EXISTS valuation_rounding_version TEXT NOT NULL DEFAULT 'cell_movement_v1';

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'chk_ppc_valuation_rounding_version'
       AND conrelid = 'package_payment_certificates'::regclass
  ) THEN
    ALTER TABLE package_payment_certificates
      ADD CONSTRAINT chk_ppc_valuation_rounding_version
      CHECK (valuation_rounding_version IN ('cell_movement_v1', 'cumulative_entitlement_v1')) NOT VALID;
    ALTER TABLE package_payment_certificates VALIDATE CONSTRAINT chk_ppc_valuation_rounding_version;
  END IF;
END $$;
