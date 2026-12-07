/**
 * PO-001 Slice 4 — mixed valuation methods inside the existing Order Matrix.
 *
 * One contractual package may value plot-related work through the plot-by-stage matrix
 * and non-plot work through measured items, within one cumulative certificate and, where
 * appropriate, within one cost code. Valuation method is independent of cost code.
 *
 * This extends the existing matrix and frozen-cell mechanism; it is not a second engine.
 * Every measured item becomes one or more ordinary valuation cells with a stable identity:
 *
 *   plot cell        plotKey = plot id            stageKey = stable stage id
 *   percent item     plotKey = "item:<item id>"   stageKey = "whole"
 *   quantity item    plotKey = "item:<item id>"   stageKey = "whole"
 *   item stage       plotKey = "item:<item id>"   stageKey = stable item-stage id
 *
 * Names and positions are display only. Legacy matrices (no valuationModel) are untouched:
 * stage labels remain their identity and nothing here is applied to them.
 *
 * Cost-code attribution is inherited from the package's frozen approved order lines
 * (package_order_lines, migration 076). A package with one order-line code needs no
 * selection at all. Otherwise a stage column, item or item stage names one of the order's
 * own codes; anything missing or ambiguous blocks only the affected cells.
 *
 * Rounding: every cell uses the certificate's frozen rounding version (current rule
 * cumulative_entitlement_v1, design addendum §15), exactly as for plot cells.
 */

const crypto = require("crypto");
const { roundMoney } = require("./paymentCertificateCalculations");
const { normaliseCostCodeKey } = require("./cvrCloseFormulas");

const MIXED_VALUATION_MODEL = 2;
const ITEM_PLOT_PREFIX = "item:";
const WHOLE_ITEM_STAGE = "whole";
const { CURRENT_ROUNDING_VERSION: VALUATION_ROUNDING_VERSION } = require("./paymentCertificateCalculations");
const ROW_KINDS = { plot: "plot", item: "item" };
const BASES = { plotStage: "plot_stage", percent: "percent", quantity: "quantity", itemStage: "item_stage" };
const ITEM_BASES = new Set(["percent", "quantity", "stages"]);
const MAX_ITEMS = 500;
const MAX_ITEM_STAGES = 100;
const MAX_ID_LENGTH = 120;
const MAX_UNIT_LENGTH = 20;
const MAX_QUANTITY = 1e9;
const MAX_RATE = 1e9;

function roundQuantity(value) {
  return Math.round((Number(value) + Number.EPSILON) * 1000) / 1000;
}

function isMixedMatrix(matrix) {
  return Number(matrix?.valuationModel) === MIXED_VALUATION_MODEL;
}

function itemPlotKey(itemId) {
  return `${ITEM_PLOT_PREFIX}${String(itemId).trim()}`;
}

function cleanId(value) {
  return String(value ?? "").trim();
}

function decimals(value) {
  const text = String(value);
  if (/e/i.test(text)) return 99;
  const dot = text.indexOf(".");
  return dot < 0 ? 0 : text.length - dot - 1;
}

