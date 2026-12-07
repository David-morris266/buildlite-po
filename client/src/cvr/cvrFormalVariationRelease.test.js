import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { enrichCvrForecastRow, formalVariationBudgetRelease } from './cvrForecastEngine';
import { normalizeCvrSnapshotRow as snapshotRowToDocument } from './cvrSnapshotMapper';

// Valhalla UAT S0019 (7 December 2026): formalising an identified variation must move it from
// unresolved exposure to commitment without consuming the budget's uncommitted allowance, so the
// EFC never changes on issue. The client engine must give exactly the server engine's result.
const serverFormulas = createRequire(import.meta.url)('../../../server/services/cvrCloseFormulas.js');

const evidence = ({ id = 'va-1', forecast, formal = 0, certified = 0, absorbed = null, uplift = null }) => ({
  va: { variationAccountItemId: id, effectiveVaExposure: forecast, authorityAlreadyInCurrentContract: formal, cumulativeLockedCertification: certified },
  resultingExposure: uplift ?? forecast - formal,
  ...(absorbed == null ? {} : { absorbedAtSiteStart: absorbed, incrementalExposure: Math.max(0, (uplift ?? forecast - formal) - absorbed) }),
});
const row = (currentBudget, committed, certified, items) => {
  const changeExposureEvidence = items.map(evidence);
  return { costCodeKey: '3380', currentBudget, committed, certified, actualCost: null, changeExposureEvidence,
    changeExposure: changeExposureEvidence.reduce((sum, item) => sum + (item.incrementalExposure ?? item.resultingExposure), 0) };
};
const view = (enriched) => ({ committed: enriched.committed, uncommitted: enriched.uncommittedForecast, exposure: enriched.changeExposure, efc: enriched.finalForecast });

const cases = [
  ['3380 before issue', row(27500, 0, 0, [{ forecast: 2500 }]), { committed: 0, uncommitted: 27500, exposure: 2500, efc: 30000 }],
  ['3380 after full issue', row(27500, 2500, 0, [{ forecast: 2500, formal: 2500 }]), { committed: 2500, uncommitted: 27500, exposure: 0, efc: 30000 }],
  ['3410 after full issue', row(62500, 5000, 0, [{ forecast: 5000, formal: 5000 }]), { committed: 5000, uncommitted: 62500, exposure: 0, efc: 67500 }],
  ['3380 partial £2,000', row(27500, 2000, 0, [{ forecast: 2500, formal: 2000 }]), { committed: 2000, uncommitted: 27500, exposure: 500, efc: 30000 }],
  ['3380 issued then certified', row(27500, 2500, 2500, [{ forecast: 2500, formal: 2500, certified: 2500 }]), { committed: 2500, uncommitted: 27500, exposure: 0, efc: 30000 }],
  ['zero budget after issue', row(0, 2500, 0, [{ forecast: 2500, formal: 2500 }]), { committed: 2500, uncommitted: 0, exposure: 0, efc: 2500 }],
  ['fully absorbed at Site Start, before', row(27500, 0, 0, [{ forecast: 2500, absorbed: 2500 }]), { committed: 0, uncommitted: 27500, exposure: 0, efc: 27500 }],
  ['fully absorbed at Site Start, after', row(27500, 2500, 0, [{ forecast: 2500, formal: 2500, absorbed: 2500 }]), { committed: 2500, uncommitted: 25000, exposure: 0, efc: 27500 }],
  ['payment-discovered certification, no VO', row(62500, 0, 5000, [{ forecast: 5000, certified: 5000 }]), { committed: 0, uncommitted: 57500, exposure: 5000, efc: 67500 }],
  ['payment-discovered, then formalised', row(62500, 5000, 5000, [{ forecast: 5000, formal: 5000, certified: 5000 }]), { committed: 5000, uncommitted: 62500, exposure: 0, efc: 67500 }],
];

describe('CVR formal variation budget release (Valhalla UAT S0019)', () => {
  it.each(cases)('%s', (_label, input, expected) => {
    const client = enrichCvrForecastRow(input);
    expect(view(client)).toEqual(expected);
    // Matching client and server calculation, field for field.
    const server = serverFormulas.enrichCvrForecastRow(input);
    for (const field of ['recognisedObligation', 'uncommittedForecast', 'systemForecast', 'changeExposure', 'finalForecast', 'variance']) expect(client[field]).toBe(server[field]);
    expect(formalVariationBudgetRelease(input, null)).toEqual(serverFormulas.formalVariationBudgetRelease(input, null));
  });

  it('formalisation never changes the EFC, and a released row reads back unchanged from a snapshot', () => {
    expect(enrichCvrForecastRow(cases[0][1]).finalForecast).toBe(enrichCvrForecastRow(cases[1][1]).finalForecast);
    const released = enrichCvrForecastRow(cases[1][1]);
    expect(released.displayMetadata.forecastOverlap.budgetAllowanceRelease).toMatchObject({ formalAuthority: 2500, coveredCertification: 0, baseObligation: 0 });
    const read = snapshotRowToDocument({ costCodeKey: '3380', currentBudget: 27500, committed: 2500, certified: 0, currentCost: 0, systemForecast: released.systemForecast, displayMetadata: released.displayMetadata });
    expect(read.uncommittedForecast).toBe(27500);
    // A row without a recorded release (every earlier snapshot) reads exactly as before.
    expect(snapshotRowToDocument({ costCodeKey: '3380', currentBudget: 27500, committed: 2500, certified: 0, currentCost: 0, displayMetadata: {} }).uncommittedForecast).toBe(25000);
  });
});
