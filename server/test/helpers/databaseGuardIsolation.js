'use strict';

// Test-only isolation for suites that bootstrap legacy schema or must remove protected fixtures.
//
// 1. applyLegacyMigrationIfAbsent: an early migration is applied only to a database that has none of
//    its tables. Re-running it on a migrated database would replace newer guard functions (for example
//    the migration 043 and 078 variation safeguards) with their original bodies.
// 2. snapshotDatabaseGuards / restoreDatabaseGuards: record every user trigger's enabled state and every
//    public function body before a suite, then restore and verify them afterwards, whether or not the
//    suite passed. Production guard definitions are never changed here.
// 3. withTriggersDisabled: fixture removal from append-only tables runs in one transaction; the trigger
//    disablement is transactional, so it is reverted by COMMIT's re-enable or by ROLLBACK on failure.

const fs = require('node:fs');
const path = require('node:path');

const migrationSql = (name) => fs.readFileSync(path.join(__dirname, '..', '..', 'migrations', name), 'utf8');

async function applyLegacyMigrationIfAbsent(pool, name) {
  const sql = migrationSql(name);
  const tables = [...new Set([...sql.matchAll(/CREATE TABLE IF NOT EXISTS\s+([a-z_][a-z0-9_]*)/gi)].map((m) => m[1].toLowerCase()))];
  if (!tables.length) throw new Error(`${name} creates no table; it cannot be applied conditionally.`);
  const present = (await pool.query("SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_name = ANY($1::text[])", [tables])).rows.length;
  if (present === tables.length) return false;
  if (present > 0) throw new Error(`${name} is partially present (${present}/${tables.length} tables). Migrate the test database instead of re-applying it.`);
  await pool.query(sql);
  return true;
}

// Applies a suite's legacy bootstrap list. A migration that creates tables is applied only when they are
// absent (applyLegacyMigrationIfAbsent). A migration that creates no table (an idempotent alteration such as
// 021, 024, 037 or 062) is applied as before, but only when no later migration redefines a function it
// defines; otherwise re-applying it would replace a newer guard function and it is refused.
async function applyLegacyMigrations(pool, names) {
  const all = fs.readdirSync(path.join(__dirname, '..', '..', 'migrations')).filter((file) => /^\d{3}_.*\.sql$/.test(file)).sort();
  for (const name of names) {
    const sql = migrationSql(name);
    if (/CREATE TABLE IF NOT EXISTS/i.test(sql)) { await applyLegacyMigrationIfAbsent(pool, name); continue; }
    const functions = [...new Set([...sql.matchAll(/CREATE OR REPLACE FUNCTION\s+([a-z_][a-z0-9_]*)/gi)].map((m) => m[1].toLowerCase()))];
    const superseded = functions.filter((fn) => all.some((file) => file > name && new RegExp(`FUNCTION\\s+${fn}\\b`, 'i').test(migrationSql(file))));
    if (superseded.length) throw new Error(`${name} would replace newer definitions of ${superseded.join(', ')}; migrate the test database instead.`);
    await pool.query(sql);
  }
}

async function snapshotDatabaseGuards(pool) {
  const triggers = (await pool.query(`SELECT c.relname AS table_name, t.tgname AS trigger_name, t.tgenabled AS enabled
    FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE NOT t.tgisinternal AND n.nspname='public'`)).rows;
  const functions = (await pool.query(`SELECT p.oid::regprocedure::text AS signature, pg_get_functiondef(p.oid) AS definition
    FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='public' AND p.prokind='f' AND p.prolang=(SELECT oid FROM pg_language WHERE lanname='plpgsql')`)).rows;
  return { triggers, functions };
}

function guardDifferences(before, after) {
  const differences = [];
  const afterTriggers = new Map(after.triggers.map((t) => [`${t.table_name}.${t.trigger_name}`, t.enabled]));
  for (const t of before.triggers) {
    const key = `${t.table_name}.${t.trigger_name}`;
    if (!afterTriggers.has(key)) differences.push(`trigger ${key} missing`);
    else if (afterTriggers.get(key) !== t.enabled) differences.push(`trigger ${key} enabled=${afterTriggers.get(key)} (was ${t.enabled})`);
  }
  const afterFunctions = new Map(after.functions.map((f) => [f.signature, f.definition]));
  for (const f of before.functions) {
    if (!afterFunctions.has(f.signature)) differences.push(`function ${f.signature} missing`);
    else if (afterFunctions.get(f.signature) !== f.definition) differences.push(`function ${f.signature} body changed`);
  }
  return differences;
}

async function restoreDatabaseGuards(pool, before) {
  if (!before) return [];
  const current = await snapshotDatabaseGuards(pool);
  const currentFunctions = new Map(current.functions.map((f) => [f.signature, f.definition]));
  for (const f of before.functions) {
    if (currentFunctions.has(f.signature) && currentFunctions.get(f.signature) !== f.definition) await pool.query(f.definition);
  }
  const currentTriggers = new Map(current.triggers.map((t) => [`${t.table_name}.${t.trigger_name}`, t.enabled]));
  for (const t of before.triggers) {
    const now = currentTriggers.get(`${t.table_name}.${t.trigger_name}`);
    if (now === undefined || now === t.enabled) continue;
    const mode = { O: 'ENABLE TRIGGER', D: 'DISABLE TRIGGER', R: 'ENABLE REPLICA TRIGGER', A: 'ENABLE ALWAYS TRIGGER' }[t.enabled];
    await pool.query(`ALTER TABLE ${quoteIdent(t.table_name)} ${mode} ${quoteIdent(t.trigger_name)}`);
  }
  const remaining = guardDifferences(before, await snapshotDatabaseGuards(pool));
  if (remaining.length) throw new Error(`Database guards could not be restored after the suite: ${remaining.join('; ')}`);
  return remaining;
}

async function withTriggersDisabled(pool, tables, work) {
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    for (const table of tables) await db.query(`ALTER TABLE ${quoteIdent(table)} DISABLE TRIGGER USER`);
    await work(db);
    for (const table of tables) await db.query(`ALTER TABLE ${quoteIdent(table)} ENABLE TRIGGER USER`);
    await db.query('COMMIT');
  } catch (error) {
    await db.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    db.release();
  }
}

function quoteIdent(name) {
  if (!/^[a-z_][a-z0-9_]*$/.test(name)) throw new Error(`Unexpected identifier ${name}`);
  return `"${name}"`;
}

module.exports = { applyLegacyMigrations, applyLegacyMigrationIfAbsent, snapshotDatabaseGuards, restoreDatabaseGuards, guardDifferences, withTriggersDisabled };