function finite(value) {
  if (value === "" || value == null || typeof value === "boolean" || typeof value === "object") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function optionalCode(value, field, errors) {
  if (value == null || value === "") return "";
  if (typeof value === "object") {
    errors.push(`${field} must be a cost-code reference`);
    return "";
  }
  const text = String(value).trim();
  if (text.length > 200) errors.push(`${field} exceeds 200 characters`);
  return text;
}

function requireId(value, field, errors) {
  const id = cleanId(value);
  if (!id) errors.push(`${field} is required (a stable identity)`);
  else if (id.length > MAX_ID_LENGTH) errors.push(`${field} exceeds ${MAX_ID_LENGTH} characters`);
  return id;
}

function nonNegativeMoney(value, field, errors, maxAbs) {
  const n = finite(value);
  if (n == null || n < 0 || n > maxAbs) {
    errors.push(`${field} must be a finite amount of zero or more`);
    return 0;
  }
  return roundMoney(n);
}

/**
 * Validate and normalise the mixed-valuation extension of a plot-stage matrix body.
 * Returns null for a legacy body (no valuationModel), leaving legacy validation unchanged.
 */
function normalizeMixedExtension(body, { stages, plots, maxLabelLength, maxMoneyAbs }, errors) {
  if (body.valuationModel == null || body.valuationModel === "") return null;
  if (Number(body.valuationModel) !== MIXED_VALUATION_MODEL) {
    errors.push(`valuationModel must be ${MIXED_VALUATION_MODEL}`);
    return null;
  }

  const stageIds = Array.isArray(body.stageIds) ? body.stageIds.map((value, index) => requireId(value, `stageIds[${index}]`, errors)) : null;
  if (!stageIds || stageIds.length !== stages.length) {
    errors.push("stageIds must give one stable identity for every stage");
  } else if (new Set(stageIds).size !== stageIds.length) {
    errors.push("stageIds must be unique");
  }

  let stageCostCodes = stages.map(() => "");
  if (body.stageCostCodes != null) {
    if (!Array.isArray(body.stageCostCodes) || body.stageCostCodes.length !== stages.length) {
      errors.push("stageCostCodes must match stages length");
    } else {
      stageCostCodes = body.stageCostCodes.map((value, index) => optionalCode(value, `stageCostCodes[${index}]`, errors));
    }
  }

  for (const [index, plot] of plots.entries()) {
    if (String(plot.id).startsWith(ITEM_PLOT_PREFIX)) {
      errors.push(`plots[${index}].id must not begin with "${ITEM_PLOT_PREFIX}"`);
    }
  }

  const rawItems = body.items == null ? [] : body.items;
  if (!Array.isArray(rawItems)) {
    errors.push("items must be an array");
    return { valuationModel: MIXED_VALUATION_MODEL, stageIds: stageIds || [], stageCostCodes, items: [] };
  }
  if (rawItems.length > MAX_ITEMS) errors.push(`items cannot exceed ${MAX_ITEMS}`);
  if (!plots.length && !rawItems.length) errors.push("a mixed matrix must contain at least one plot or measured item");

  const seenItems = new Set();
  const items = rawItems.map((raw, index) => {
    const field = `items[${index}]`;
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      errors.push(`${field} must be an object`);
      return null;
    }
    const id = requireId(raw.id, `${field}.id`, errors);
    if (id && seenItems.has(id)) errors.push(`duplicate item identity "${id}"`);
    seenItems.add(id);
    const label = String(raw.label ?? "").trim();
    if (!label) errors.push(`${field}.label is required`);
    if (label.length > maxLabelLength) errors.push(`${field}.label exceeds ${maxLabelLength} characters`);
    const basis = String(raw.basis ?? "").trim();
    if (!ITEM_BASES.has(basis)) {
      errors.push(`${field}.basis must be percent, quantity or stages`);
      return null;
    }
    const costCode = optionalCode(raw.costCode, `${field}.costCode`, errors);
    if (basis === "percent") {
      return { id, label, basis, costCode, value: nonNegativeMoney(raw.value, `${field}.value`, errors, maxMoneyAbs) };
    }
    if (basis === "quantity") {
      const unit = String(raw.unit ?? "").trim();
      if (!unit || unit.length > MAX_UNIT_LENGTH) errors.push(`${field}.unit is required (up to ${MAX_UNIT_LENGTH} characters)`);
      const quantity = finite(raw.quantity);
      if (quantity == null || quantity <= 0 || quantity > MAX_QUANTITY || decimals(raw.quantity) > 3) {
        errors.push(`${field}.quantity must be a positive contract quantity with up to 3 decimal places`);
      }
      const rate = finite(raw.rate);
      if (rate == null || rate < 0 || rate > MAX_RATE || decimals(raw.rate) > 4) {
        errors.push(`${field}.rate must be an agreed rate of zero or more with up to 4 decimal places`);
      }
      const q = roundQuantity(quantity || 0);
      const r = Number(rate || 0);
      // The contract value is derived from the agreed rate; it is never typed separately.
      return { id, label, basis, costCode, unit, quantity: q, rate: r, value: roundMoney(q * r) };
    }
    const rawStages = Array.isArray(raw.stages) ? raw.stages : null;
    if (!rawStages || !rawStages.length || rawStages.length > MAX_ITEM_STAGES) {
      errors.push(`${field}.stages must contain between 1 and ${MAX_ITEM_STAGES} agreed work stages`);
      return { id, label, basis, costCode, stages: [] };
    }
    const seenStages = new Set();
    const itemStages = rawStages.map((stage, stageIndex) => {
      const stageField = `${field}.stages[${stageIndex}]`;
      const stageId = requireId(stage?.id, `${stageField}.id`, errors);
      if (stageId && seenStages.has(stageId)) errors.push(`duplicate stage identity "${stageId}" in item "${id}"`);
      seenStages.add(stageId);
      const stageLabel = String(stage?.label ?? "").trim();
      if (!stageLabel) errors.push(`${stageField}.label is required`);
      return {
        id: stageId,
        label: stageLabel,
        value: nonNegativeMoney(stage?.value, `${stageField}.value`, errors, maxMoneyAbs),
        costCode: optionalCode(stage?.costCode, `${stageField}.costCode`, errors),
      };
    });
    return { id, label, basis, costCode, stages: itemStages };
  }).filter(Boolean);

  return { valuationModel: MIXED_VALUATION_MODEL, stageIds: stageIds || [], stageCostCodes, items };
}

