/**
 * BL-027B.1 — Package API routes (/api/packages).
 */

const express = require("express");
const { isDbConfigured } = require("../db");
const { getActiveClient } = require("../services/activeClient");
const { requirePermission, requireAnyPermission, actorFromAuth, hasPermission } = require('../auth/authorization');
const { PERMISSIONS } = require('../auth/permissions');
const {
  findPackageById,
  findPackageByOrderKey,
} = require("../services/packageRepository");
const {
  materialisePackagesFromApprovedPos,
  materialisePackageFromPoNumber,
} = require("../services/packageMaterialisation");
const {
  getMatrixForPackage,
  getMatrixForOrderKey,
  upsertMatrixForPackage,
} = require("../services/orderMatrixRepository");
const {
  listCertificatesForPackage,
  getCertificateForPackage,
  createCertificateForPackage,
  patchCertificateForPackage,
  submitCertificateForPackage,
  approveCertificateForPackage,
  rejectCertificateForPackage,
  deleteCertificateForPackage,
} = require("../services/paymentCertificateRepository");
const {
  listApplications,
  createApplication,
  reviseApplication,
  linkApplication,
} = require("../services/paymentApplicationRepository");
const { createPaymentDiscoveredItem, deletePaymentDiscoveredItem } = require('../services/paymentDiscoveredRepository');
const applicationVariations = require('../services/applicationVariationRepository');
const vaAssessments = require('../services/variationAccountCertificateAssessmentRepository');
const certificateVariations = require('../services/certificateVariationWorkflow');

const router = express.Router();

// PO-001 Slice 7A/7B: contractual-package activation state for the tenant, so the order form can
// offer a deliberate join only when the server would accept one. Approval re-reads activation
// transactionally regardless of what the client was shown. A holder of company_settings.manage
// also receives the attributable activation history and can activate or suspend (Slice 7B).
router.get('/contract-activation', async (req, res) => {
  try {
    if (!isDbConfigured()) return res.status(500).json({ message: 'Database not configured' });
    const clientId = req.buildliteAuth?.clientId || (await getActiveClient())?.id;
    if (!clientId) return res.status(404).json({ message: 'No active client set' });
    const { pool } = require('../db');
    const activation = await require('../services/contractPackageIdentity').getActivation(pool, clientId);
    res.set({ 'Cache-Control': 'no-store' });
    const canManage = hasPermission(req.buildliteAuth, PERMISSIONS.COMPANY_SETTINGS_MANAGE) && String(req.buildliteAuth?.clientId) === String(clientId);
    if (!canManage) return res.json({ enabled: activation.enabled === true });
    const history = await require('../services/contractPackageIdentity').listActivationHistory(pool, clientId);
    return res.json({ enabled: activation.enabled === true, canManage: true, history });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to read contractual package activation.' });
  }
});

// PO-001 Slice 7B: governed activation and suspension. Tenant-scoped to the authenticated
// company; the actor comes from authentication, never from the body. Suspension stops new
// contractual accounts and joins only; existing contractual records keep their interpretation.
router.post('/contract-activation', requirePermission(PERMISSIONS.COMPANY_SETTINGS_MANAGE), async (req, res) => {
  try {
    if (!isDbConfigured()) return res.status(500).json({ message: 'Database not configured' });
    const { pool } = require('../db');
    const result = await require('../services/contractPackageIdentity').changeActivation(pool, req.buildliteAuth, req.body || {});
    res.set({ 'Cache-Control': 'no-store' });
    return res.status(201).json({ ...result, canManage: true });
  } catch (error) {
    return res.status(error.status || 500).json({ message: error.status ? error.message : 'Failed to change contractual package activation.', reason: error.reason });
  }
});

