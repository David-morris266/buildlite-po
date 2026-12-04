// TEST-002 Commercial Integrity Acceptance Programme: independently calculated expected results.
//
// Every number below was calculated by hand from the PO-001 design (docs/design/PO-001_*,
// addendum §8) and the accepted commercial methodology. Nothing here is computed by, or
// imported from, production code. Tests compare production results to these literals.
//
// status:
//   executable  - fully exercised by the capabilities available to date (Slices 0–7B)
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
  { id: 'S4', title: 'Certificate 3 with credit and signed correction', status: 'executable', slice: 1, suite: 'test002CommercialIntegrity.test.js; po001VariationGrouping.test.js', note: 'arithmetic here; Slice 7B real signed correction, credit retirement and combined recovery operations in po001VariationGrouping',
    expected: { gross: 151000, retention: 7550, netBeforeVat: 143450, cumulativeGross: 712000, cumulativeRetention: 35600,
      grossByCode: { 5510: 60000, 5520: -2000, 5110: -5000, 5120: 68000, 5530: 30000 },
      cumulativeByCode: { 5510: 260000, 5520: 154000, 5110: 120000, 5120: 148000, 5530: 30000 } } },
  { id: 'S5', title: 'Variations on different codes', status: 'executable', slice: 6, suite: 'po001VariationGrouping.test.js', expected: { efc: { 5510: 462000, 5520: 358500 } } },
  { id: 'S6', title: 'New development code variation', status: 'executable', slice: 6, suite: 'po001VariationGrouping.test.js', expected: { efc: { 5590: 25000 }, efcAfterCertifying10000: { 5590: 25000 } } },
  { id: 'S7', title: 'Partial then full formalisation', status: 'executable', slice: 6, suite: 'po001VariationGrouping.test.js',
    expected: { afterPartial: { commitment5510: 457000, exposure5510: 5000, efc5510: 462000 }, afterFull: { commitment5510: 462000, exposure5510: 0, efc5510: 462000 } } },
  { id: 'S8', title: 'CVR movement by code', status: 'executable', slice: 6, suite: 'po001VariationGrouping.test.js', expected: { p01: 2030000, p02: 2075500, movement: { 5510: 12000, 5520: 8500, 5590: 25000 } } },
  // S9: certificate 1 of the S12 mixed valuation, frozen per code at lock; later cost-code label,
  // activity and matrix changes leave the frozen schedule, panel and PDF evidence unchanged.
  { id: 'S9', title: 'Locked history unchanged', status: 'executable', slice: 5, suite: 'po001CertificateAttribution.test.js', expected: { certificate1GrossByCode: { 5510: 90000, 5520: 70000, 5110: 50000 } } },
  { id: 'S10', title: 'Existing single-code regression (Welford S0017, 5571)', status: 'executable', slice: 1,
    expected: { certified5571: 4000, commitment5571: 10000 } },
  { id: 'S11', title: 'Multi-code contractor variation 27', status: 'executable', slice: 6, suite: 'po001VariationGrouping.test.js',
    expected: { total: 18500, efc: { 5510: 456500, 5530: 162000 }, assessment: { 5510: 6500, 5530: 9000 }, commitmentAfterVo: { 5510: 456500, 5530: 162000 } } },
  // S12: Roads base course 5,000 m² × £50 = £250,000, 1,800 m² measured = £90,000 (5510);
  // Sewers foul 35% of £200,000 = £70,000 (5520); Foundations plots 1–10 × £5,000 = £50,000
  // (5110). Gross £210,000; retention 5% £10,500; VAT 0%; net £199,500.
  { id: 'S12', title: 'Mixed valuation in one certificate', status: 'executable', slice: 4, suite: 'po001MixedValuation.test.js',
    note: 'Per-code gross is read from the frozen attributed cells; Slice 5 freezes the per-code certificate schedule at lock (po001CertificateAttribution.test.js).',
    expected: { gross: 210000, retention: 10500, net: 199500, byCode: { 5510: 90000, 5520: 70000, 5110: 50000 } } },
  // S13: matrix Roads £455,000 vs order £450,000 (+£5,000); Sewers £345,000 vs £350,000
  // (−£5,000); totals equal. Both blocking until accepted; acceptance changes no
  // commitment; Roads ordered certification stays capped at the £450,000 formal scope.
  { id: 'S13', title: 'Offsetting matrix discrepancy', status: 'executable', slice: 4, suite: 'po001MixedValuation.test.js',
    expected: { variance: { 5510: 5000, 5520: -5000 }, totalVariance: 0, matrixByCode: { 5510: 455000, 5520: 345000 }, orderByCode: { 5510: 450000, 5520: 350000 },
      commitmentAfterAcceptance: { 5510: 450000, 5520: 350000 }, roadsFormalScope: 450000, roadsFullMatrixValue: 455000 } },
  { id: 'S14', title: 'Deliberately joined subsequent order', status: 'executable', slice: 3, suite: 'po001ContractPackageIdentity.test.js',
    expected: { originalSystemForecast: 2030000, joinedOrder: 75000, commitment: 2075000, commitment5580: 110000, commitment5571: 115000, topsoilHeadroomAbsorbed: 10000, systemForecast: 2095000 } },
  { id: 'S15', title: 'Missing attribution', status: 'executable', slice: 4, suite: 'po001MixedValuation.test.js',
    note: 'Slice 1 engine-level detection plus Slice 4 progress-entry and certification blocking of only the affected items.', expected: { reconciled: false, attributedGross: 70000 } },
  { id: 'S16', title: 'New single-code contract package', status: 'executable', slice: 3, suite: 'po001ContractPackageIdentity.test.js', expected: { commitment: 10000, certified: 10000 } },
  { id: 'S17', title: 'Separate gross and recovery reconciliation', status: 'executable', slice: 1,
    note: 'Slice 1 engine; Slice 5 executes it through a locked contractual certificate with a governed recovery code (po001CertificateAttribution.test.js).',
    expected: { gross: 100000, recovery: -3000, retention: 5000, netBeforeVat: 92000, grossByCode: { 5510: 60000, 5520: 40000 }, recoveryByCode: { 5520: -3000 }, combinedByCode: { 5510: 60000, 5520: 37000 }, combinedTotal: 97000 } },
  { id: 'S18', title: 'Signed percentage correction', status: 'executable', slice: 2,
    expected: { certificates: [25000, -1000, 6000], cumulativePct: [25, 24, 30], finalGross: 30000, retention: [1250, -50, 300], net: [23750, -950, 5700], originalCommitment: 100000 } },
  // S19: 1,800 m² → 1,750 m² at £50 = −£2,500 (cumulative £87,500); Foundations 25 → 24
  // plots at £5,000 = −£5,000 (cumulative £120,000); next certificate 1,750 → 1,900 m²
  // = +£7,500 (cumulative £95,000) carries the corrected position forward.
  { id: 'S19', title: 'Signed quantity and plot-stage corrections', status: 'executable', slice: 4, suite: 'po001MixedValuation.test.js',
    expected: { quantityMovement: -2500, quantityCumulative: 87500, plotMovement: -5000, plotCumulative: 120000, carryForwardMovement: 7500, carryForwardCumulative: 95000 } },
  // S20: contract quantity 5,000 m²: cumulative 5,000.5 m² and −0.5 m² are rejected.
  { id: 'S20', title: 'Cumulative bounds', status: 'executable', slice: 4, suite: 'po001MixedValuation.test.js',
    expected: { belowZeroRejected: true, aboveContractRejected: true, contractQuantity: 5000 } },
  { id: 'S21', title: 'Independent cell rounding (existing convention)', status: 'executable', slice: 1,
    note: 'Slice 1 verifies summation of supplied rounded cells; Slice 2 adds executable percentage-to-rounded-cell coverage through the locked certificate workflow; Slice 5 reconciles the frozen code schedule to 50,000.01 with no penny adjustment.', expected: { cellValues: [16666.67, 16666.67, 16666.67], gross: 50000.01, byCode: { 5510: 50000.01 } } },
  { id: 'S22', title: 'Concurrent and replayed joining', status: 'executable', slice: 3, suite: 'po001ContractPackageIdentity.test.js', expected: { memberships: 1 } },
  { id: 'S23', title: 'Terms change between submission and approval', status: 'executable', slice: 3, suite: 'po001ContractPackageIdentity.test.js', expected: { joinRejected: true } },
  { id: 'S24', title: 'Activation off and API bypass', status: 'executable', slice: 3, suite: 'po001ContractPackageIdentity.test.js; po001VariationGrouping.test.js', note: 'Slice 7B permissioned, attributed, tenant-isolated activation and suspension; existing accounts continue while off', expected: { rejected: true } },
  { id: 'S25', title: 'Compatible rollback', status: 'executable', slice: 7, suite: 'po001VariationGrouping.test.js', note: 'Slice 7B capability-aware inventory: 068a935 refused once 076–079 capabilities are in use; current release supported; read-only', expected: { contractRecordsReadable: true } },
  { id: 'S26', title: 'Group save rollback and uncertain replay', status: 'executable', slice: 6, suite: 'po001VariationGrouping.test.js', expected: { partialWrites: 0 } },
  { id: 'S27', title: 'Pro-rata pennies and forecast edge cases', status: 'executable', slice: 6, suite: 'po001VariationGrouping.test.js; po001VariationProRata.test.js', expected: { proposal: [3333.34, 3333.33, 3333.33] } },
  { id: 'S28', title: 'Claim-only save', status: 'executable', slice: 6, suite: 'po001VariationGrouping.test.js', expected: { assessmentsCreated: 0 } },
  { id: 'S29', title: 'Mixed formal and exceptional authority across lines', status: 'executable', slice: 6, suite: 'po001VariationGrouping.test.js', expected: { effectivePa0032: 7000 } },
]);

