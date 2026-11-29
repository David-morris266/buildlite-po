-- Run with the existing psql client, supplying -v client_id=<authorised tenant UUID>.
-- Compatible with hosted migration frontier 073: no reference to new 074 columns.
-- No backfill, automatic rejection, evidence mutation or commercial record bodies.
\set ON_ERROR_STOP on
BEGIN READ ONLY;
SELECT current_database() AS database, :'client_id'::uuid AS scoped_tenant;

WITH credits AS (
 SELECT a.id,a.client_id,a.package_id,a.certificate_id,a.variation_account_item_id,
        c.certificate_number,a.signed_current_assessment,a.previous_certified_at_lock,
        a.source_authority_snapshot->'authorityClassification' AS classification
 FROM package_variation_account_certificate_assessments a
 JOIN package_payment_certificates c ON c.client_id=a.client_id AND c.id=a.certificate_id
 WHERE a.client_id=:'client_id'::uuid AND a.status='locked' AND c.status='locked'
), review AS (
 SELECT *, CASE
   WHEN previous_certified_at_lock IS NULL THEN 'previous_certification_unavailable'
   WHEN classification->>'effectivePaymentAuthority' IS NULL THEN 'authority_breakdown_unavailable'
   ELSE 'historical_PA_credit_requires_retirement_review' END AS review_reason
 FROM credits
 WHERE COALESCE(classification->>'creditRetirementEvaluationVersion','')<>'locked_credit_retirement_v1'
   AND ((previous_certified_at_lock<>0 AND signed_current_assessment<>0
         AND sign(previous_certified_at_lock)<>sign(signed_current_assessment)
         AND (classification->>'effectivePaymentAuthority' IS NULL
           OR ((classification->>'effectivePaymentAuthority')::numeric=0
               AND (classification->>'effectiveCeAuthority' IS NULL OR classification->>'effectiveVoAuthority' IS NULL
                 OR abs(COALESCE((classification->>'effectiveCeAuthority')::numeric,0)+COALESCE((classification->>'effectiveVoAuthority')::numeric,0))<abs(previous_certified_at_lock)))
           OR sign((classification->>'effectivePaymentAuthority')::numeric)=-sign(signed_current_assessment)))
     OR (previous_certified_at_lock IS NULL AND signed_current_assessment<>0
         AND (classification->>'correctionOfPriorCertification' IS NOT NULL
           OR sign((classification->>'effectivePaymentAuthority')::numeric)=-sign(signed_current_assessment))))
)
SELECT id AS assessment_id,package_id,certificate_id,certificate_number,variation_account_item_id,
       signed_current_assessment,previous_certified_at_lock,review_reason,
       (SELECT count(*) FROM package_variation_account_authority_audit au
        WHERE au.client_id=review.client_id AND au.action='credit_retired'
          AND au.detail->>'creditAssessmentId'=review.id::text) AS retirement_audit_entries
FROM review ORDER BY package_id,certificate_number,id;

-- Identify submitted CVRs before deployment. Nonempty snapshots on an older
-- method need the existing governed return/reassessment/resubmission route.
-- Missing snapshots need review; unchanged empty snapshots can remain compatible.
SELECT p.id AS period_id,p.development_id,p.period_key,s.calculation_version,
       CASE WHEN s.id IS NULL THEN 'review_missing_submission_evidence'
            WHEN s.calculation_version='va_expected_exposure_v4' THEN 'current_method_review_source_freshness'
            WHEN jsonb_array_length(COALESCE(s.source_snapshot->'items','[]'::jsonb))=0 THEN 'empty_snapshot_check_live_exposure'
            ELSE 'return_reassess_resubmit_required' END AS deployment_action
FROM cvr_periods p
LEFT JOIN LATERAL (
 SELECT id,calculation_version,source_snapshot FROM cvr_period_variation_exposure_submissions v
 WHERE v.client_id=p.client_id AND v.period_id=p.id ORDER BY attempt_number DESC LIMIT 1
) s ON true
WHERE p.client_id=:'client_id'::uuid AND p.status='submitted'
ORDER BY p.development_id,p.period_key;
ROLLBACK;
