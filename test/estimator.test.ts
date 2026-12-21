import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { US_STATES, resolveState } from '../src/data/states.js';
import {
  ASPHALT_DENSITY_LB_PER_CU_FT,
  calculateAsphaltDriveway,
} from '../src/calculators/asphalt.js';
import { calculateHeatPumpSizing } from '../src/calculators/heatPump.js';
import { calculateConcreteOrGravel } from '../src/calculators/concreteGravel.js';
import { createExteriorEstimatorServer } from '../src/server.js';

describe('50-state regional cost index table', () => {
  it('contains all 50 US states with unique codes, slugs, and valid multipliers', () => {
    assert.equal(US_STATES.length, 50);

    const abbrs = new Set(US_STATES.map((s) => s.abbr));
    const slugs = new Set(US_STATES.map((s) => s.slug));
    const names = new Set(US_STATES.map((s) => s.name));

    assert.equal(abbrs.size, 50);
    assert.equal(slugs.size, 50);
    assert.equal(names.size, 50);

    for (const state of US_STATES) {
      assert.ok(state.costIndex >= 0.8 && state.costIndex <= 1.5, `${state.abbr} costIndex out of bounds`);
      assert.ok(state.primaryClimateZone >= 1 && state.primaryClimateZone <= 7);
      assert.ok(state.avgAsphaltPerSqFt.low < state.avgAsphaltPerSqFt.high);
      assert.ok(state.avgConcretePerSqFt.low < state.avgConcretePerSqFt.high);
    }
  });

  it('resolves states by abbreviation, full name, and slug, and rejects unknown values', () => {
    assert.equal(resolveState(undefined), undefined);
    assert.equal(resolveState(''), undefined);
    assert.equal(resolveState('TX')?.name, 'Texas');
    assert.equal(resolveState('ny')?.abbr, 'NY');
    assert.equal(resolveState('New York')?.costIndex, 1.26);
    assert.equal(resolveState('north-carolina')?.abbr, 'NC');

    assert.throws(() => resolveState('Atlantis'), /Unknown US state/);
  });
});

describe('estimate_asphalt_driveway math and state adjustments', () => {
  it('calculates exact tonnage at 145 lb/ft3 with 5% and 10% waste factors', () => {
    // 40 ft x 20 ft x 3 in = 800 sq ft * 0.25 ft = 200 cu ft
    // 200 / 27 = 7.41 yd3
    // 200 * 145 / 2000 = 14.50 raw tons
    const with5Pct = calculateAsphaltDriveway({
      lengthFt: 40,
      widthFt: 20,
      thicknessInches: 3,
      wastePercent: 5,
    });

    assert.equal(ASPHALT_DENSITY_LB_PER_CU_FT, 145);
    assert.equal(with5Pct.dimensions.areaSqFt, 800);
    assert.equal(with5Pct.asphalt.compactedVolumeCuFt, 200);
    assert.equal(with5Pct.asphalt.cubicYards, 7.41);
    assert.equal(with5Pct.asphalt.rawTons, 14.5);
    assert.equal(with5Pct.asphalt.totalTons, 15.23);
    assert.equal(with5Pct.baseGravel.depthInches, 4);
    assert.equal(with5Pct.baseGravel.tons, 14.32);

    const with10Pct = calculateAsphaltDriveway({
      lengthFt: 40,
      widthFt: 20,
      thicknessInches: 3,
      wastePercent: 10,
    });
    assert.equal(with10Pct.asphalt.totalTons, 15.95);
  });

  it('applies freeze-thaw sub-base depth and state cost multiplier accurately', () => {
    const national = calculateAsphaltDriveway({ lengthFt: 40, widthFt: 20 });
    const mississippi = calculateAsphaltDriveway({ lengthFt: 40, widthFt: 20, state: 'MS' });
    const newYork = calculateAsphaltDriveway({ lengthFt: 40, widthFt: 20, state: 'NY' });

    assert.equal(mississippi.location.costIndex, 0.86);
    assert.equal(mississippi.location.freezeThawSubBaseApplied, false);
    assert.equal(mississippi.baseGravel.depthInches, 4);

    assert.equal(newYork.location.costIndex, 1.26);
    assert.equal(newYork.location.freezeThawSubBaseApplied, true);
    assert.equal(newYork.baseGravel.depthInches, 6);
    assert.ok(newYork.baseGravel.tons > mississippi.baseGravel.tons);

    assert.ok(mississippi.installedCost2026.mid < national.installedCost2026.mid);
    assert.ok(newYork.installedCost2026.mid > national.installedCost2026.mid);
    assert.ok(newYork.installedCost2026.low < newYork.installedCost2026.mid);
    assert.ok(newYork.installedCost2026.mid < newYork.installedCost2026.high);
  });

  it('omits base gravel for resurface overlays', () => {
    const overlay = calculateAsphaltDriveway({
      lengthFt: 50,
      widthFt: 12,
      projectType: 'resurface',
      state: 'MN',
    });
    assert.equal(overlay.dimensions.thicknessInches, 2);
    assert.equal(overlay.baseGravel.depthInches, 0);
    assert.equal(overlay.baseGravel.tons, 0);
    assert.equal(overlay.location.freezeThawSubBaseApplied, false);
  });
});

