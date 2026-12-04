/**
 * BL-028A — Commercial Event API routes (/api/commercial-events).
 */

const express = require("express");
const { isDbConfigured } = require("../db");
const { getActiveClient } = require("../services/activeClient");
const { isProduction } = require('../utils/env');
const {
  listCommercialEvents,
  findCommercialEventById,
  createCommercialEvent,
  updateCommercialEventDraft,
  submitCommercialEvent,
  approveCommercialEvent,
  rejectCommercialEvent,
  closeCommercialEvent,
  dismissPotentialContraCharge,
  createLinkedRecoveryFromOrigin,
  importCommercialEvents,
  updateCommercialEventExpectedLiability,
} = require("../services/commercialEventRepository");

const router = express.Router();
const { requirePermission, actorFromAuth } = require('../auth/authorization');
const { PERMISSIONS } = require('../auth/permissions');

function workflowBody(req) {
  const body = req.body || {};
  return {
    actor: actorFromAuth(req.buildliteAuth, req.requiredPermission).actor,
    comment: body.comment || "",
  };
}

router.get("/", async (req, res) => {
  try {
    if (!isDbConfigured()) {
      return res.status(500).json({ message: "Database not configured" });
    }

    const active = await getActiveClient();
    if (!active) return res.status(404).json({ error: "No active client set" });

    const filters = {};
    if (req.query.developmentId) filters.developmentId = String(req.query.developmentId);
    if (req.query.packageId) filters.packageUuid = String(req.query.packageId);
    if (req.query.orderKey) filters.orderKey = String(req.query.orderKey);
    if (req.query.status) filters.status = String(req.query.status);
    if (req.query.relationshipType) {
      filters.relationshipType = String(req.query.relationshipType);
    }

    const events = await listCommercialEvents(active.id, filters);
    res.json(events);
  } catch (err) {
    console.error("[CommercialEvents] list error:", err);
    res.status(500).json({ message: "Failed to list commercial events." });
  }
});

router.post("/import", requirePermission(PERMISSIONS.CE_APPROVE), async (req, res) => {
  try {
    if(isProduction() || process.env.BUILDLITE_ENABLE_CE_IMPORT !== '1')return res.status(404).json({message:'Not found'});
    if (!isDbConfigured()) {
      return res.status(500).json({ message: "Database not configured" });
    }

    const active = await getActiveClient();
    if (!active) return res.status(404).json({ error: "No active client set" });

    const body = req.body || {};
    const result = await importCommercialEvents(active.id, {
      developmentId: body.developmentId,
      events: body.events,
    });

    if (!result.ok) {
      return res.status(result.status || 400).json({ message: result.message });
    }

    res.status(200).json(result.summary);
  } catch (err) {
    console.error("[CommercialEvents] import error:", err);
    res.status(500).json({ message: "Failed to import commercial events." });
  }
});

router.get("/:id", async (req, res) => {
  try {
    if (!isDbConfigured()) {
      return res.status(500).json({ message: "Database not configured" });
    }

    const active = await getActiveClient();
    if (!active) return res.status(404).json({ error: "No active client set" });

    const event = await findCommercialEventById(active.id, req.params.id);
    if (!event) {
      return res.status(404).json({ message: "Commercial event not found." });
    }

    res.json(event);
  } catch (err) {
    console.error("[CommercialEvents] get error:", err);
    res.status(500).json({ message: "Failed to load commercial event." });
  }
});

router.post("/", requirePermission(PERMISSIONS.CE_CREATE), async (req, res) => {
  try {
    if (!isDbConfigured()) {
      return res.status(500).json({ message: "Database not configured" });
    }

    const active = await getActiveClient();
    if (!active) return res.status(404).json({ error: "No active client set" });

    const body = req.body || {};
    const result = await createCommercialEvent(active.id, body, {
      ...actorFromAuth(req.buildliteAuth, PERMISSIONS.CE_CREATE),
      auth: req.buildliteAuth,
    });

    if (!result.ok) {
      return res.status(result.status || 400).json({ message: result.message, ...(result.code ? { code: result.code } : {}) });
    }

    res.status(result.status || 201).json(result.event);
  } catch (err) {
    console.error("[CommercialEvents] create error:", err);
    res.status(500).json({ message: "Failed to create commercial event." });
  }
});

router.put("/:id", requirePermission(PERMISSIONS.CE_EDIT), async (req, res) => {
  try {
    if (!isDbConfigured()) {
      return res.status(500).json({ message: "Database not configured" });
    }

    const active = await getActiveClient();
    if (!active) return res.status(404).json({ error: "No active client set" });

    const body = req.body || {};
    const result = await updateCommercialEventDraft(
      active.id,
      req.params.id,
      body,
      body.version,
      { ...actorFromAuth(req.buildliteAuth, PERMISSIONS.CE_EDIT), auth: req.buildliteAuth }
    );

    if (!result.ok) {
      const payload = { message: result.message };
      if (result.event) payload.event = result.event;
      if (result.code) payload.code = result.code;
      return res.status(result.status || 400).json(payload);
    }

    res.json(result.event);
  } catch (err) {
    console.error("[CommercialEvents] update error:", err);
    res.status(500).json({ message: "Failed to update commercial event." });
  }
});

