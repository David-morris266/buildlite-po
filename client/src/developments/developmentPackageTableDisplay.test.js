import { describe, expect, it } from 'vitest';
import {
  buildPackageTableCostCodeDisplay,
  buildPackageTableSecondaryTooltip,
  buildPackageTableSupplierDisplay,
  parseCostCodeParts,
} from './developmentPackageTableDisplay';

describe('developmentPackageTableDisplay', () => {
  it('truncates long supplier names for compact display', () => {
    const result = buildPackageTableSupplierDisplay(
      'Very Long Subcontractor Name Limited Partnership',
      { maxLength: 20 }
    );

    expect(result.compact).toMatch(/Very Long Subcontra…$/);
    expect(result.full).toMatch(/Partnership$/);
    expect(result.truncated).toBe(true);
  });

  it('parses cost code and description when separated', () => {
    expect(parseCostCodeParts('0120 — Glazing packages')).toEqual({
      code: '0120',
      description: 'Glazing packages',
    });
  });

  it('builds compact cost code as code first with concise description', () => {
    const display = buildPackageTableCostCodeDisplay({
      costCode: '0120',
      pos: [{ items: [{ description: 'Curtain walling installation' }] }],
    });

    expect(display.compact).toMatch(/^0120 · Curtain walling inst/);
    expect(display.compact).toMatch(/…$/);
    expect(display.full).toBe('0120 — Curtain walling installation');
  });

  it('Slice 7A: a multi-code subcontract account is shown as its code count, never its governing order’s first code', () => {
    const display = buildPackageTableCostCodeDisplay({
      identityBasis: 'contract',
      costCode: '5110',
      contractAccount: { costCodes: [{ costCode: '5110', description: 'Foundations' }, { costCode: '5510', description: 'Roads' }, { costCode: '5580' }] },
    });
    expect(display.compact).toBe('3 cost codes');
    expect(display.multiCode).toBe(true);
    expect(display.full).toBe('Subcontract account across 5110 — Foundations; 5510 — Roads; 5580');
    expect(display.compact).not.toContain('5110');
  });

  it('Slice 7A: a single-code contractual account and a legacy package keep the established code display', () => {
    const single = buildPackageTableCostCodeDisplay({ identityBasis: 'contract', costCode: '5110 — Foundations', contractAccount: { costCodes: [{ costCode: '5110' }] } });
    expect(single.multiCode).toBeUndefined();
    expect(single.compact).toMatch(/^5110 · Foundations/);
    const legacy = buildPackageTableCostCodeDisplay({ identityBasis: 'legacy', costCode: '5110 — Foundations', contractCostCodeCount: 4 });
    expect(legacy.multiCode).toBeUndefined();
    expect(legacy.compact).toMatch(/^5110/);
  });

  it('includes secondary commercial information in tooltip text', () => {
    const tooltip = buildPackageTableSecondaryTooltip(
      {
        supplierId: 'sup-1',
        supplierLabel: 'Alpha',
        poNumbers: ['S0001', 'S0002'],
        certificateCount: 3,
      },
      { originalPoCommitment: 50000 }
    );

    expect(tooltip).toContain('PO commitment: £50,000.00');
    expect(tooltip).toContain('POs: S0001, S0002');
    expect(tooltip).toContain('Certificates: 3');
    expect(tooltip).toContain('Supplier ID: sup-1');
  });
});