describe('estimate_heat_pump_sizing BTU/tonnage and state adjustments', () => {
  it('scales BTU/hr and tonnage upward across IECC climate zones 1 to 7', () => {
    const z1 = calculateHeatPumpSizing({ squareFeet: 1500, climateZone: 1 });
    const z3 = calculateHeatPumpSizing({ squareFeet: 1500, climateZone: 3 });
    const z4 = calculateHeatPumpSizing({ squareFeet: 1500, climateZone: 4 });
    const z5 = calculateHeatPumpSizing({ squareFeet: 1500, climateZone: 5 });
    const z6 = calculateHeatPumpSizing({ squareFeet: 1500, climateZone: 6 });
    const z7 = calculateHeatPumpSizing({ squareFeet: 1500, climateZone: 7 });

    // Verify BTU math: 1500 * zone btuPerSqFt
    assert.equal(z1.sizing.estimatedLoadBtuHr, 1500 * 28); // 42,000 -> 3.5 tons
    assert.equal(z1.sizing.recommendedTonnage, 3.5);

    assert.equal(z3.sizing.estimatedLoadBtuHr, 1500 * 27); // 40,500 -> 3.5 tons
    assert.equal(z4.sizing.estimatedLoadBtuHr, 1500 * 32); // 48,000 -> 4.0 tons
    assert.equal(z4.sizing.recommendedTonnage, 4.0);

    assert.equal(z5.sizing.estimatedLoadBtuHr, 1500 * 37); // 55,500 -> 4.5 tons
    assert.equal(z5.sizing.recommendedTonnage, 4.5);
    assert.equal(z5.climate.coldClimateUnitRecommended, true);

    assert.equal(z6.sizing.estimatedLoadBtuHr, 1500 * 42); // 63,000 -> 5.5 tons
    assert.equal(z6.sizing.recommendedTonnage, 5.5);
    assert.ok(z6.sizing.multiSystemNote !== null);

    assert.equal(z7.sizing.estimatedLoadBtuHr, 1500 * 47); // 70,500 -> 6.0 tons
    assert.equal(z7.sizing.recommendedTonnage, 6.0);
    assert.ok(z7.sizing.estimatedLoadBtuHr > z5.sizing.estimatedLoadBtuHr);
    assert.ok(z5.sizing.estimatedLoadBtuHr > z3.sizing.estimatedLoadBtuHr);
  });

  it('applies insulation quality, ceiling height, and minimum 1.5 ton floor', () => {
    const tiny = calculateHeatPumpSizing({
      squareFeet: 400,
      climateZone: 3,
      insulation: 'good',
    });
    assert.equal(tiny.sizing.recommendedTonnage, 1.5);

    const avg = calculateHeatPumpSizing({
      squareFeet: 2000,
      climateZone: 4,
      insulation: 'average',
      ceilingHeightFt: 8,
    });
    const poorTall = calculateHeatPumpSizing({
      squareFeet: 2000,
      climateZone: 4,
      insulation: 'poor',
      ceilingHeightFt: 10,
    });
    const good = calculateHeatPumpSizing({
      squareFeet: 2000,
      climateZone: 4,
      insulation: 'good',
      ceilingHeightFt: 8,
    });

    assert.equal(avg.sizing.estimatedLoadBtuHr, 64000);
    assert.equal(good.sizing.estimatedLoadBtuHr, Math.round(64000 * 0.84));
    assert.equal(poorTall.sizing.estimatedLoadBtuHr, Math.round(64000 * 1.22 * 1.16));
    assert.ok(poorTall.sizing.recommendedTonnage > avg.sizing.recommendedTonnage);
    assert.ok(good.sizing.recommendedTonnage < avg.sizing.recommendedTonnage);
  });

  it('derives climate zone from US state and adjusts ducted vs mini-split cost by state index', () => {
    const arkansas = calculateHeatPumpSizing({
      squareFeet: 1800,
      climateZone: 4,
      state: 'AR',
    });
    const california = calculateHeatPumpSizing({
      squareFeet: 1800,
      climateZone: 4,
      state: 'CA',
    });
    const minnesota = calculateHeatPumpSizing({
      squareFeet: 1800,
      state: 'Minnesota',
    });

    assert.equal(minnesota.climate.climateZoneNumber, 6);
    assert.equal(minnesota.climate.coldClimateUnitRecommended, true);

    assert.equal(arkansas.location.costIndex, 0.87);
    assert.equal(california.location.costIndex, 1.24);
    assert.ok(california.installedCost2026.ducted.mid > arkansas.installedCost2026.ducted.mid);
    assert.ok(
      california.installedCost2026.ductlessMiniSplit.mid >
        arkansas.installedCost2026.ductlessMiniSplit.mid
    );
  });
});

