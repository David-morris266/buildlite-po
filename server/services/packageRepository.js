/**
 * BL-027B.1 — Package Postgres access layer.
 */

const { pool, query } = require("../db");
const { rowToDocument } = require("./packageMapper");
const { buildContractAuthority, listContractEventFacts, listVariationOrderAuthorityFacts } = require("./variationOrderAuthority");
const { isApprovedPo, getPoCommittedNet } = require("./purchaseOrderAuthority");
const { resolveForPackage } = require("./subcontractTermsRepository");

async function runQuery(dbClient, text, params) {
  if (dbClient) {
    return dbClient.query(text, params);
  }
  return query(text, params);
}

async function loadPoNumbersForPackages(clientId, packageIds = []) {
  if (!packageIds.length) return new Map();

  const { rows } = await query(
    `
      SELECT package_id, po_number
      FROM package_purchase_orders
      WHERE client_id = $1
        AND package_id = ANY($2::uuid[])
      ORDER BY po_number ASC
    `,
    [clientId, packageIds]
  );

  const map = new Map();
  for (const row of rows) {
    const list = map.get(row.package_id) || [];
    list.push(row.po_number);
    map.set(row.package_id, list);
  }
  return map;
}

async function loadOriginalOrderValues(clientId, packageIds = []) {
  if (!packageIds.length) return new Map();
  const { rows } = await query(
    `SELECT ppo.package_id, po.po_number, po.payload
       FROM package_purchase_orders ppo
       JOIN purchase_orders po ON po.client_id=ppo.client_id AND po.po_number=ppo.po_number
      WHERE ppo.client_id=$1 AND ppo.package_id=ANY($2::uuid[])`,
    [clientId, packageIds]
  );
  const totals = new Map();
  for (const row of rows) {
    const po = row.payload && typeof row.payload === "object" ? { ...row.payload } : {};
    if (!po.poNumber) po.poNumber = row.po_number;
    if (!isApprovedPo(po)) continue;
    totals.set(row.package_id, (totals.get(row.package_id) || 0) + getPoCommittedNet(po));
  }
  return totals;
}

async function enrichContractAuthority(clientId, documents, { developmentId = null } = {}) {
  if (!documents.length) return documents;
  const context={developmentId,packageIds:documents.map(item=>item.id)};
  let events,forecastEvidenceUnavailable=false;
  try{events=await listContractEventFacts({query},clientId,{...context,includeForecastEvidence:true});}
  catch(error){
    if(require('./packageCommercialPosition').isAccessFailure(error))throw error;
    // Preserve the existing primary contract-authority read and its failure semantics.
    // Optional forecast metadata must not make that established read unavailable.
    events=await listContractEventFacts({query},clientId,context);forecastEvidenceUnavailable=true;
  }
  const vos = await listVariationOrderAuthorityFacts({ query }, clientId, {
    developmentId,
    packageIds: documents.map((item) => item.id),
  });
  const originalOrders = await loadOriginalOrderValues(clientId, documents.map((item) => item.id));
  const contracts=new Map(documents.map(document=>[document.id,buildContractAuthority({
    originalOrderValue:originalOrders.get(document.id)||0,
    events:events.filter(event=>event.packageUuid===document.id||event.packageId===document.orderKey),
    variationOrders:vos.filter(vo=>vo.packageId===document.id),
  })]));
  const projection=require('./packageCommercialPosition');
  const positions=forecastEvidenceUnavailable?new Map(documents.map(d=>[d.id,projection.unavailableScopePosition(contracts.get(d.id))])):await projection.loadScopePositions({query},clientId,documents,contracts,{preloadedEvents:events});
  return Promise.all(documents.map(async document=>({...document,
    governingTerms:await resolveForPackage(clientId,document.id),
    currentContractProvenance:contracts.get(document.id),commercialPosition:positions.get(document.id),
  })));
}

async function listPackagesForDevelopment(clientId, developmentId) {
  const { rows } = await query(
    `
      SELECT *
      FROM packages
      WHERE client_id = $1
        AND development_id = $2
      ORDER BY supplier_label ASC NULLS LAST, order_key ASC
    `,
    [clientId, developmentId]
  );

  const poMap = await loadPoNumbersForPackages(
    clientId,
    rows.map((row) => row.id)
  );

  return enrichContractAuthority(clientId, rows.map((row) => rowToDocument(row, poMap.get(row.id) || [])), { developmentId });
}

async function findPackageRowById(clientId, packageId) {
  const { rows } = await query(
    `
      SELECT *
      FROM packages
      WHERE id = $1 AND client_id = $2
      LIMIT 1
    `,
    [packageId, clientId]
  );
  return rows[0] || null;
}