// PO-001 Slice 7B: the governed cost codes of a contractual subcontract account, for deliberate
// recovery attribution (a multi-code account requires an explicit QS selection among these).
router.get('/:packageId/account-cost-codes', requirePermission(PERMISSIONS.COMMERCIAL_READ), async (req, res) => {
  try {
    const active = await getActiveClient();
    if (!active) return res.status(404).json({ message: 'No active client set' });
    const { pool } = require('../db');
    const account = await require('../services/contractAccountCostCodes').accountCostCodes(pool, active.id, req.params.packageId);
    // Non-recovery events on a multi-code account choose from the development's established codes
    // (Product Owner decision C); recoveries choose from the account's own codes.
    let developmentCodes = [];
    if (account.multiCode) {
      const dev = (await pool.query('SELECT development_id FROM packages WHERE client_id=$1 AND id=$2', [active.id, req.params.packageId])).rows[0];
      developmentCodes = (await require('../services/developmentEstablishedCostCodes').establishedCodes(pool, active.id, dev?.development_id))
        .map((code) => ({ costCodeId: code.costCodeId, code: code.code, label: code.label, active: true }));
    }
    // Variations may use any active, unique company cost code, package codes first (PO decision, 14 Dec 2026).
    // `codes` stays the account's own codes, which recovery attribution uses.
    let variationCodes = [];
    if (account.contract) {
      const pkg = (await pool.query('SELECT id, development_id, cost_code, identity_basis FROM packages WHERE client_id=$1 AND id=$2', [active.id, req.params.packageId])).rows[0];
      if (pkg) variationCodes = (await require('../services/variationCostCodeGovernance').availableCodes(pool, active.id, pkg))
        .map((code) => ({ costCodeId: code.costCodeId, code: code.costCode, label: code.description ? `${code.costCode} — ${code.description}` : code.costCode, description: code.description, active: true, orderLine: code.onPackageOrder }));
    }
    return res.json({ contract: account.contract, multiCode: account.multiCode, codes: account.codes, developmentCodes, variationCodes });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to load the subcontract account cost codes.' });
  }
});

router.post('/:packageId/certificates/:certificateId/payment-discovered',requirePermission(PERMISSIONS.CERTIFICATE_EDIT),async(req,res)=>{try{const active=await getActiveClient();if(!active)return res.status(404).json({message:'No active client set'});const result=await createPaymentDiscoveredItem(active.id,req.params.packageId,req.params.certificateId,req.body||{},req.buildliteAuth);if(!result.ok)return res.status(result.status).json({message:result.message});res.status(201).json(result.item);}catch(error){console.error('[Packages] create payment-discovered error:',error);res.status(error.status||500).json({message:error.message||'Failed to create payment-discovered item.'});}});
router.delete('/:packageId/certificates/:certificateId/payment-discovered/:itemId',requirePermission(PERMISSIONS.CERTIFICATE_EDIT),async(req,res)=>{try{const active=await getActiveClient();if(!active)return res.status(404).json({message:'No active client set'});const result=await deletePaymentDiscoveredItem(active.id,req.params.packageId,req.params.certificateId,req.params.itemId,req.buildliteAuth);if(!result.ok)return res.status(result.status).json({message:result.message});res.status(204).end();}catch(error){res.status(error.status||500).json({message:error.message||'Failed to remove payment-discovered item.'});}});
const assessmentResult=(res,result)=>result.ok?(result.status===204?res.status(204).end():res.status(result.status||200).json(result)):res.status(result.status).json({message:result.message});
router.get('/:packageId/certificates/:certificateId/variation-assessments',requirePermission(PERMISSIONS.VARIATION_ACCOUNT_VIEW),async(req,res)=>{try{const active=await getActiveClient();assessmentResult(res,await vaAssessments.listReadiness(active.id,req.params.packageId,req.params.certificateId,req.buildliteAuth));}catch(error){res.status(error.status||500).json({message:error.message||'Failed to load VA assessment readiness.'});}});
router.get('/:packageId/certificates/:certificateId/cumulative-variations',requirePermission(PERMISSIONS.VARIATION_ACCOUNT_VIEW),async(req,res)=>{try{res.json(await require('../services/cumulativeCertificateVariations').read(req.buildliteAuth.clientId,req.params.packageId,req.params.certificateId,req.buildliteAuth));}catch(e){res.status(e.status||500).json({message:e.message});}});
router.post('/:packageId/certificates/:certificateId/cumulative-variations',requireAnyPermission([PERMISSIONS.VARIATION_ACCOUNT_CREATE,PERMISSIONS.VARIATION_ACCOUNT_ASSESS]),async(req,res)=>{try{const r=await require('../services/cumulativeCertificateVariations').save(req.buildliteAuth.clientId,req.params.packageId,req.params.certificateId,req.body||{},req.buildliteAuth);res.status(r.status).json(r);}catch(e){res.status(e.status||500).json({message:e.message});}});
router.post('/:packageId/certificates/:certificateId/variation-assessments',requirePermission(PERMISSIONS.VARIATION_ACCOUNT_ASSESS),async(req,res)=>{try{const active=await getActiveClient();assessmentResult(res,await vaAssessments.saveAssessment(active.id,req.params.packageId,req.params.certificateId,req.body||{},req.buildliteAuth));}catch(error){res.status(error.status||500).json({message:error.message||'Failed to save VA assessment.'});}});
router.delete('/:packageId/certificates/:certificateId/variation-assessments/:assessmentId',requirePermission(PERMISSIONS.VARIATION_ACCOUNT_ASSESS),async(req,res)=>{try{const active=await getActiveClient();assessmentResult(res,await vaAssessments.withdrawAssessment(active.id,req.params.packageId,req.params.certificateId,req.params.assessmentId,req.buildliteAuth));}catch(error){res.status(error.status||500).json({message:error.message||'Failed to withdraw VA assessment.'});}});
router.get('/:packageId/certificates/:certificateId/variation-candidates',requirePermission(PERMISSIONS.VARIATION_ACCOUNT_VIEW),async(req,res)=>{try{const active=await getActiveClient();assessmentResult(res,await certificateVariations.listCandidates(active.id,req.params.packageId,req.params.certificateId,req.buildliteAuth));}catch(error){res.status(error.status||500).json({message:error.message||'Failed to load certificate variations.'});}});
router.post('/:packageId/certificates/:certificateId/payment-applications/:applicationId/variation-lines/:lineId/assess',requirePermission(PERMISSIONS.VARIATION_ACCOUNT_ASSESS),async(req,res)=>{try{const active=await getActiveClient();assessmentResult(res,await certificateVariations.reconcileAndAssess(active.id,req.params.packageId,req.params.certificateId,req.params.applicationId,req.params.lineId,req.body||{},req.buildliteAuth));}catch(error){res.status(error.status||500).json({message:error.message||'Failed to assess certificate variation.'});}});