// PO-001 Slice 4 mandatory fencing fixture (single code 5545 Plot fencing; VAT 0%;
// retention 5%). Plot fencing and gates via the matrix; pond fencing measured
// (200 m × £40 = £8,000); acoustic fencing by % (£6,000); temporary fencing by agreed
// stages (erect £1,000, dismantle £500). Plots P1–P4 × (posts £500 + gates £504.59).
// Order = matrix = 4 × £1,004.59 + £8,000 + £6,000 + £1,500 = £19,518.36.
//   C1: pond 120 m = £4,800; P1 gates 100% = £504.59; acoustic 25% = £1,500.
//       gross £6,804.59; retention round(6,804.59 × 5%) = £340.23; net £6,464.36.
//   C2: pond 120 → 110 m: −10 m × £40 = −£400 (reason). Cumulative gross £6,404.59;
//       retention held round(6,404.59 × 5%) = £320.23, movement −£20.00; net −£380.00.
//   C3: pond 110 → 150 m: +40 m × £40 = +£1,600. Cumulative gross £8,004.59; retention
//       held £400.23, movement +£80.00; net £1,520.00.
// Commitment stays £19,518.36; no variation and no Payment Authority are created.
const FENCING = Object.freeze({
  code: '5545', orderValue: 19518.36, rate: 40, pondContractQuantity: 200, pondValue: 8000,
  certificates: Object.freeze([
    { pondCumulative: 120, pondMovement: 4800, gross: 6804.59, retention: 340.23, net: 6464.36 },
    { pondCumulative: 110, pondMovement: -400, gross: -400, retention: -20, net: -380 },
    { pondCumulative: 150, pondMovement: 1600, gross: 1600, retention: 80, net: 1520 },
  ]),
  commitment: 19518.36,
  // % and quantity to zero then recertified: acoustic 25% (£1,500) → 0% (−£1,500) → 40%
  // (+£2,400); pond 120 m (£4,800) → 0 m (−£4,800) → 30 m (+£1,200).
  toZero: Object.freeze({ acoustic: [1500, -1500, 2400], pond: [4800, -4800, 1200] }),
});