/**
 * Index a mixed matrix into valuation cells. Mirrors indexMatrixCells for plots, with the
 * stable stage id as the stage identity, then appends measured-item cells.
 */
function indexMixedMatrixCells(matrix) {
  const errors = [];
  const stages = Array.isArray(matrix?.stages) ? matrix.stages : [];
  const stageIds = Array.isArray(matrix?.stageIds) ? matrix.stageIds : [];
  const stageCostCodes = Array.isArray(matrix?.stageCostCodes) ? matrix.stageCostCodes : [];
  const plots = Array.isArray(matrix?.plots) ? matrix.plots : [];
  const items = Array.isArray(matrix?.items) ? matrix.items : [];

  if (!matrix || matrix.layout !== "plot-stage" || !isMixedMatrix(matrix)) {
    return { ok: false, errors: ["A mixed valuation matrix is required."], cells: [] };
  }
  if (!plots.length && !items.length) {
    return { ok: false, errors: ["Order matrix must contain plots or measured items."], cells: [] };
  }
  if (plots.length && (!stages.length || stageIds.length !== stages.length)) {
    return { ok: false, errors: ["Every plot stage requires a stable stage identity."], cells: [] };
  }

  const cells = [];
  const seenPlots = new Set();
  plots.forEach((plot, plotIndex) => {
    const plotKey = cleanId(plot?.id);
    if (!plotKey) {
      errors.push(`plots[${plotIndex}].id is required for certificate cell identity.`);
      return;
    }
    if (seenPlots.has(plotKey)) {
      errors.push(`Duplicate plot identity "${plotKey}" is not allowed for certificates.`);
      return;
    }
    seenPlots.add(plotKey);
    const plotLabel = String(plot?.label || "").trim() || plotKey;
    const values = Array.isArray(plot.values) ? plot.values : [];
    stages.forEach((label, stageIndex) => {
      const stageId = cleanId(stageIds[stageIndex]);
      const contractValue = Number(values[stageIndex]);
      cells.push({
        cellId: `${encodeURIComponent(plotKey)}::${encodeURIComponent(stageId)}`,
        plotKey,
        plotLabel,
        houseType: plot.houseType || plot.house_type || null,
        stageKey: stageId,
        stageId,
        stageLabel: String(label).trim(),
        rowKind: ROW_KINDS.plot,
        basis: BASES.plotStage,
        declaredCostCode: String(stageCostCodes[stageIndex] || "").trim(),
        contractValue: Number.isFinite(contractValue) ? contractValue : 0,
      });
    });
  });

  const seenItems = new Set();
  for (const item of items) {
    const itemId = cleanId(item?.id);
    if (!itemId || seenItems.has(itemId)) {
      errors.push(`Measured item identity "${itemId}" is missing or duplicated.`);
      continue;
    }
    seenItems.add(itemId);
    const plotKey = itemPlotKey(itemId);
    const common = {
      plotKey,
      plotLabel: String(item.label || "").trim() || itemId,
      houseType: null,
      rowKind: ROW_KINDS.item,
      itemId,
    };
    if (item.basis === "stages") {
      for (const stage of item.stages || []) {
        const stageId = cleanId(stage?.id);
        cells.push({
          ...common,
          cellId: `${encodeURIComponent(plotKey)}::${encodeURIComponent(stageId)}`,
          stageKey: stageId,
          itemStageId: stageId,
          stageLabel: String(stage?.label || "").trim() || stageId,
          basis: BASES.itemStage,
          declaredCostCode: String(stage?.costCode || item.costCode || "").trim(),
          contractValue: Number(stage?.value) || 0,
        });
      }
      continue;
    }
    const quantity = item.basis === "quantity";
    cells.push({
      ...common,
      cellId: `${encodeURIComponent(plotKey)}::${WHOLE_ITEM_STAGE}`,
      stageKey: WHOLE_ITEM_STAGE,
      stageLabel: quantity ? `Measured (${item.unit})` : "% complete",
      basis: quantity ? BASES.quantity : BASES.percent,
      declaredCostCode: String(item.costCode || "").trim(),
      contractValue: Number(item.value) || 0,
      ...(quantity ? { unit: item.unit, contractQuantity: roundQuantity(item.quantity), rate: Number(item.rate) } : {}),
    });
  }

  if (errors.length) return { ok: false, errors, cells: [] };
  return { ok: true, errors: [], cells };
}

