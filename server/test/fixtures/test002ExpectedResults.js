// TEST-002 Commercial Integrity Acceptance Programme: independently calculated expected results.
//
// Every number below was calculated by hand from the PO-001 design (docs/design/PO-001_*,
// addendum §8) and the accepted commercial methodology. Nothing here is computed by, or
// imported from, production code. Tests compare production results to these literals.
//
// status:
//   executable  - fully exercised by the capabilities available to date (Slices 0–3)
//   partial     - the parts available now are exercised; named parts await a later slice
//   awaiting    - needs functionality from the named later slice; not run, never reported as passing

const CODES = Object.freeze({ roads: '5510', sewers: '5520', foundations: '5110', oversites: '5120', plotDrainage: '5530', external: '5571', topsoil: '5580', attenuation: '5590' });

// Groundworks subcontract (£2,000,000) original order lines by code.
const ORDER_BY_CODE = Object.freeze({ 5510: 450000, 5520: 350000, 5110: 500000, 5120: 400000, 5530: 150000, 5571: 100000, 5580: 50000 });
// Site Start budget by code (plot drainage £150,000 per the addendum fixture change).
const BUDGET_BY_CODE = Object.freeze({ 5510: 450000, 5520: 350000, 5110: 520000, 5120: 380000, 5530: 150000, 5571: 100000, 5580: 60000, 5590: 0 });

// TEST-002 tenant Cost Code Master (canonical record identities are UUIDs; codes are bare).
const TEST002_CLIENT_ID = '00000000-0000-4000-8000-0000000000a2';
const costCodeUuid = (code) => `00000000-0000-4000-8000-00000000${code}`;
const TEST002_COST_CODE_MASTER = Object.freeze(['5510', '5520', '5110', '5120', '5530', '5571', '5580', '5590']
  .map((code) => Object.freeze({ id: costCodeUuid(code), client_id: TEST002_CLIENT_ID, code, is_active: true })));

