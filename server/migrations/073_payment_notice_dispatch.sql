-- Slice 3. Additive only: no historic instructions are enrolled or dispatched.
CREATE TABLE company_notice_policies (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), client_id UUID NOT NULL REFERENCES clients(id) ON DELETE RESTRICT,
 settings JSONB NOT NULL CHECK(jsonb_typeof(settings)='object'), actor JSONB NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), UNIQUE(client_id,id)
);
CREATE TABLE contractual_notice_recipients (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), client_id UUID NOT NULL REFERENCES clients(id) ON DELETE RESTRICT,
 package_id UUID NOT NULL REFERENCES packages(id) ON DELETE RESTRICT,
 email TEXT NOT NULL, verification_basis TEXT NOT NULL CHECK(length(btrim(verification_basis))>0),
 enabled BOOLEAN NOT NULL, actor JSONB NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), UNIQUE(client_id,id)
);
CREATE TABLE payment_notice_dispatch_jobs (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), client_id UUID NOT NULL REFERENCES clients(id) ON DELETE RESTRICT,
 instruction_id UUID NOT NULL, policy_id UUID, release_policy_id UUID, recipient_id UUID,
 status TEXT NOT NULL CHECK(status IN ('awaiting_preparation','awaiting_release','pending','issuing','ready','sending','accepted','uncertain','exception','failed','issue_failed','rejected','manual_recovered')),
 recipient_authority JSONB, envelope_revision INTEGER NOT NULL DEFAULT 1 CHECK(envelope_revision>0),
 revision_attempts INTEGER NOT NULL DEFAULT 0, window_started_at TIMESTAMPTZ, uncertainty_seen BOOLEAN NOT NULL DEFAULT false,
 submission_state TEXT NOT NULL DEFAULT 'not_submitted' CHECK(submission_state IN ('not_submitted','attempting','rejected','uncertain','accepted')),
 release_actor JSONB, envelope JSONB, envelope_sha256 TEXT, document_id UUID, notice_id UUID,
 attempts INTEGER NOT NULL DEFAULT 0 CHECK(attempts>=0), lease_token UUID, lease_until TIMESTAMPTZ,
 first_submission_at TIMESTAMPTZ, available_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), provider_id TEXT,
 reason TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 FOREIGN KEY(client_id,instruction_id) REFERENCES payment_notice_instructions(client_id,id) ON DELETE RESTRICT,
 FOREIGN KEY(client_id,policy_id) REFERENCES company_notice_policies(client_id,id) ON DELETE RESTRICT,
 FOREIGN KEY(client_id,release_policy_id) REFERENCES company_notice_policies(client_id,id) ON DELETE RESTRICT,
 FOREIGN KEY(client_id,recipient_id) REFERENCES contractual_notice_recipients(client_id,id) ON DELETE RESTRICT,
 FOREIGN KEY(client_id,document_id) REFERENCES commercial_documents(client_id,id) ON DELETE RESTRICT,
 UNIQUE(client_id,instruction_id), UNIQUE(client_id,id), UNIQUE(provider_id),
 CHECK((status IN ('issuing','sending'))=(lease_token IS NOT NULL AND lease_until IS NOT NULL)),
 CHECK((envelope IS NULL)=(envelope_sha256 IS NULL)),
 CHECK(envelope_sha256 IS NULL OR envelope_sha256 ~ '^[0-9a-f]{64}$')
);
CREATE INDEX payment_notice_dispatch_pending ON payment_notice_dispatch_jobs(status,available_at,lease_until);
CREATE TABLE payment_notice_dispatch_events (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), client_id UUID NOT NULL REFERENCES clients(id) ON DELETE RESTRICT,
 job_id UUID NOT NULL, kind TEXT NOT NULL, provider_event_id TEXT UNIQUE, evidence JSONB NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 FOREIGN KEY(client_id,job_id) REFERENCES payment_notice_dispatch_jobs(client_id,id) ON DELETE RESTRICT
);
CREATE INDEX notice_dispatch_events_job ON payment_notice_dispatch_events(client_id,job_id,created_at);
ALTER TABLE package_payment_notices ADD COLUMN automation_dispatch_id UUID;
ALTER TABLE package_payment_notices ADD CONSTRAINT notice_dispatch_tenant_fk
 FOREIGN KEY(client_id,automation_dispatch_id) REFERENCES payment_notice_dispatch_jobs(client_id,id) ON DELETE RESTRICT;