// Rounding investigation (Boundary Fencing, owner-reported, Welford S0016): stage £504.59.
// Existing convention 'cell_movement_v1' rounds each movement half away toward +∞:
//   100% = £504.59; −50% = round(−252.295) = −£252.29; +50% = round(252.295) = £252.30.
// Sum of certified movements after one correct/recertify cycle = £504.60 (1p above the
// stage value); after two cycles £504.61. The frozen cell's certified-to-date figure
// (round(£504.59 × 100%)) stays £504.59.
// Product-owner decision (2 Dec 2026), implemented as 'cumulative_entitlement_v1': movement =
// rounded cumulative entitlement less the actual frozen value previously certified:
//   100% = £504.59; 50% = 252.30 − 504.59 = −£252.29; 100% = 504.59 − 252.30 = +£252.29.
// Every complete cycle totals exactly £504.59.
const ROUNDING_CYCLE = Object.freeze({
  stageValue: 504.59,
  investigationV1: Object.freeze({ movements: Object.freeze([504.59, -252.29, 252.30, -252.29, 252.30]), sumAfterOneCycle: 504.60, sumAfterTwoCycles: 504.61 }),
  movements: Object.freeze([504.59, -252.29, 252.29, -252.29, 252.29]),
  sumAfterOneCycle: 504.59, sumAfterTwoCycles: 504.59, certifiedToDate: 504.59,
});