const SCENARIOS = Object.freeze([
  { id: 'S1', title: 'Original commitment by code', status: 'executable', slice: 1,
    expected: { commitmentTotal: 2000000, commitment: ORDER_BY_CODE,
      uncommitted: { 5510: 0, 5520: 0, 5110: 20000, 5120: 0, 5530: 0, 5571: 0, 5580: 10000 }, uncommittedTotal: 30000,
      systemForecast: { 5510: 450000, 5520: 350000, 5110: 520000, 5120: 400000, 5530: 150000, 5571: 100000, 5580: 60000 }, systemForecastTotal: 2030000 } },
  { id: 'S2', title: 'Certificate 1 ordered work', status: 'executable', slice: 1,
    expected: { gross: 210000, retention: 10500, netBeforeVat: 199500, grossByCode: { 5510: 90000, 5520: 70000, 5110: 50000 } } },
  { id: 'S3', title: 'Certificate 2 with exceptional Payment Authority variation', status: 'executable', slice: 1,
    expected: { gross: 351000, retention: 17550, netBeforeVat: 333450, cumulativeGross: 561000, cumulativeRetention: 28050,
      grossByCode: { 5510: 110000, 5520: 86000, 5110: 75000, 5120: 80000 } } },
  { id: 'S4', title: 'Certificate 3 with credit and signed correction', status: 'partial', slice: 1, awaiting: 'Slice 2 signed progress entry and Slice 6 credit retirement workflow; arithmetic and attribution executable now',
    expected: { gross: 151000, retention: 7550, netBeforeVat: 143450, cumulativeGross: 712000, cumulativeRetention: 35600,
      grossByCode: { 5510: 60000, 5520: -2000, 5110: -5000, 5120: 68000, 5530: 30000 },
      cumulativeByCode: { 5510: 260000, 5520: 154000, 5110: 120000, 5120: 148000, 5530: 30000 } } },
  { id: 'S5', title: 'Variations on different codes', status: 'awaiting', slice: 6, expected: { efc: { 5510: 462000, 5520: 358500 } } },
  { id: 'S6', title: 'New development code variation', status: 'awaiting', slice: 6, expected: { efc: { 5590: 25000 }, efcAfterCertifying10000: { 5590: 25000 } } },
  { id: 'S7', title: 'Partial then full formalisation', status: 'awaiting', slice: 6,
    expected: { afterPartial: { commitment5510: 457000, exposure5510: 5000, efc5510: 462000 }, afterFull: { commitment5510: 462000, exposure5510: 0, efc5510: 462000 } } },
  { id: 'S8', title: 'CVR movement by code', status: 'awaiting', slice: 6, expected: { p01: 2030000, p02: 2075500, movement: { 5510: 12000, 5520: 8500, 5590: 25000 } } },
  { id: 'S9', title: 'Locked history unchanged', status: 'awaiting', slice: 5, expected: { certificate1GrossByCode: { 5510: 90000, 5520: 70000, 5110: 50000 } } },
  { id: 'S10', title: 'Existing single-code regression (Welford S0017, 5571)', status: 'executable', slice: 1,
    expected: { certified5571: 4000, commitment5571: 10000 } },
  { id: 'S11', title: 'Multi-code contractor variation 27', status: 'awaiting', slice: 6,
    expected: { total: 18500, efc: { 5510: 456500, 5530: 162000 }, assessment: { 5510: 6500, 5530: 9000 }, commitmentAfterVo: { 5510: 456500, 5530: 162000 } } },
  { id: 'S12', title: 'Mixed valuation in one certificate', status: 'awaiting', slice: 4, expected: { gross: 210000, retention: 10500, byCode: { 5510: 90000, 5520: 70000, 5110: 50000 } } },
  { id: 'S13', title: 'Offsetting matrix discrepancy', status: 'awaiting', slice: 4, expected: { variance: { 5510: 5000, 5520: -5000 }, totalVariance: 0, commitmentAfterAcceptance: { 5510: 450000, 5520: 350000 } } },
  { id: 'S14', title: 'Deliberately joined subsequent order', status: 'executable', slice: 3, suite: 'po001ContractPackageIdentity.test.js',
    expected: { originalSystemForecast: 2030000, joinedOrder: 75000, commitment: 2075000, commitment5580: 110000, commitment5571: 115000, topsoilHeadroomAbsorbed: 10000, systemForecast: 2095000 } },
  { id: 'S15', title: 'Missing attribution', status: 'partial', slice: 1, awaiting: 'Slice 4 progress-entry and certification blocking; engine-level detection executable now', expected: { reconciled: false } },
  { id: 'S16', title: 'New single-code contract package', status: 'executable', slice: 3, suite: 'po001ContractPackageIdentity.test.js', expected: { commitment: 10000, certified: 10000 } },
  { id: 'S17', title: 'Separate gross and recovery reconciliation', status: 'executable', slice: 1,
    expected: { gross: 100000, recovery: -3000, retention: 5000, netBeforeVat: 92000, grossByCode: { 5510: 60000, 5520: 40000 }, recoveryByCode: { 5520: -3000 }, combinedByCode: { 5510: 60000, 5520: 37000 }, combinedTotal: 97000 } },
  { id: 'S18', title: 'Signed percentage correction', status: 'executable', slice: 2,
    expected: { certificates: [25000, -1000, 6000], cumulativePct: [25, 24, 30], finalGross: 30000, retention: [1250, -50, 300], net: [23750, -950, 5700], originalCommitment: 100000 } },
  { id: 'S19', title: 'Signed quantity and plot-stage corrections', status: 'partial', slice: 2, awaiting: 'Slice 4 measured-quantity valuation (1,800 m² → 1,750 m²); plot-stage correction and carry-forward executable now',
    expected: { quantityMovement: -2500, quantityCumulative: 87500, plotMovement: -5000, plotCumulative: 120000 } },
  { id: 'S20', title: 'Cumulative bounds', status: 'partial', slice: 2, awaiting: 'Slice 4 zero-quantity and contract-quantity bounds; percentage bounds (below 0%, above 100%) executable now',
    expected: { belowZeroRejected: true, aboveContractRejected: true } },
  { id: 'S21', title: 'Independent cell rounding (existing convention)', status: 'executable', slice: 1,
    note: 'Slice 1 verifies summation of supplied rounded cells; Slice 2 adds executable percentage-to-rounded-cell coverage through the locked certificate workflow.', expected: { cellValues: [16666.67, 16666.67, 16666.67], gross: 50000.01, byCode: { 5510: 50000.01 } } },
  { id: 'S22', title: 'Concurrent and replayed joining', status: 'executable', slice: 3, suite: 'po001ContractPackageIdentity.test.js', expected: { memberships: 1 } },
  { id: 'S23', title: 'Terms change between submission and approval', status: 'executable', slice: 3, suite: 'po001ContractPackageIdentity.test.js', expected: { joinRejected: true } },
  { id: 'S24', title: 'Activation off and API bypass', status: 'partial', slice: 3, suite: 'po001ContractPackageIdentity.test.js', awaiting: 'Slice 7 activation route and import UI; Slices 4–6 certificates, notices and variations on multi-code contract packages while off. Server activation gate, submission/approval, materialisation and direct-write rejection executable now', expected: { rejected: true } },
  { id: 'S25', title: 'Compatible rollback', status: 'awaiting', slice: 7, expected: { contractRecordsReadable: true } },
  { id: 'S26', title: 'Group save rollback and uncertain replay', status: 'awaiting', slice: 6, expected: { partialWrites: 0 } },
  { id: 'S27', title: 'Pro-rata pennies and forecast edge cases', status: 'awaiting', slice: 6, expected: { proposal: [3333.34, 3333.33, 3333.33] } },
  { id: 'S28', title: 'Claim-only save', status: 'awaiting', slice: 6, expected: { assessmentsCreated: 0 } },
  { id: 'S29', title: 'Mixed formal and exceptional authority across lines', status: 'awaiting', slice: 6, expected: { effectivePa0032: 7000 } },
]);

module.exports = { CODES, ORDER_BY_CODE, BUDGET_BY_CODE, SCENARIOS, TEST002_CLIENT_ID, TEST002_COST_CODE_MASTER, costCodeUuid };