async function findPackageById(clientId, packageId) {
  const row = await findPackageRowById(clientId, packageId);
  if (!row) return null;

  const poMap = await loadPoNumbersForPackages(clientId, [row.id]);
  return (await enrichContractAuthority(clientId, [rowToDocument(row, poMap.get(row.id) || [])]))[0];
}

async function findPackageByOrderKey(clientId, orderKey) {
  const { rows } = await query(
    `
      SELECT *
      FROM packages
      WHERE client_id = $1
        AND order_key = $2
      LIMIT 1
    `,
    [clientId, orderKey]
  );
  if (!rows[0]) return null;

  const poMap = await loadPoNumbersForPackages(clientId, [rows[0].id]);
  return (await enrichContractAuthority(clientId, [rowToDocument(rows[0], poMap.get(rows[0].id) || [])]))[0];
}

async function developmentExistsForClient(clientId, developmentId) {
  const { rows } = await query(
    `
      SELECT id
      FROM developments
      WHERE client_id = $1 AND id = $2
      LIMIT 1
    `,
    [clientId, developmentId]
  );
  return rows.length > 0;
}

async function findDevelopmentRowForPo(clientId, developmentId, dbClient = null) {
  const { rows } = await runQuery(
    dbClient,
    `
      SELECT id, job_number, development_name
      FROM developments
      WHERE client_id = $1 AND id = $2
      LIMIT 1
    `,
    [clientId, developmentId]
  );
  return rows[0] || null;
}

async function findDevelopmentByJobNumber(clientId, jobNumber, dbClient = null) {
  if (!jobNumber) return null;
  const { rows } = await runQuery(
    dbClient,
    `
      SELECT id, job_number, development_name
      FROM developments
      WHERE client_id = $1 AND lower(job_number) = lower($2)
      LIMIT 1
    `,
    [clientId, jobNumber]
  );
  return rows[0] || null;
}

async function upsertPackageWithMembership(client, group, { actor = null, dbClient = null } = {}) {
  const clientId = client.id;
  const ownsTransaction = !dbClient;
  const db = dbClient || (await pool.connect());

  try {
    if (ownsTransaction) await db.query("BEGIN");

    const existingLookup = await db.query(
      `
        SELECT id, identity_basis
        FROM packages
        WHERE client_id = $1 AND order_key = $2
        LIMIT 1
      `,
      [clientId, group.orderKey]
    );
    const existed = existingLookup.rows.length > 0;
    // PO-001 Slice 3: contractual packages are written only by PO approval and their
    // membership is permanent. Legacy rematerialisation never touches them.
    if (existingLookup.rows[0]?.identity_basis === "contract") {
      const error = new Error("Contractual packages are never rematerialised from cost-code grouping.");
      error.status = 409;
      throw error;
    }

    const upsert = await db.query(
      `
        INSERT INTO packages (
          client_id,
          development_id,
          supplier_id,
          cost_code,
          order_key,
          supplier_label,
          development_number,
          development_name,
          payload,
          version,
          materialised_at,
          created_by,
          updated_by
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, 1, NOW(), $10, $11)
        ON CONFLICT (client_id, order_key)
        DO UPDATE SET
          supplier_label = EXCLUDED.supplier_label,
          development_number = EXCLUDED.development_number,
          development_name = EXCLUDED.development_name,
          materialised_at = NOW(),
          updated_at = NOW(),
          updated_by = EXCLUDED.updated_by
        RETURNING *
      `,
      [
        clientId,
        group.developmentId,
        group.supplierId,
        group.costCode,
        group.orderKey,
        group.supplierLabel || null,
        group.developmentNumber || null,
        group.developmentName || null,
        JSON.stringify(group.payload || {}),
        actor,
        actor,
      ]
    );

    const packageRow = upsert.rows[0];
    const created = !existed;

    await db.query(
      `
        DELETE FROM package_purchase_orders
        WHERE package_id = $1 AND client_id = $2
      `,
      [packageRow.id, clientId]
    );

    for (const poNumber of group.poNumbers) {
      await db.query(
        `
          INSERT INTO package_purchase_orders (package_id, client_id, po_number)
          VALUES ($1, $2, $3)
          ON CONFLICT (package_id, po_number) DO NOTHING
        `,
        [packageRow.id, clientId, poNumber]
      );
    }

    if (ownsTransaction) await db.query("COMMIT");

    return {
      ok: true,
      created,
      package: rowToDocument(packageRow, group.poNumbers),
    };
  } catch (err) {
    if (ownsTransaction) await db.query("ROLLBACK");
    throw err;
  } finally {
    if (ownsTransaction) db.release();
  }
}

module.exports = {
  listPackagesForDevelopment,
  findPackageById,
  findPackageByOrderKey,
  developmentExistsForClient,
  findDevelopmentRowForPo,
  findDevelopmentByJobNumber,
  upsertPackageWithMembership,
};