router.get("/by-order-key/:orderKey/matrix", async (req, res) => {
  try {
    if (!isDbConfigured()) {
      return res.status(500).json({ message: "Database not configured" });
    }

    const active = await getActiveClient();
    if (!active) return res.status(404).json({ error: "No active client set" });

    const orderKey = decodeURIComponent(req.params.orderKey || "");
    const result = await getMatrixForOrderKey(active.id, orderKey);
    if (!result.ok) {
      return res.status(result.status).json({ message: result.message });
    }

    res.json(result.matrix);
  } catch (err) {
    console.error("[Packages] get matrix by orderKey error:", err);
    res.status(500).json({ message: "Failed to load order matrix." });
  }
});

router.get("/:packageId/matrix", async (req, res) => {
  try {
    if (!isDbConfigured()) {
      return res.status(500).json({ message: "Database not configured" });
    }

    const active = await getActiveClient();
    if (!active) return res.status(404).json({ error: "No active client set" });

    const result = await getMatrixForPackage(active.id, req.params.packageId);
    if (!result.ok) {
      return res.status(result.status).json({ message: result.message });
    }

    res.json(result.matrix);
  } catch (err) {
    console.error("[Packages] get matrix error:", err);
    res.status(500).json({ message: "Failed to load order matrix." });
  }
});

router.put("/:packageId/matrix", requirePermission(PERMISSIONS.APPLICATION_RECORD), async (req, res) => {
  try {
    if (!isDbConfigured()) {
      return res.status(500).json({ message: "Database not configured" });
    }

    const active = await getActiveClient();
    if (!active) return res.status(404).json({ error: "No active client set" });

    const body = req.body || {};
    const result = await upsertMatrixForPackage(
      active.id,
      req.params.packageId,
      body,
      body.version,
      { ...actorFromAuth(req.buildliteAuth, PERMISSIONS.APPLICATION_RECORD), auth: req.buildliteAuth }
    );

    if (!result.ok) {
      const payload = { message: result.message };
      if (result.reason) payload.reason = result.reason;
      if (result.errors) payload.errors = result.errors;
      if (result.matrix) payload.matrix = result.matrix;
      return res.status(result.status).json(payload);
    }

    res.status(result.status).json(result.matrix);
  } catch (err) {
    console.error("[Packages] put matrix error:", err);
    res.status(500).json({ message: "Failed to save order matrix." });
  }
});