CREATE UNIQUE INDEX notice_dispatch_identity ON package_payment_notices(client_id,automation_dispatch_id) WHERE automation_dispatch_id IS NOT NULL;

CREATE FUNCTION protect_notice_dispatch_evidence() RETURNS trigger AS $$
BEGIN RAISE EXCEPTION 'Notice policy, recipient and dispatch evidence is append-only'; END; $$ LANGUAGE plpgsql;
CREATE TRIGGER notice_policy_immutable BEFORE UPDATE OR DELETE ON company_notice_policies FOR EACH ROW EXECUTE FUNCTION protect_notice_dispatch_evidence();
CREATE TRIGGER notice_recipient_immutable BEFORE UPDATE OR DELETE ON contractual_notice_recipients FOR EACH ROW EXECUTE FUNCTION protect_notice_dispatch_evidence();
CREATE TRIGGER notice_dispatch_events_immutable BEFORE UPDATE OR DELETE ON payment_notice_dispatch_events FOR EACH ROW EXECUTE FUNCTION protect_notice_dispatch_evidence();

CREATE FUNCTION guard_notice_dispatch_job() RETURNS trigger AS $$
DECLARE reauthorised BOOLEAN; releasing BOOLEAN;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Dispatch history cannot be deleted'; END IF;
 IF TG_OP='UPDATE' THEN
  releasing := NEW.status IN ('awaiting_preparation','ready') AND OLD.submission_state IN ('not_submitted','rejected') AND NOT OLD.uncertainty_seen AND OLD.provider_id IS NULL;
  reauthorised := releasing AND NEW.envelope_revision=OLD.envelope_revision+1 AND NEW.submission_state='not_submitted'
   AND EXISTS(SELECT 1 FROM payment_notice_dispatch_events e WHERE e.client_id=NEW.client_id AND e.job_id=NEW.id AND e.kind='dispatch_reauthorised'
    AND e.evidence->>'previousHash'=OLD.envelope_sha256 AND e.evidence->>'newHash'=NEW.envelope_sha256 AND e.evidence->>'revision'=NEW.envelope_revision::text);
  IF OLD.id IS DISTINCT FROM NEW.id OR OLD.client_id IS DISTINCT FROM NEW.client_id OR OLD.instruction_id IS DISTINCT FROM NEW.instruction_id
   OR OLD.policy_id IS DISTINCT FROM NEW.policy_id OR OLD.created_at IS DISTINCT FROM NEW.created_at
   OR OLD.document_id IS NOT NULL AND OLD.document_id IS DISTINCT FROM NEW.document_id
   OR OLD.notice_id IS NOT NULL AND OLD.notice_id IS DISTINCT FROM NEW.notice_id
   OR (OLD.envelope IS NOT NULL AND (OLD.envelope IS DISTINCT FROM NEW.envelope OR OLD.envelope_sha256 IS DISTINCT FROM NEW.envelope_sha256 OR OLD.recipient_id IS DISTINCT FROM NEW.recipient_id) AND NOT reauthorised)
   OR (NEW.envelope_revision<>OLD.envelope_revision AND NOT reauthorised)
   OR (OLD.recipient_authority IS DISTINCT FROM NEW.recipient_authority AND NOT releasing)
   OR ((OLD.release_actor IS DISTINCT FROM NEW.release_actor OR OLD.release_policy_id IS DISTINCT FROM NEW.release_policy_id) AND NOT releasing)
   OR (OLD.first_submission_at IS NOT NULL AND OLD.first_submission_at IS DISTINCT FROM NEW.first_submission_at)
   OR (OLD.provider_id IS NOT NULL AND OLD.provider_id IS DISTINCT FROM NEW.provider_id)
   OR (OLD.uncertainty_seen AND NOT NEW.uncertainty_seen)
   OR (OLD.window_started_at IS NOT NULL AND OLD.window_started_at IS DISTINCT FROM NEW.window_started_at AND NOT reauthorised)
   THEN RAISE EXCEPTION 'Frozen dispatch identity, authority and envelope are immutable'; END IF;
 END IF;
 IF NEW.recipient_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM contractual_notice_recipients r JOIN payment_notice_instructions i ON i.client_id=r.client_id AND i.package_id=r.package_id
  WHERE r.client_id=NEW.client_id AND r.id=NEW.recipient_id AND i.id=NEW.instruction_id) THEN RAISE EXCEPTION 'Contractual recipient package mismatch'; END IF;
 IF NEW.document_id IS NOT NULL AND NOT EXISTS(
  SELECT 1 FROM commercial_documents d JOIN payment_notice_instructions i ON i.client_id=d.client_id AND i.certificate_id=d.certificate_id AND i.package_id=d.package_id
  JOIN package_payment_notice_snapshots s ON s.client_id=d.client_id AND s.id=d.source_authority_id AND s.stage='issued'
  JOIN package_payment_notices n ON n.client_id=s.client_id AND n.id=s.notice_id AND n.automation_dispatch_id=NEW.id
  WHERE d.client_id=NEW.client_id AND d.id=NEW.document_id AND i.id=NEW.instruction_id AND n.id=NEW.notice_id
   AND d.source_authority_type='issued_payment_notice_dispatch' AND d.source_snapshot_ids->>'dispatchJobId'=NEW.id::text
 ) THEN RAISE EXCEPTION 'Dispatch document/notice provenance mismatch'; END IF;
 IF NEW.first_submission_at IS NOT NULL AND NEW.envelope IS NULL THEN RAISE EXCEPTION 'Submission requires a frozen envelope'; END IF;
 RETURN NEW;
