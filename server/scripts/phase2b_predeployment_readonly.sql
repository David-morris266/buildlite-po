-- Existing psql client: -v client_id=<authorised tenant UUID> -f this-file.sql
-- Read-only and compatible with frontier 074 (does not require migration 075).
-- Repeat for each authorised tenant. Findings require human review; never backfill.
\set ON_ERROR_STOP on
BEGIN READ ONLY;
SELECT current_database() AS database, :'client_id'::uuid AS scoped_tenant;

-- A claim is not a QS decision. Preserve these in-flight certificates as-is.
SELECT c.id certificate_id,c.package_id,c.certificate_number,c.status,
       app.id application_id,app.revision_number,l.id claim_line_id,
       l.variation_account_item_id,l.cumulative_claim,
       'matched_claim_without_assessment' review_reason
FROM package_payment_certificates c
JOIN subcontract_payment_applications app ON app.client_id=c.client_id
 AND app.certificate_id=c.id AND app.status='recorded'
JOIN subcontract_payment_application_variation_lines l ON l.client_id=app.client_id
 AND l.application_id=app.id AND l.variation_account_item_id IS NOT NULL
WHERE c.client_id=:'client_id'::uuid AND c.status IN('draft','submitted')
 AND NOT EXISTS(SELECT 1 FROM package_variation_account_certificate_assessments a
  WHERE a.client_id=c.client_id AND a.certificate_id=c.id
    AND a.variation_account_item_id=l.variation_account_item_id AND a.status<>'withdrawn')
ORDER BY c.package_id,c.certificate_number,l.id;

-- Compare claim evidence with claim evidence, never with certification values.
SELECT c.id certificate_id,c.package_id,c.certificate_number,c.status,app.id application_id,
       l.id claim_line_id,l.variation_account_item_id,l.previous_claim,
       prior.id prior_claim_line_id,prior.cumulative_claim prior_recorded_cumulative,
       CASE WHEN prior.id IS NULL THEN 'prior_claim_evidence_unavailable'
            ELSE 'previous_claim_discrepancy' END review_reason
FROM package_payment_certificates c
JOIN subcontract_payment_applications app ON app.client_id=c.client_id
 AND app.certificate_id=c.id AND app.status='recorded'
JOIN subcontract_payment_application_variation_lines l ON l.client_id=app.client_id
 AND l.application_id=app.id AND l.variation_account_item_id IS NOT NULL
LEFT JOIN LATERAL (
 SELECT pl.id,pl.cumulative_claim
 FROM subcontract_payment_application_variation_lines pl
 JOIN subcontract_payment_applications pa ON pa.client_id=pl.client_id AND pa.id=pl.application_id
 JOIN package_payment_certificates pc ON pc.client_id=pa.client_id AND pc.id=pa.certificate_id
 WHERE pl.client_id=c.client_id AND pl.package_id=c.package_id
  AND pl.variation_account_item_id=l.variation_account_item_id
  AND pc.status='locked' AND pc.certificate_number<c.certificate_number AND pa.status='recorded'
 ORDER BY pc.certificate_number DESC,pa.revision_number DESC,pl.created_at DESC,pl.id DESC LIMIT 1
) prior ON true
WHERE c.client_id=:'client_id'::uuid AND c.status IN('draft','submitted')
 AND (prior.id IS NULL OR l.previous_claim<>prior.cumulative_claim)
ORDER BY c.package_id,c.certificate_number,l.id;

SELECT c.id certificate_id,c.package_id,c.certificate_number,c.status,
       app.id application_id,app.revision_number,l.id claim_line_id,l.cumulative_claim,
       'unmatched_application_claim' review_reason
FROM package_payment_certificates c
JOIN subcontract_payment_applications app ON app.client_id=c.client_id
 AND app.certificate_id=c.id AND app.status='recorded'
JOIN subcontract_payment_application_variation_lines l ON l.client_id=app.client_id AND l.application_id=app.id
WHERE c.client_id=:'client_id'::uuid AND c.status IN('draft','submitted')
 AND l.variation_account_item_id IS NULL
ORDER BY c.package_id,c.certificate_number,l.id;

SELECT p.id period_id,p.development_id,p.period_key,s.calculation_version,
       CASE WHEN s.id IS NULL THEN 'review_missing_submission_evidence'
            WHEN s.calculation_version='va_expected_exposure_v4' THEN 'current_method_review_source_freshness'
            WHEN jsonb_array_length(COALESCE(s.source_snapshot->'items','[]'::jsonb))=0
              THEN 'empty_snapshot_check_live_exposure'
            ELSE 'return_reassess_resubmit_required' END deployment_action
FROM cvr_periods p
LEFT JOIN LATERAL (
 SELECT id,calculation_version,source_snapshot FROM cvr_period_variation_exposure_submissions v
 WHERE v.client_id=p.client_id AND v.period_id=p.id ORDER BY attempt_number DESC LIMIT 1
) s ON true
WHERE p.client_id=:'client_id'::uuid AND p.status='submitted'
ORDER BY p.development_id,p.period_key;
ROLLBACK;