describe('estimate_concrete_gravel volume, bags/tons, and state multipliers', () => {
  it('calculates concrete slab cubic yards, premix bags, short-load fee, and state cost', () => {
    const slab4 = calculateConcreteOrGravel({
      material: 'concrete',
      lengthFt: 20,
      widthFt: 20,
      thicknessInches: 4,
      wastePercent: 10,
      state: 'OH',
    });
    assert.equal(slab4.material, 'concrete');
    assert.equal(slab4.volume.netCubicYards, 4.94);
    assert.equal(slab4.volume.totalCubicYards, 5.43);
    assert.equal(slab4.volume.bags80lb, 245);
    assert.equal(slab4.volume.bags60lb, 326);
    assert.equal(slab4.readyMixMaterialCost2026.shortLoadFeeApplied, false);

    const slab6 = calculateConcreteOrGravel({
      material: 'concrete',
      lengthFt: 20,
      widthFt: 20,
      thicknessInches: 6,
      wastePercent: 10,
      state: 'OH',
    });
    assert.equal(slab6.material, 'concrete');
    assert.ok(slab6.installedCost2026.mid > slab4.installedCost2026.mid);
    assert.equal(slab6.volume.netCubicYards, 7.41);

    const smallPad = calculateConcreteOrGravel({
      material: 'concrete',
      lengthFt: 10,
      widthFt: 10,
      thicknessInches: 4,
    });
    assert.equal(smallPad.material, 'concrete');
    assert.equal(smallPad.readyMixMaterialCost2026.shortLoadFeeApplied, true);
  });

  it('calculates gravel driveway compacted vs loose yards, tonnage, and state multiplier', () => {
    const msGravel = calculateConcreteOrGravel({
      material: 'gravel',
      lengthFt: 40,
      widthFt: 12,
      thicknessInches: 4,
      compactionFactor: 1.2,
      aggregateType: 'crushed-limestone',
      state: 'MS',
    });
    const maGravel = calculateConcreteOrGravel({
      material: 'gravel',
      lengthFt: 40,
      widthFt: 12,
      thicknessInches: 4,
      compactionFactor: 1.2,
      aggregateType: 'crushed-limestone',
      state: 'MA',
    });

    assert.equal(msGravel.material, 'gravel');
    assert.equal(msGravel.volume.compactedCubicYards, 5.93);
    assert.equal(msGravel.volume.looseCubicYards, 7.11);
    assert.equal(msGravel.volume.tonsNeeded, 10.31);
    assert.equal(msGravel.volume.estimatedDumpTruckLoads, 1);

    assert.equal(maGravel.material, 'gravel');
    assert.ok(maGravel.installedCost2026.mid > msGravel.installedCost2026.mid);
  });
});

describe('MCP server protocol integration', () => {
  it('lists all 3 tools and executes tool calls cleanly via MCP transport', async () => {
    const server = createExteriorEstimatorServer();
    const client = new Client({ name: 'test-client', version: '1.0.0' });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);

    try {
      const { tools } = await client.listTools();
      const toolNames = tools.map((t) => t.name).sort();
      assert.deepEqual(toolNames, [
        'estimate_asphalt_driveway',
        'estimate_concrete_gravel',
        'estimate_heat_pump_sizing',
      ]);

      const asphaltResp = await client.callTool({
        name: 'estimate_asphalt_driveway',
        arguments: { lengthFt: 40, widthFt: 20, thicknessInches: 3, state: 'TX' },
      });
      assert.equal(asphaltResp.isError, undefined);
      const content = asphaltResp.content as Array<{ type: string; text: string }>;
      assert.equal(content[0].type, 'text');
      const parsed = JSON.parse(content[0].text);
      assert.equal(parsed.location.stateAbbr, 'TX');
      assert.equal(parsed.asphalt.densityLbPerCuFt, 145);

      const invalidStateResp = await client.callTool({
        name: 'estimate_heat_pump_sizing',
        arguments: { squareFeet: 2000, state: 'Narnia' },
      });
      assert.equal(invalidStateResp.isError, true);
    } finally {
      await client.close();
      await server.close();
    }
  });
});