END; $$ LANGUAGE plpgsql;

-- Automated issue has its own approval-linked audit, not manual-recovery evidence.
CREATE OR REPLACE FUNCTION audit_notice_preparation_recovery() RETURNS trigger AS $$
BEGIN
 IF NEW.notice_type='payment_notice' AND NEW.automation_dispatch_id IS NULL THEN
  INSERT INTO package_payment_notice_audit(client_id,notice_id,action,actor,detail)
   SELECT NEW.client_id,NEW.id,'manual_preparation_recovery',NEW.created_by,
    jsonb_build_object('instructionId',i.id,'approvalDecisionId',i.decision_id,'jobId',j.id,'jobStatus',j.status,
      'reversalIds',(SELECT COALESCE(jsonb_agg(r.id),'[]'::jsonb) FROM payment_authority_decisions r WHERE r.client_id=i.client_id AND r.reverses_decision_id=i.decision_id))
   FROM payment_notice_instructions i LEFT JOIN payment_notice_preparation_jobs j ON j.client_id=i.client_id AND j.instruction_id=i.id
   WHERE i.client_id=NEW.client_id AND i.certificate_id=NEW.certificate_id AND i.outcome='prepare';
 END IF;
 RETURN NEW;
END; $$ LANGUAGE plpgsql;
CREATE TRIGGER notice_dispatch_job_guard BEFORE INSERT OR UPDATE OR DELETE ON payment_notice_dispatch_jobs FOR EACH ROW EXECUTE FUNCTION guard_notice_dispatch_job();
CREATE FUNCTION guard_contractual_recipient_tenant() RETURNS trigger AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM packages WHERE client_id=NEW.client_id AND id=NEW.package_id) THEN RAISE EXCEPTION 'Recipient tenant mismatch'; END IF;
 RETURN NEW;
END; $$ LANGUAGE plpgsql;
CREATE TRIGGER contractual_recipient_tenant BEFORE INSERT ON contractual_notice_recipients FOR EACH ROW EXECUTE FUNCTION guard_contractual_recipient_tenant();