/** Cumulative measured quantity from signed locked history (never below zero). */
function sumPreviousQuantity(movements = []) {
  let cumulative = 0;
  for (const raw of movements) {
    const n = Number(raw);
    if (Number.isFinite(n) && n !== 0) cumulative = roundQuantity(Math.max(0, cumulative + n));
  }
  return cumulative;
}

/**
 * Quantity × frozen rate. The QS states cumulative measured quantity; the movement is the
 * difference from the previously certified cumulative and its value is rounded
 * independently (cell_movement_v1), like every other cell.
 */
function calculateQuantityCellValues({ previousQuantity, thisCertificateQuantity, contractQuantity, rate, contractValue }) {
  const previous = roundQuantity(previousQuantity || 0);
  const movement = roundQuantity(thisCertificateQuantity || 0);
  const cumulative = roundQuantity(previous + movement);
  const agreedRate = Number(rate) || 0;
  const certifiedToDateValue = roundMoney(cumulative * agreedRate);
  return {
    previousQuantity: previous,
    thisCertificateQuantity: movement,
    cumulativeQuantity: cumulative,
    contractQuantity: roundQuantity(contractQuantity || 0),
    rate: agreedRate,
    previousValue: roundMoney(previous * agreedRate),
    thisCertificateValue: roundMoney(movement * agreedRate),
    certifiedToDateValue,
    remainingValue: roundMoney(Math.max(0, roundMoney(contractValue) - certifiedToDateValue)),
  };
}

function validateQuantityMovement({ previousQuantity, thisCertificateQuantity, contractQuantity, unit }) {
  const errors = [];
  const cumulative = roundQuantity(Number(previousQuantity || 0) + Number(thisCertificateQuantity || 0));
  if (cumulative < -0.0005) errors.push("Measured quantity cannot be reduced below zero cumulative.");
  if (cumulative > Number(contractQuantity || 0) + 0.0005) {
    errors.push(`Cumulative measured quantity cannot exceed the contract quantity of ${roundQuantity(contractQuantity)} ${unit || ""}`.trim()
      + ". Additional measured work must be instructed through the Variation Account.");
  }
  return { errors, valid: !errors.length };
}

// ---------------------------------------------------------------- certified history

/**
 * Certified cumulative position per stable cell identity, from Locked frozen snapshots in
 * certificate order. Used to protect identities and frozen contractual terms that already
 * carry certified history.
 */
