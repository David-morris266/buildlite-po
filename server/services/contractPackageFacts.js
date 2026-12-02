// PO-001 Slice 3: in-memory carriers for contractual package facts loaded from Postgres.
// Symbols are used so the facts travel with the loaded PO objects to the CVR engine
// without ever being serialised into a PO payload, snapshot or API response.
const CONTRACT_FACTS = Symbol.for('buildlite.po001.contractPackageFacts');
const CONTRACT_CONTEXT = Symbol.for('buildlite.po001.contractPackageContext');

function contractFactsOf(po) {
  return po ? po[CONTRACT_FACTS] || null : null;
}

function contractContextOf(pos) {
  return pos ? pos[CONTRACT_CONTEXT] || null : null;
}

// A payload that claims contractual membership without database facts must never be
// regrouped by its legacy cost code.
function claimsContractPackage(po) {
  return Boolean(po?.contractPackage?.packageId || po?.contractPackage?.orderKey);
}

module.exports = { CONTRACT_FACTS, CONTRACT_CONTEXT, contractFactsOf, contractContextOf, claimsContractPackage };