// PO-001 Slice 4 (dormant): per-code matrix/order reconciliation for contractual packages.
router.get("/:packageId/matrix/reconciliation", async (req, res) => {
  try {
    if (!isDbConfigured()) return res.status(500).json({ message: "Database not configured" });
    const active = await getActiveClient();
    if (!active) return res.status(404).json({ error: "No active client set" });
    const result = await require("../services/matrixReconciliationRepository").getMatrixReconciliation(active.id, req.params.packageId);
    if (!result.ok) return res.status(result.status).json({ message: result.message, ...(result.reason ? { reason: result.reason } : {}) });
    res.json(result.reconciliation);
  } catch (err) {
    console.error("[Packages] matrix reconciliation error:", err);
    res.status(500).json({ message: "Failed to load matrix reconciliation." });
  }
});

router.post("/:packageId/matrix/variance-acceptances", requirePermission(PERMISSIONS.APPLICATION_RECORD), async (req, res) => {
  try {
    if (!isDbConfigured()) return res.status(500).json({ message: "Database not configured" });
    const active = await getActiveClient();
    if (!active) return res.status(404).json({ error: "No active client set" });
    const result = await require("../services/matrixReconciliationRepository").acceptMatrixVariance(active.id, req.params.packageId, req.body || {}, { auth: req.buildliteAuth });
    if (!result.ok) {
      return res.status(result.status).json({ message: result.message, ...(result.reason ? { reason: result.reason } : {}), ...(result.reconciliation ? { reconciliation: result.reconciliation } : {}) });
    }
    res.status(result.status).json(result.reconciliation);
  } catch (err) {
    console.error("[Packages] matrix variance acceptance error:", err);
    res.status(err.status || 500).json({ message: err.status ? err.message : "Failed to accept matrix variance." });
  }
});

function sendCertificateError(res, result) {
  const payload = { message: result.message };
  // PO-001 Slice 4: a reasoned refusal (for example an unaccepted per-code matrix variance)
  // is a business rule, not a version conflict; the client shows its message.
  if (result.reason) payload.reason = result.reason;
  if (result.errors) payload.errors = result.errors;
  if (result.certificate) payload.certificate = result.certificate;
  return res.status(result.status).json(payload);
}

router.get("/:packageId/payment-applications", async (req, res) => {
  try {
    if (!isDbConfigured()) return res.status(500).json({ message: "Database not configured" });
    const active = await getActiveClient();
    if (!active) return res.status(404).json({ error: "No active client set" });
    const result = await listApplications(active.id, req.params.packageId, req.query.certificateId || null);
    if (!result.ok) return sendCertificateError(res, result);
    res.json({ applications: result.applications });
  } catch (err) {
    console.error("[Packages] list payment applications error:", err);
    res.status(500).json({ message: "Failed to load subcontractor applications." });
  }
});

router.post("/:packageId/payment-applications", requirePermission(PERMISSIONS.APPLICATION_RECORD), async (req, res) => {
  try {
    if (!isDbConfigured()) return res.status(500).json({ message: "Database not configured" });
    const active = await getActiveClient();
    if (!active) return res.status(404).json({ error: "No active client set" });
    const result = await createApplication(active.id, req.params.packageId, req.body || {}, { ...actorFromAuth(req.buildliteAuth, PERMISSIONS.APPLICATION_RECORD), auth:req.buildliteAuth });
    if (!result.ok) return sendCertificateError(res, result);
    res.status(result.status || 201).json(result.application);
  } catch (err) {
    console.error("[Packages] create payment application error:", err);
    res.status(500).json({ message: "Failed to record subcontractor application." });
  }
});

router.post("/:packageId/payment-applications/:applicationId/revisions", requirePermission(PERMISSIONS.APPLICATION_RECORD), async (req, res) => {
  try {
    if (!isDbConfigured()) return res.status(500).json({ message: "Database not configured" });
    const active = await getActiveClient();
    if (!active) return res.status(404).json({ error: "No active client set" });
    const result = await reviseApplication(active.id, req.params.packageId, req.params.applicationId, req.body || {}, { ...actorFromAuth(req.buildliteAuth, PERMISSIONS.APPLICATION_RECORD), auth:req.buildliteAuth });
    if (!result.ok) return sendCertificateError(res, result);
    res.status(result.status || 201).json(result.application);
  } catch (err) {
    console.error("[Packages] revise payment application error:", err);
    res.status(500).json({ message: "Failed to revise subcontractor application." });
  }
});

