// PO-001 read-only historical attribution diagnostic (report only; never redistributes).
// Usage (approved environments only): node scripts/po001_attribution_diagnostic_readonly.js <tenant-uuid> <expected-database-name>
// Runs inside a READ ONLY transaction with a statement timeout and refuses an unexpected database.
// Prints tenant-scoped findings as JSON; no credentials or personal data.
const { pool } = require('../db');
const { runAttributionDiagnostic } = require('../services/po001AttributionDiagnostic');

async function main() {
  const [clientId, expectedDatabase] = process.argv.slice(2);
  if (!/^[0-9a-f-]{36}$/i.test(clientId || '') || !expectedDatabase) throw new Error('Usage: <tenant-uuid> <expected-database-name>');
  const db = await pool.connect();
  try {
    await db.query('BEGIN READ ONLY');
    await db.query("SET LOCAL statement_timeout = '30000'");
    const identity = (await db.query("SELECT current_database() AS database, current_setting('transaction_read_only') AS read_only")).rows[0];
    if (identity.database !== expectedDatabase || identity.read_only !== 'on') throw new Error('Refusing: unexpected database or transaction is not read-only.');
    const report = await runAttributionDiagnostic(db, { clientId });
    console.log(JSON.stringify({ database: identity.database, readOnly: true, ...report }, null, 2));
  } finally {
    await db.query('ROLLBACK').catch(() => {});
    db.release();
    await pool.end();
  }
}

main().catch((error) => { console.error('STOP: read-only diagnostic failed:', error.message); process.exitCode = 1; });