function certifiedIdentityPositions(lockedCertificates = []) {
  const { sumPreviousApprovedProgress } = require("./paymentCertificateCalculations");
  const ordered = [...lockedCertificates].sort((a, b) => Number(a.certificateNumber) - Number(b.certificateNumber));
  const history = new Map();
  for (const certificate of ordered) {
    for (const cell of certificate.valuationSnapshot?.cells || []) {
      const plot = cleanId(cell.plotId || cell.plotKey);
      const stage = String(cell.stageKey || "").trim().normalize("NFC");
      if (!plot || !stage) continue;
      const id = `${encodeURIComponent(plot)}::${encodeURIComponent(stage)}`;
      const entry = history.get(id) || {
        pcts: [], quantities: [], basis: cell.basis || null, rate: cell.rate ?? null, unit: cell.unit ?? null,
        label: `${cell.plotLabel || plot} / ${cell.stageLabel || stage}`, everCertified: false, code: null,
      };
      if (cell.basis === BASES.quantity) entry.quantities.push(cell.thisCertificateQuantity);
      else entry.pcts.push(cell.thisCertificatePct);
      // PO-001 Slice 4 (P1-3): any certified movement or value is permanent history, even
      // when later corrected to zero. The canonical code it was certified against is kept.
      const moved = Number(cell.thisCertificatePct || 0) !== 0 || Number(cell.thisCertificateQuantity || 0) !== 0
        || Math.round(Number(cell.thisCertificateValue || 0) * 100) !== 0;
      if (moved) {
        entry.everCertified = true;
        if (cell.costCodeKey || cell.costCodeId) {
          entry.code = { costCodeId: cell.costCodeId ?? null, costCodeKey: cell.costCodeKey ?? null, costCodeSnapshot: cell.costCodeSnapshot ?? cell.costCodeKey ?? null };
        }
      }
      history.set(id, entry);
    }
  }
  const positions = new Map();
  for (const [id, entry] of history) {
    positions.set(id, {
      basis: entry.basis, rate: entry.rate, unit: entry.unit, label: entry.label,
      cumulativePct: sumPreviousApprovedProgress(entry.pcts),
      cumulativeQuantity: sumPreviousQuantity(entry.quantities),
      everCertified: entry.everCertified,
      costCodeId: entry.code?.costCodeId ?? null,
      costCodeKey: entry.code?.costCodeKey ?? null,
      costCodeSnapshot: entry.code?.costCodeSnapshot ?? null,
    });
  }
  return positions;
}

/** Canonical cost-code identity: the Cost Code Master id when both sides carry one, else the normalised code. */
function sameCanonicalCode(a, b) {
  if (a?.costCodeId != null && b?.costCodeId != null) return String(a.costCodeId) === String(b.costCodeId);
  const left = normaliseCostCodeKey(a?.costCodeKey);
  const right = normaliseCostCodeKey(b?.costCodeKey);
  return Boolean(left) && left === right;
}

function attributionConflictMessage(cell) {
  const { certifiedCostCode, currentCostCode } = cell.attributionConflict || {};
  return `${cell.plotLabel} / ${cell.stageLabel}: this work was certified against cost code ${certifiedCostCode}`
    + `${currentCostCode ? ` and cannot be attributed to ${currentCostCode}` : " and must keep that cost code"}.`
    + ` Certified work cannot be reallocated between cost codes; restore cost code ${certifiedCostCode} for this work.`;
}

/**
 * Matrix edits may rename, reorder and revise, but never sever or re-price certified
 * history: an identity with certified progress must remain, keep its valuation basis and,
 * for quantity × rate, its frozen rate and unit, with a contract quantity no lower than
 * the quantity already certified. Scope beyond the order goes through the Variation Account.
 *
 * PO-001 Slice 4 (P1-3): an identity with any certified history (even if since corrected
 * to zero) keeps the canonical cost code it was certified against, whether that code was
 * declared on the matrix or inherited from the order lines. Renaming and reordering are
 * unaffected. A governed reallocation between cost codes is outside this slice.
 */
function protectCertifiedHistory({ existing, next, lockedCertificates, contractLines = null }) {
  const errors = [];
  if (!lockedCertificates.length) return errors;
  if (Boolean(isMixedMatrix(existing)) !== Boolean(isMixedMatrix(next))) {
    errors.push("The valuation identity scheme of a matrix with certified history cannot be changed.");
    return errors;
  }
  const positions = certifiedIdentityPositions(lockedCertificates);
  if (contractLines) {
    const { indexMatrixCells } = require("./paymentCertificateCellIdentity");
    const indexed = isMixedMatrix(next) ? indexMixedMatrixCells(next) : indexMatrixCells(next);
    const attributed = new Map(attributeCells(indexed.cells || [], orderLineCodes(contractLines)).map((cell) => [cell.cellId, cell]));
    for (const [id, position] of positions) {
      if (!position.everCertified || !position.costCodeKey) continue;
      const cell = attributed.get(id);
      if (!cell || sameCanonicalCode(position, cell)) continue;
      errors.push(attributionConflictMessage({
        ...cell,
        attributionConflict: {
          certifiedCostCode: position.costCodeSnapshot || position.costCodeKey,
          currentCostCode: cell.costCodeSnapshot || cell.declaredCostCode || null,
        },
      }));
    }
  }
  if (!isMixedMatrix(next)) return errors;
  const indexed = indexMixedMatrixCells(next);
  const cells = new Map((indexed.cells || []).map((cell) => [cell.cellId, cell]));
  for (const [id, position] of positions) {
    const certified = position.basis === BASES.quantity ? position.cumulativeQuantity : position.cumulativePct;
    if (!certified) continue;
    const cell = cells.get(id);
    if (!cell) {
      errors.push(`${position.label} has certified progress and cannot be removed.`);
      continue;
    }
    if (position.basis && cell.basis !== position.basis) {
      errors.push(`${position.label} has certified progress; its valuation method cannot be changed.`);
      continue;
    }
    if (cell.basis === BASES.quantity) {
      if (Number(cell.rate) !== Number(position.rate) || String(cell.unit) !== String(position.unit)) {
        errors.push(`${position.label} has certified quantities; its agreed rate and unit are frozen. Use the Variation Account for changed rates.`);
      } else if (cell.contractQuantity + 0.0005 < position.cumulativeQuantity) {
        errors.push(`${position.label}: contract quantity cannot be reduced below the ${position.cumulativeQuantity} ${cell.unit} already certified.`);
      }
    }
  }
  return errors;
}