router.post("/:packageId/payment-applications/:applicationId/link", requirePermission(PERMISSIONS.APPLICATION_RECORD), async (req, res) => {
  try {
    if (!isDbConfigured()) return res.status(500).json({ message: "Database not configured" });
    const active = await getActiveClient();
    if (!active) return res.status(404).json({ error: "No active client set" });
    const result = await linkApplication(active.id, req.params.packageId, req.params.applicationId, req.body || {}, { ...actorFromAuth(req.buildliteAuth, PERMISSIONS.APPLICATION_RECORD), auth:req.buildliteAuth });
    if (!result.ok) return sendCertificateError(res, result);
    res.json(result.application);
  } catch (err) {
    console.error("[Packages] link payment application error:", err);
    res.status(500).json({ message: "Failed to link subcontractor application." });
  }
});

const variationResult=(res,result)=>result.ok?res.status(result.status||200).json(result.line?{line:result.line,itemId:result.itemId,...(result.replayed?{replayed:true}:{})}:result):res.status(result.status).json({message:result.message,...(result.code?{code:result.code}:{})});
router.get('/:packageId/payment-applications/:applicationId/variation-lines',requirePermission(PERMISSIONS.VARIATION_ACCOUNT_VIEW),async(req,res)=>{try{const active=await getActiveClient();variationResult(res,await applicationVariations.listLines(active.id,req.params.packageId,req.params.applicationId,req.buildliteAuth));}catch(error){res.status(error.status||500).json({message:error.message||'Failed to load application variations.'});}});
router.post('/:packageId/payment-applications/:applicationId/variation-lines',requirePermission(PERMISSIONS.VARIATION_ACCOUNT_CREATE),async(req,res)=>{try{const active=await getActiveClient();variationResult(res,await applicationVariations.addLine(active.id,req.params.packageId,req.params.applicationId,req.body||{},req.buildliteAuth));}catch(error){res.status(error.status||500).json({message:error.message||'Failed to record application variation.'});}});
router.post('/:packageId/payment-applications/:applicationId/variation-lines/:lineId/match',requirePermission(PERMISSIONS.VARIATION_ACCOUNT_CREATE),async(req,res)=>{try{const active=await getActiveClient();variationResult(res,await applicationVariations.matchLine(active.id,req.params.packageId,req.params.applicationId,req.params.lineId,req.body.variationAccountItemId,req.buildliteAuth));}catch(error){res.status(error.status||500).json({message:error.message||'Failed to match application variation.'});}});
router.post('/:packageId/payment-applications/:applicationId/variation-lines/:lineId/create-variation',requirePermission(PERMISSIONS.VARIATION_ACCOUNT_CREATE),async(req,res)=>{try{const active=await getActiveClient();variationResult(res,await applicationVariations.createVariation(active.id,req.params.packageId,req.params.applicationId,req.params.lineId,req.body||{},req.buildliteAuth));}catch(error){res.status(error.status||500).json({message:error.message||'Failed to create Variation Account item.'});}});
router.post('/:packageId/payment-applications/:applicationId/variation-lines/:lineId/confirm-contractor-position',requirePermission(PERMISSIONS.VARIATION_ACCOUNT_FORECAST_EDIT),async(req,res)=>{try{const active=await getActiveClient();variationResult(res,await applicationVariations.confirmContractorPosition(active.id,req.params.packageId,req.params.applicationId,req.params.lineId,req.body||{},req.buildliteAuth));}catch(error){res.status(error.status||500).json({message:error.message||'Failed to confirm contractor position.'});}});

router.get("/:packageId/certificates", async (req, res) => {
  try {
    if (!isDbConfigured()) {
      return res.status(500).json({ message: "Database not configured" });
    }

    const active = await getActiveClient();
    if (!active) return res.status(404).json({ error: "No active client set" });

    const result = await listCertificatesForPackage(active.id, req.params.packageId);
    if (!result.ok) return sendCertificateError(res, result);
    res.json({ certificates: result.certificates });
  } catch (err) {
    console.error("[Packages] list certificates error:", err);
    res.status(500).json({ message: "Failed to load payment certificates." });
  }
});

