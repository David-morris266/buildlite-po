import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  buildPlotStageImport,
  buildPlotStagePreview,
  detectPlotStageHeaderRowIndex,
  detectPlotStageLayout,
  extractStageCostCodes,
  parseExcelFile,
  sheetToRows,
} from './excelImport';
import { importMixedExtension } from './measuredValuationClient';

// Hosted Valhalla UAT, 7 Dec 2026 (S0019). Production-shaped rows exactly as the importer reads
// S0019 Matrix.xlsx (formatted text): a House type column, a Cost Code reference row, 75 plots
// and a TOTAL row. House types include numeric-looking values ("354") and suffixed ones ("242 A").
const HOUSE_TYPES = ['354', '242 A', '242 A', '351 B', '318', '463', '236 A', '122GF', '122FF', '355'];
function s0019Rows() {
  const plots = Array.from({ length: 75 }, (_, i) => (i === 74
    ? [String(i + 1), HOUSE_TYPES[i % 10], '£4,773.58', '2,333.58']
    : [String(i + 1), HOUSE_TYPES[i % 10], '£4,773.33', '2,333.33']));
  return [
    ['Plot', 'House type', 'Plot Build G Works', 'Drives'],
    ['Cost Code', '', '5110', '5515'],
    ...plots,
    ['TOTAL', '', '358,000.00', '175,000.00'],
  ];
}

const WORKBOOK = fileURLToPath(new URL('../../../docs/test-data/Valhalla Homes/S0019 Matrix.xlsx', import.meta.url));

function expectS0019(rows) {
  const header = detectPlotStageHeaderRowIndex(rows);
  expect(header).toBe(0);
  expect(detectPlotStageLayout(rows, header)).toBe(true);

  const preview = buildPlotStagePreview(rows, header, 3);
  expect(preview.stages).toEqual(['Plot Build G Works', 'Drives']);
  expect(preview.houseTypeHeader).toBe('House type');
  expect(preview.stageCostCodes).toEqual(['5110', '5515']);
  expect(preview.preview.map((row) => row.plot)).toEqual(['1', '2', '3']);
  expect(preview.preview[0]).toEqual({ plot: '1', houseType: '354', values: [4773.33, 2333.33] });

  const result = buildPlotStageImport(rows, header, 858000);
  expect(result.errors).toEqual([]);
  expect(result.stages).toEqual(['Plot Build G Works', 'Drives']);
  expect(result.plots).toHaveLength(75);
  expect(result.plots.some((plot) => /cost code|total/i.test(plot.label))).toBe(false);
  expect(result.plots.every((plot) => plot.values.length === 2)).toBe(true);
  expect(result.plots[1].houseType).toBe('242 A');
  expect(result.stageCostCodes).toEqual(['5110', '5515']);
  expect(result.stageTotals).toEqual([358000, 175000]);
  expect(result.importedTotal).toBe(533000);
  expect(result.difference).toBe(325000);
  expect(result.warnings).toEqual(['Imported total is £325000.00 below the committed value.']);
}

describe('plot × stage import (S0019 hosted UAT)', () => {
  it('reads House type as a plot attribute and the Cost Code row as stage attribution, never as plots or money', () => {
    expectS0019(s0019Rows());
  });

  it.skipIf(!existsSync(WORKBOOK))('accepts the actual S0019 Matrix.xlsx: 75 plots, £358,000 on 5110 and £175,000 on 5515', async () => {
    const buffer = readFileSync(WORKBOOK);
    const workbook = await parseExcelFile({ arrayBuffer: async () => buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength) });
    expectS0019(sheetToRows(workbook.Sheets[workbook.SheetNames[0]]));
  });

  it('keeps an existing single-code matrix import unchanged (no descriptive column, no cost-code row)', () => {
    const rows = [
      ['Plot', 'Substructure', 'Superstructure', 'Total'],
      ['Plot 1', '1,000.00', '2,000.00', '3,000.00'],
      ['Plot 2', '1,000.00', '2,000.00', '3,000.00'],
      ['Grand Total', '2,000.00', '4,000.00', '6,000.00'],
    ];
    expect(detectPlotStageLayout(rows, 0)).toBe(true);
    const result = buildPlotStageImport(rows, 0, 6000);
    expect(result.stages).toEqual(['Substructure', 'Superstructure']);
    expect(result.plots).toEqual([
      { id: 'plot-0-plot-1', label: 'Plot 1', values: [1000, 2000] },
      { id: 'plot-1-plot-2', label: 'Plot 2', values: [1000, 2000] },
    ]);
    expect('stageCostCodes' in result).toBe(false);
    expect(result.importedTotal).toBe(6000);
    expect(result.warnings).toEqual([]);
    expect(extractStageCostCodes(rows, 0)).toBeNull();
  });

  it('preserves cost-code identity exactly: 5110.0 stays 5110.0 and leading zeros are kept (Codex reproduction)', () => {
    const rows = [
      ['Plot', 'House type', 'Slab', 'Roof', 'Drains'],
      ['Cost Code', '', '5110.0', '0510', '5110'],
      ['1', '354', '100', '200', '300'],
    ];
    expect(extractStageCostCodes(rows, 0)).toEqual(['5110.0', '0510', '5110']);
    expect(buildPlotStagePreview(rows, 0).stageCostCodes).toEqual(['5110.0', '0510', '5110']);
    expect(buildPlotStageImport(rows, 0, 600).stageCostCodes).toEqual(['5110.0', '0510', '5110']);
    expect(importMixedExtension(null, buildPlotStageImport(rows, 0, 600), { contractual: true }).stageCostCodes)
      .toEqual(['5110.0', '0510', '5110']);
  });

  it('a Cost Code row with blank cells leaves those stages unattributed', () => {
    const rows = [
      ['Plot', 'Slab', 'Roof'],
      ['Cost Codes', '5110', ''],
      ['1', '100', '200'],
    ];
    expect(extractStageCostCodes(rows, 0)).toEqual(['5110', '']);
    expect(buildPlotStageImport(rows, 0, 300).plots).toHaveLength(1);
  });
});