// ---------------------------------------------------------------- attribution

/** Order-line codes of a contractual package, from its frozen financial lines. */
function orderLineCodes(contractLines = []) {
  const codes = new Map();
  for (const line of contractLines) {
    if (line.lineKind && line.lineKind !== "financial") continue;
    const key = String(line.costCodeKey || "").trim().toLowerCase();
    if (!key) continue;
    const entry = codes.get(key) || {
      costCodeId: line.costCodeId, costCodeKey: key, costCodeSnapshot: line.costCode || line.costCodeSnapshot || key, orderPence: 0, descriptions: [],
    };
    entry.orderPence += Math.round(Number(line.netValue || 0) * 100);
    const description = String(line.description || "").trim();
    if (description && !entry.descriptions.includes(description)) entry.descriptions.push(description);
    codes.set(key, entry);
  }
  return codes;
}

/**
 * Attach the inherited code to each cell, or an attribution issue. Never guesses: a
 * package with several codes requires each column/item to name one of the order's codes.
 */
function attributeCells(cells, codes) {
  return cells.map((cell) => {
    const declared = normaliseCostCodeKey(cell.declaredCostCode);
    let code = null;
    let issue = null;
    if (declared) {
      code = codes.get(declared) || null;
      if (!code) issue = "code-not-on-order";
    } else if (codes.size === 1) {
      code = [...codes.values()][0];
    } else {
      issue = codes.size ? "ambiguous" : "no-order-lines";
    }
    const { declaredCostCode, ...rest } = cell;
    return code
      ? { ...rest, costCodeId: code.costCodeId, costCodeKey: code.costCodeKey, costCodeSnapshot: code.costCodeSnapshot }
      : { ...rest, costCodeId: null, costCodeKey: null, costCodeSnapshot: null, attributionIssue: issue, declaredCostCode: declaredCostCode || null };
  });
}

function attributionMessage(cell) {
  if (cell.attributionIssue === "code-not-on-order") {
    return `${cell.plotLabel} / ${cell.stageLabel}: cost code "${cell.declaredCostCode}" is not on the approved order, so this work cannot be certified.`;
  }
  if (cell.attributionIssue === "no-order-lines") {
    return `${cell.plotLabel} / ${cell.stageLabel}: the package has no approved priced order lines, so this work cannot be certified.`;
  }
  return `${cell.plotLabel} / ${cell.stageLabel}: choose which of the order's cost codes this work belongs to before certifying it.`;
}

// ---------------------------------------------------------------- reconciliation

/** Fingerprint of the frozen financial order-line set the matrix is reconciled against. */
function orderLineFingerprint(contractLines = []) {
  const canonical = contractLines
    .filter((line) => !line.lineKind || line.lineKind === "financial")
    .map((line) => [String(line.poNumber || ""), Number(line.lineNumber), String(line.costCodeId || ""), Math.round(Number(line.netValue || 0) * 100)])
    .sort((a, b) => (a[0] === b[0] ? a[1] - b[1] : a[0] < b[0] ? -1 : 1));
  return crypto.createHash("sha256").update(JSON.stringify(canonical)).digest("hex");
}