-- Retain 072 manual recovery, but admit the single leased, authorised issue path.
CREATE OR REPLACE FUNCTION guard_notice_preparation_overlap() RETURNS trigger AS $$
DECLARE instruction RECORD; job RECORD; dispatch RECORD; reversed BOOLEAN; issue_failed BOOLEAN;
BEGIN
 IF NEW.automation_dispatch_id IS NOT NULL THEN
  PERFORM 1 FROM package_payment_certificates WHERE client_id=NEW.client_id AND id=NEW.certificate_id FOR UPDATE;
  IF NEW.notice_type<>'payment_notice' OR NOT EXISTS(
   SELECT 1 FROM payment_notice_dispatch_jobs d JOIN payment_notice_instructions i ON i.client_id=d.client_id AND i.id=d.instruction_id
   JOIN payment_notice_preparation_jobs p ON p.client_id=i.client_id AND p.instruction_id=i.id
   WHERE d.client_id=NEW.client_id AND d.id=NEW.automation_dispatch_id AND i.certificate_id=NEW.certificate_id
    AND i.package_id=NEW.package_id AND i.outcome='prepare' AND p.status='completed'
    AND d.status='issuing' AND d.lease_until>NOW() AND d.release_actor IS NOT NULL
    AND NOT EXISTS(SELECT 1 FROM payment_authority_decisions r WHERE r.client_id=i.client_id AND r.reverses_decision_id=i.decision_id)
  ) THEN RAISE EXCEPTION 'Automated issue requires active leased dispatch authority'; END IF;
  IF EXISTS(SELECT 1 FROM package_payment_notices n WHERE n.client_id=NEW.client_id AND n.certificate_id=NEW.certificate_id AND n.notice_type='payment_notice') THEN
   RAISE EXCEPTION 'Existing notice history prevents automated initial issue'; END IF;
  RETURN NEW;
 END IF;
 IF NEW.notice_type='payment_notice' AND NEW.status NOT IN ('voided','superseded') THEN
  PERFORM 1 FROM package_payment_certificates WHERE id=NEW.certificate_id AND client_id=NEW.client_id FOR UPDATE;
  FOR instruction IN SELECT i.* FROM payment_notice_instructions i WHERE i.client_id=NEW.client_id AND i.certificate_id=NEW.certificate_id AND i.outcome='prepare' LOOP
   SELECT * INTO job FROM payment_notice_preparation_jobs j WHERE j.client_id=instruction.client_id AND j.instruction_id=instruction.id FOR UPDATE;
   SELECT EXISTS(SELECT 1 FROM payment_authority_decisions r WHERE r.client_id=instruction.client_id AND r.reverses_decision_id=instruction.decision_id) INTO reversed;
   SELECT * INTO dispatch FROM payment_notice_dispatch_jobs WHERE client_id=instruction.client_id AND instruction_id=instruction.id FOR UPDATE;
   issue_failed := dispatch.status='issue_failed' AND dispatch.envelope IS NULL AND dispatch.notice_id IS NULL AND dispatch.document_id IS NULL AND dispatch.first_submission_at IS NULL;
   IF NOT reversed AND COALESCE(job.status,'')<>'failed' AND NOT COALESCE(issue_failed,false) THEN RAISE EXCEPTION 'Initial notice preparation is active or completed; competing manual notice creation is blocked'; END IF;
   IF job.status IN ('pending','running') THEN
    UPDATE payment_notice_preparation_jobs SET status='failed',lease_token=NULL,lease_until=NULL,updated_at=NOW(),
     failures=failures || jsonb_build_array(jsonb_build_object('at',NOW(),'reason','Manual recovery after approval reversal fenced automated preparation','noticeId',NEW.id,'previousStatus',job.status))
     WHERE id=job.id AND client_id=NEW.client_id;
   END IF;
   UPDATE payment_notice_dispatch_jobs SET status='manual_recovered',reason='Manual notice recovery blocks automatic issue and dispatch',lease_token=NULL,lease_until=NULL,updated_at=NOW()
    WHERE client_id=NEW.client_id AND instruction_id=instruction.id AND status NOT IN ('accepted','sending','uncertain');
   IF dispatch.id IS NOT NULL THEN
    INSERT INTO payment_notice_dispatch_events(client_id,job_id,kind,evidence) VALUES(NEW.client_id,dispatch.id,'manual_recovery',jsonb_build_object('noticeId',NEW.id,'instructionId',instruction.id,'previousStatus',dispatch.status,'actor',NEW.created_by));
   END IF;
  END LOOP;
 END IF;
 RETURN NEW;
END; $$ LANGUAGE plpgsql;