router.post("/:id/submit", requirePermission(PERMISSIONS.CE_SUBMIT), async (req, res) => {
  try {
    if (!isDbConfigured()) return res.status(500).json({ message: "Database not configured" });
    const active = await getActiveClient();
    if (!active) return res.status(404).json({ error: "No active client set" });

    const result = await submitCommercialEvent(active.id, req.params.id, workflowBody(req), { auth: req.buildliteAuth });
    if (!result.ok) return res.status(result.status || 400).json({ message: result.message, ...(result.code ? { code: result.code } : {}) });
    res.json(result.event);
  } catch (err) {
    console.error("[CommercialEvents] submit error:", err);
    res.status(500).json({ message: "Failed to submit commercial event." });
  }
});

router.post("/:id/approve", requirePermission(PERMISSIONS.CE_APPROVE), async (req, res) => {
  try {
    if (!isDbConfigured()) return res.status(500).json({ message: "Database not configured" });
    const active = await getActiveClient();
    if (!active) return res.status(404).json({ error: "No active client set" });

    const result = await approveCommercialEvent(active.id, req.params.id, workflowBody(req), { auth: req.buildliteAuth });
    if (!result.ok) return res.status(result.status || 400).json({ message: result.message, ...(result.code ? { code: result.code } : {}) });
    res.json(result.event);
  } catch (err) {
    console.error("[CommercialEvents] approve error:", err);
    res.status(500).json({ message: "Failed to approve commercial event." });
  }
});

router.post("/:id/reject", requirePermission(PERMISSIONS.CE_APPROVE), async (req, res) => {
  try {
    if (!isDbConfigured()) return res.status(500).json({ message: "Database not configured" });
    const active = await getActiveClient();
    if (!active) return res.status(404).json({ error: "No active client set" });

    const result = await rejectCommercialEvent(active.id, req.params.id, workflowBody(req), { auth: req.buildliteAuth });
    if (!result.ok) return res.status(result.status || 400).json({ message: result.message });
    res.json(result.event);
  } catch (err) {
    console.error("[CommercialEvents] reject error:", err);
    res.status(500).json({ message: "Failed to reject commercial event." });
  }
});

router.post("/:id/close", requirePermission(PERMISSIONS.CE_CLOSE), async (req, res) => {
  try {
    if (!isDbConfigured()) return res.status(500).json({ message: "Database not configured" });
    const active = await getActiveClient();
    if (!active) return res.status(404).json({ error: "No active client set" });

    const result = await closeCommercialEvent(active.id, req.params.id, workflowBody(req), { auth: req.buildliteAuth });
    if (!result.ok) return res.status(result.status || 400).json({ message: result.message });
    res.json(result.event);
  } catch (err) {
    console.error("[CommercialEvents] close error:", err);
    res.status(500).json({ message: "Failed to close commercial event." });
  }
});

router.post("/:id/dismiss-potential-contra", requirePermission(PERMISSIONS.CE_RECOVERY_WRITE_OFF), async (req, res) => {
  try {
    if (!isDbConfigured()) return res.status(500).json({ message: "Database not configured" });
    const active = await getActiveClient();
    if (!active) return res.status(404).json({ error: "No active client set" });

    const result = await dismissPotentialContraCharge(
      active.id,
      req.params.id,
      workflowBody(req),
      { auth: req.buildliteAuth }
    );
    if (!result.ok) return res.status(result.status || 400).json({ message: result.message });
    res.json(result.event);
  } catch (err) {
    console.error("[CommercialEvents] dismiss potential contra error:", err);
    res.status(500).json({ message: "Failed to dismiss potential contra charge." });
  }
});

router.patch("/:id/expected-liability", requirePermission(PERMISSIONS.CE_EXPECTED_TREATMENT), async (req, res) => {
  try {
    if (!isDbConfigured()) {
      return res.status(500).json({ message: "Database not configured" });
    }

    const active = await getActiveClient();
    if (!active) return res.status(404).json({ error: "No active client set" });

    const body = req.body || {};
    const result = await updateCommercialEventExpectedLiability(active.id, req.params.id, body, {
      ...actorFromAuth(req.buildliteAuth, PERMISSIONS.CE_EXPECTED_TREATMENT),
      auth: req.buildliteAuth,
    });

    if (!result.ok) {
      const payload = { message: result.message };
      if (result.event) payload.event = result.event;
      if (result.code) payload.code = result.code;
      if (result.errors) payload.errors = result.errors;
      return res.status(result.status || 400).json(payload);
    }

    res.json(result.event);
  } catch (err) {
    console.error("[CommercialEvents] expected liability error:", err);
    res.status(500).json({ message: "Failed to update expected liability." });
  }
});

router.post("/:id/create-linked-recovery", requirePermission(PERMISSIONS.CE_EDIT), async (req, res) => {
  try {
    if (!isDbConfigured()) return res.status(500).json({ message: "Database not configured" });
    const active = await getActiveClient();
    if (!active) return res.status(404).json({ error: "No active client set" });

    const body = req.body || {};
    const result = await createLinkedRecoveryFromOrigin(active.id, req.params.id, {
      recoveryPackageId: body.recoveryPackageId || body.packageId || body.orderKey,
      recoveryPackageUuid: body.recoveryPackageUuid || body.packageUuid || null,
      actor: actorFromAuth(req.buildliteAuth, PERMISSIONS.CE_EDIT).actor,
      comment: body.comment || "",
      costCode: body.selectCostCode || body.costCode || null,
    }, { auth: req.buildliteAuth });

    if (!result.ok) {
      return res.status(result.status || 400).json({ message: result.message });
    }

    res.status(201).json({ origin: result.origin, recovery: result.recovery });
  } catch (err) {
    console.error("[CommercialEvents] linked recovery error:", err);
    res.status(500).json({ message: "Failed to create linked recovery." });
  }
});

module.exports = router;
