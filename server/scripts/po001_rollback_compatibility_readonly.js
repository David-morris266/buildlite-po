// PO-001 S25 capability-aware rollback inventory (report only; never writes).
// Usage (approved environments only): node scripts/po001_rollback_compatibility_readonly.js <expected-database-name> [tenant-uuid]
// Runs inside a READ ONLY transaction with a statement timeout and refuses an unexpected database.
// Prints counts of persisted PO-001 capabilities and whether rollback to the deployed baseline
// (068a935) is still supported. No credentials, personal data or commercial values are printed.
const { pool } = require('../db');
const { assessRollbackCompatibility } = require('../services/po001RollbackCompatibility');

async function main() {
  const [expectedDatabase, clientId] = process.argv.slice(2);
  if (!expectedDatabase || (clientId && !/^[0-9a-f-]{36}$/i.test(clientId))) throw new Error('Usage: <expected-database-name> [tenant-uuid]');
  const db = await pool.connect();
  try {
    await db.query('BEGIN READ ONLY');
    await db.query("SET LOCAL statement_timeout = '30000'");
    const identity = (await db.query("SELECT current_database() AS database, current_setting('transaction_read_only') AS read_only")).rows[0];
    if (identity.database !== expectedDatabase || identity.read_only !== 'on') throw new Error('Refusing: unexpected database or transaction is not read-only.');
    const report = await assessRollbackCompatibility(db, { clientId: clientId || null });
    console.log(JSON.stringify({ database: identity.database, readOnly: true, ...report }, null, 2));
  } finally {
    await db.query('ROLLBACK').catch(() => {});
    db.release();
    await pool.end();
  }
}

main().catch((error) => { console.error('STOP: read-only rollback inventory failed:', error.message); process.exitCode = 1; });