// PO-001 Slice 5 six-code certificate schedule (brief example). One contractual package,
// six codes, each ordered at £500,000 and valued by percentage. VAT 0%; retention 5%.
//   previous (certificate 1):  Roads 24% £120,000; Sewers 17% £85,000; Foundations 30%
//     £150,000; Oversites 18% £90,000; Plot drainage 8% £40,000; External 4% £20,000
//     = £505,000.
//   current (certificate 2):   Roads 9% £45,000; Sewers 6% £30,000; Foundations 12%
//     £60,000; Oversites 7% £35,000; Plot drainage 3% £15,000; External 2% £10,000
//     = £195,000.
//   cumulative: £165,000 / £115,000 / £210,000 / £125,000 / £55,000 / £30,000 = £700,000.
//   certificate 2 retention 5% × £195,000 = £9,750; net before VAT £185,250.
const CERTIFICATE_SCHEDULE_EXAMPLE = Object.freeze({
  orderPerCode: 500000,
  codes: Object.freeze({ 5510: 'Roads', 5520: 'Sewers', 5110: 'Foundations', 5120: 'Oversites', 5530: 'Plot drainage', 5571: 'External works' }),
  previousPct: Object.freeze({ 5510: 24, 5520: 17, 5110: 30, 5120: 18, 5530: 8, 5571: 4 }),
  currentPct: Object.freeze({ 5510: 9, 5520: 6, 5110: 12, 5120: 7, 5530: 3, 5571: 2 }),
  previous: Object.freeze({ 5510: 120000, 5520: 85000, 5110: 150000, 5120: 90000, 5530: 40000, 5571: 20000 }),
  current: Object.freeze({ 5510: 45000, 5520: 30000, 5110: 60000, 5120: 35000, 5530: 15000, 5571: 10000 }),
  cumulative: Object.freeze({ 5510: 165000, 5520: 115000, 5110: 210000, 5120: 125000, 5530: 55000, 5571: 30000 }),
  previousTotal: 505000, currentTotal: 195000, cumulativeTotal: 700000, retention: 9750, netBeforeVat: 185250,
});

// PO-001 Slice 5 corrections across codes (groundworks fixture, S12 matrix).
//   C1: roads 1,800 m² × £50 = £90,000 (5510); foundations plots 1–10 × £5,000 = £50,000
//       (5110). Gross £140,000.
//   C2: roads −50 m² = −£2,500 (5510); plot 10 foundations −100% = −£5,000 (5110);
//       sewers foul 35% × £200,000 = +£70,000 (5520). Gross £62,500.
//   Cumulative: 5510 £87,500; 5110 £45,000; 5520 £70,000 = £202,500.
const CORRECTIONS_BY_CODE = Object.freeze({
  c1: Object.freeze({ gross: 140000, byCode: Object.freeze({ 5510: 90000, 5110: 50000 }) }),
  c2: Object.freeze({ gross: 62500, byCode: Object.freeze({ 5510: -2500, 5110: -5000, 5520: 70000 }) }),
  cumulative: Object.freeze({ 5510: 87500, 5110: 45000, 5520: 70000 }), cumulativeTotal: 202500,
});

// PO-001 Slice 5 joined order: governing order 5510 £100,000 + 5520 £100,000; joined order
// adds 5520 £50,000 (commitment 5510 £100,000; 5520 £150,000). Certificate 1: 5510 item 50%
// = £50,000; 5520 governing item 50% = £50,000; joined 5520 item 100% = £50,000.
// Gross £150,000: 5510 £50,000; 5520 £100,000 (each counted once).
const JOINED_ORDER = Object.freeze({
  governing: Object.freeze({ 5510: 100000, 5520: 100000 }), joined: Object.freeze({ 5520: 50000 }),
  commitment: Object.freeze({ 5510: 100000, 5520: 150000 }),
  gross: 150000, byCode: Object.freeze({ 5510: 50000, 5520: 100000 }), retention: 7500, net: 142500,
});

module.exports = { CODES, ORDER_BY_CODE, BUDGET_BY_CODE, SCENARIOS, TEST002_CLIENT_ID, TEST002_COST_CODE_MASTER, costCodeUuid, FENCING, ROUNDING_CYCLE, CERTIFICATE_SCHEDULE_EXAMPLE, CORRECTIONS_BY_CODE, JOINED_ORDER };