function acceptanceMatches(acceptance, { matrixId, matrixVersion, fingerprint, costCodeId, variancePence }) {
  return String(acceptance.matrixId) === String(matrixId)
    && Number(acceptance.matrixVersion) === Number(matrixVersion)
    && acceptance.orderLineFingerprint === fingerprint
    && String(acceptance.costCodeId) === String(costCodeId)
    && Math.round(Number(acceptance.variance) * 100) === variancePence;
}

/**
 * Reconcile matrix contract value to frozen order lines per cost code and in total. A
 * zero total never hides code-level offsets: every code must be zero or carry a current
 * acceptance. Acceptance is reported, never applied to commitment, budget or forecast.
 */
function reconcileMatrix({ cells, contractLines, matrixId, matrixVersion, acceptances = [] }) {
  const codes = orderLineCodes(contractLines);
  const attributed = attributeCells(cells, codes);
  const fingerprint = orderLineFingerprint(contractLines);
  const matrixPence = new Map();
  const unattributed = [];
  for (const cell of attributed) {
    const value = Math.round(Number(cell.contractValue || 0) * 100);
    if (!cell.costCodeKey) {
      unattributed.push({ cellId: cell.cellId, plotLabel: cell.plotLabel, stageLabel: cell.stageLabel, contractValue: value / 100, issue: cell.attributionIssue, declaredCostCode: cell.declaredCostCode });
      continue;
    }
    matrixPence.set(cell.costCodeKey, (matrixPence.get(cell.costCodeKey) || 0) + value);
  }
  const rows = [...codes.values()]
    .sort((a, b) => a.costCodeKey.localeCompare(b.costCodeKey, "en", { numeric: true }))
    .map((code) => {
      const m = matrixPence.get(code.costCodeKey) || 0;
      const variancePence = m - code.orderPence;
      const acceptance = variancePence === 0 ? null : acceptances
        .filter((item) => acceptanceMatches(item, { matrixId, matrixVersion, fingerprint, costCodeId: code.costCodeId, variancePence }))
        .sort((a, b) => String(b.acceptedAt).localeCompare(String(a.acceptedAt)))[0] || null;
      const lapsed = variancePence !== 0 && !acceptance
        && acceptances.some((item) => String(item.costCodeId) === String(code.costCodeId));
      return {
        costCodeId: code.costCodeId,
        costCodeKey: code.costCodeKey,
        costCodeSnapshot: code.costCodeSnapshot,
        // S0019 UAT: approved order wording, so remaining scope is adopted without re-keying.
        description: (code.descriptions || []).join("; "),
        matrixValue: m / 100,
        orderValue: code.orderPence / 100,
        variance: variancePence / 100,
        status: variancePence === 0 ? "reconciled" : acceptance ? "accepted" : "variance",
        acceptance: acceptance ? {
          reason: acceptance.reason, acceptedBy: acceptance.acceptedBy || null, acceptedAt: acceptance.acceptedAt,
        } : null,
        previousAcceptanceLapsed: lapsed,
      };
    });
  const totalMatrix = [...matrixPence.values()].reduce((a, b) => a + b, 0) + unattributed.reduce((a, c) => a + Math.round(c.contractValue * 100), 0);
  const totalOrder = [...codes.values()].reduce((a, c) => a + c.orderPence, 0);
  return {
    matrixId: matrixId || null,
    matrixVersion: matrixVersion ?? null,
    orderLineFingerprint: fingerprint,
    codes: rows,
    unattributed,
    totals: { matrixValue: totalMatrix / 100, orderValue: totalOrder / 100, variance: (totalMatrix - totalOrder) / 100 },
    ready: !unattributed.length && rows.every((row) => row.status !== "variance"),
  };
}

module.exports = {
  MIXED_VALUATION_MODEL,
  ITEM_PLOT_PREFIX,
  WHOLE_ITEM_STAGE,
  VALUATION_ROUNDING_VERSION,
  ROW_KINDS,
  BASES,
  roundQuantity,
  isMixedMatrix,
  itemPlotKey,
  normalizeMixedExtension,
  indexMixedMatrixCells,
  sumPreviousQuantity,
  certifiedIdentityPositions,
  protectCertifiedHistory,
  sameCanonicalCode,
  attributionConflictMessage,
  calculateQuantityCellValues,
  validateQuantityMovement,
  orderLineCodes,
  attributeCells,
  attributionMessage,
  orderLineFingerprint,
  reconcileMatrix,
};