router.post("/:packageId/certificates", requirePermission(PERMISSIONS.CERTIFICATE_CREATE), async (req, res) => {
  try {
    if (!isDbConfigured()) {
      return res.status(500).json({ message: "Database not configured" });
    }

    const active = await getActiveClient();
    if (!active) return res.status(404).json({ error: "No active client set" });

    const body = req.body || {};
    const result = await createCertificateForPackage(active.id, req.params.packageId, body, {
      ...actorFromAuth(req.buildliteAuth, PERMISSIONS.CERTIFICATE_CREATE), auth:req.buildliteAuth,
    });
    if (!result.ok) return sendCertificateError(res, result);
    res.status(result.status || 201).json(result.certificate);
  } catch (err) {
    console.error("[Packages] create certificate error:", err);
    res.status(500).json({ message: "Failed to create payment certificate." });
  }
});

router.get("/:packageId/certificates/:certificateId", async (req, res) => {
  try {
    if (!isDbConfigured()) {
      return res.status(500).json({ message: "Database not configured" });
    }

    const active = await getActiveClient();
    if (!active) return res.status(404).json({ error: "No active client set" });

    const result = await getCertificateForPackage(
      active.id,
      req.params.packageId,
      req.params.certificateId
    );
    if (!result.ok) return sendCertificateError(res, result);
    res.json(result.certificate);
  } catch (err) {
    console.error("[Packages] get certificate error:", err);
    res.status(500).json({ message: "Failed to load payment certificate." });
  }
});

router.patch("/:packageId/certificates/:certificateId", requirePermission(PERMISSIONS.CERTIFICATE_EDIT), async (req, res) => {
  try {
    if (!isDbConfigured()) {
      return res.status(500).json({ message: "Database not configured" });
    }

    const active = await getActiveClient();
    if (!active) return res.status(404).json({ error: "No active client set" });

    const body = req.body || {};
    const result = await patchCertificateForPackage(
      active.id,
      req.params.packageId,
      req.params.certificateId,
      body,
      { ...actorFromAuth(req.buildliteAuth, PERMISSIONS.CERTIFICATE_EDIT), auth:req.buildliteAuth }
    );
    if (!result.ok) return sendCertificateError(res, result);
    res.json(result.certificate);
  } catch (err) {
    console.error("[Packages] patch certificate error:", err);
    res.status(500).json({ message: "Failed to update payment certificate." });
  }
});

router.post("/:packageId/certificates/:certificateId/submit", requirePermission(PERMISSIONS.CERTIFICATE_SUBMIT), async (req, res) => {
  try {
    if (!isDbConfigured()) {
      return res.status(500).json({ message: "Database not configured" });
    }

    const active = await getActiveClient();
    if (!active) return res.status(404).json({ error: "No active client set" });

    const body = req.body || {};
    const result = await submitCertificateForPackage(
      active.id,
      req.params.packageId,
      req.params.certificateId,
      body,
      { actor: actorFromAuth(req.buildliteAuth, PERMISSIONS.CERTIFICATE_SUBMIT).actor, auth: req.buildliteAuth }
    );
    if (!result.ok) return sendCertificateError(res, result);
    res.json(result.certificate);
  } catch (err) {
    console.error("[Packages] submit certificate error:", err);
    res.status(500).json({ message: "Failed to submit payment certificate." });
  }
});

router.post("/:packageId/certificates/:certificateId/approve", requirePermission(PERMISSIONS.CERTIFICATE_LOCK), async (req, res) => {
  try {
    if (!isDbConfigured()) {
      return res.status(500).json({ message: "Database not configured" });
    }

    const active = await getActiveClient();
    if (!active) return res.status(404).json({ error: "No active client set" });

    const body = req.body || {};
    const result = await approveCertificateForPackage(
      active.id,
      req.params.packageId,
      req.params.certificateId,
      body,
      { actor: actorFromAuth(req.buildliteAuth,PERMISSIONS.CERTIFICATE_LOCK).actor, auth:req.buildliteAuth }
    );
    if (!result.ok) return sendCertificateError(res, result);
    res.json(result.certificate);
  } catch (err) {
    console.error("[Packages] approve certificate error:", err);
    res.status(500).json({ message: "Failed to approve payment certificate." });
  }
});

router.post("/:packageId/certificates/:certificateId/reject", requirePermission(PERMISSIONS.CERTIFICATE_REJECT), async (req, res) => {
  try {
    if (!isDbConfigured()) {
      return res.status(500).json({ message: "Database not configured" });
    }

    const active = await getActiveClient();
    if (!active) return res.status(404).json({ error: "No active client set" });

    const body = req.body || {};
    const result = await rejectCertificateForPackage(
      active.id,
      req.params.packageId,
      req.params.certificateId,
      body,
      { actor: actorFromAuth(req.buildliteAuth, PERMISSIONS.CERTIFICATE_REJECT).actor, auth: req.buildliteAuth }
    );
    if (!result.ok) return sendCertificateError(res, result);
    res.json(result.certificate);
  } catch (err) {
    console.error("[Packages] reject certificate error:", err);
    res.status(500).json({ message: "Failed to reject payment certificate." });
  }
});

router.delete("/:packageId/certificates/:certificateId", requirePermission(PERMISSIONS.CERTIFICATE_DELETE_DRAFT), async (req, res) => {
  try {
    if (!isDbConfigured()) {
      return res.status(500).json({ message: "Database not configured" });
    }

    const active = await getActiveClient();
    if (!active) return res.status(404).json({ error: "No active client set" });

    const body = req.body || {};
    const result = await deleteCertificateForPackage(
      active.id,
      req.params.packageId,
      req.params.certificateId,
      body,
      { ...actorFromAuth(req.buildliteAuth, PERMISSIONS.CERTIFICATE_DELETE_DRAFT), auth:req.buildliteAuth }
    );
    if (!result.ok) return sendCertificateError(res, result);
    res.status(204).end();
  } catch (err) {
    console.error("[Packages] delete certificate error:", err);
    res.status(500).json({ message: "Failed to delete payment certificate." });
  }
});

router.get("/by-order-key/:orderKey", async (req, res) => {
  try {
    if (!isDbConfigured()) {
      return res.status(500).json({ message: "Database not configured" });
    }

    const active = await getActiveClient();
    if (!active) return res.status(404).json({ error: "No active client set" });

    const orderKey = decodeURIComponent(req.params.orderKey || "");
    const pkg = await findPackageByOrderKey(active.id, orderKey);
    if (!pkg) {
      return res.status(404).json({ message: "Package not found." });
    }

    res.json(pkg);
  } catch (err) {
    console.error("[Packages] get by orderKey error:", err);
    res.status(500).json({ message: "Failed to load package." });
  }
});

router.get("/:packageId", async (req, res) => {
  try {
    if (!isDbConfigured()) {
      return res.status(500).json({ message: "Database not configured" });
    }

    const active = await getActiveClient();
    if (!active) return res.status(404).json({ error: "No active client set" });

    const pkg = await findPackageById(active.id, req.params.packageId);
    if (!pkg) {
      return res.status(404).json({ message: "Package not found." });
    }

    res.json(pkg);
  } catch (err) {
    console.error("[Packages] get error:", err);
    res.status(500).json({ message: "Failed to load package." });
  }
});

router.post("/materialise", requirePermission(PERMISSIONS.PO_APPROVE), async (req, res) => {
  try {
    if (!isDbConfigured()) {
      return res.status(500).json({ message: "Database not configured" });
    }

    const active = await getActiveClient();
    if (!active) return res.status(404).json({ error: "No active client set" });

    const body = req.body || {};
    const result = await materialisePackagesFromApprovedPos(active.id, {
      actor: actorFromAuth(req.buildliteAuth, PERMISSIONS.PO_APPROVE).actor,
      developmentId: body.developmentId || null,
    });

    res.json(result);
  } catch (err) {
    console.error("[Packages] materialise error:", err);
    res.status(500).json({ message: "Failed to materialise packages." });
  }
});

router.post("/materialise-from-po/:poNumber", requirePermission(PERMISSIONS.PO_APPROVE), async (req, res) => {
  try {
    if (!isDbConfigured()) {
      return res.status(500).json({ message: "Database not configured" });
    }

    const active = await getActiveClient();
    if (!active) return res.status(404).json({ error: "No active client set" });

    const result = await materialisePackageFromPoNumber(
      active.id,
      req.params.poNumber,
      { actor: actorFromAuth(req.buildliteAuth, PERMISSIONS.PO_APPROVE).actor }
    );

    if (!result.ok) {
      return res.status(result.status).json({
        message: result.message,
        reason: result.reason || null,
      });
    }

    res.status(result.status).json({
      created: result.created,
      package: result.package,
    });
  } catch (err) {
    console.error("[Packages] materialise-from-po error:", err);
    res.status(500).json({ message: "Failed to materialise package from PO." });
  }
});

module.exports = router;
