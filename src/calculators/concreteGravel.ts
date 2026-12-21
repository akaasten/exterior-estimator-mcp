import {
  NATIONAL_DEFAULTS,
  resolveState,
  roundCurrency,
  roundTo,
  type StateCostProfile,
} from '../data/states.js';

export type AggregateType =
  | 'crushed-limestone'
  | '57-stone'
  | 'pea-gravel'
  | 'river-rock'
  | 'decomposed-granite';

export type ConcreteGravelMaterial = 'concrete' | 'gravel';

export interface ConcreteGravelInput {
  material: ConcreteGravelMaterial;
  lengthFt: number;
  widthFt: number;
  thicknessInches?: number;
  wastePercent?: number;
  compactionFactor?: number;
  aggregateType?: AggregateType;
  state?: string;
}

export interface ConcreteEstimateResult {
  material: 'concrete';
  dimensions: {
    lengthFt: number;
    widthFt: number;
    thicknessInches: number;
    areaSqFt: number;
    wastePercent: number;
  };
  volume: {
    netCubicYards: number;
    totalCubicYards: number;
    totalCubicFeet: number;
    bags80lb: number;
    bags60lb: number;
    estimatedTons: number;
  };
  location: {
    scope: 'state' | 'national';
    stateName: string;
    stateAbbr: string | null;
    region: string | null;
    costIndex: number;
  };
  readyMixMaterialCost2026: {
    low: number;
    mid: number;
    high: number;
    shortLoadFeeApplied: boolean;
    currency: 'USD';
  };
  installedCost2026: {
    low: number;
    mid: number;
    high: number;
    perSqFtLow: number;
    perSqFtMid: number;
    perSqFtHigh: number;
    currency: 'USD';
  };
  calculatorUrl: string;
}

export interface GravelEstimateResult {
  material: 'gravel';
  aggregate: {
    type: AggregateType;
    name: string;
    densityTonsPerCuYd: number;
  };
  dimensions: {
    lengthFt: number;
    widthFt: number;
    compactedDepthInches: number;
    areaSqFt: number;
    compactionFactor: number;
  };
  volume: {
    compactedCubicYards: number;
    looseCubicYards: number;
    tonsNeeded: number;
    estimatedDumpTruckLoads: number;
  };
  location: {
    scope: 'state' | 'national';
    stateName: string;
    stateAbbr: string | null;
    region: string | null;
    costIndex: number;
  };
  materialAndDeliveryCost2026: {
    low: number;
    mid: number;
    high: number;
    currency: 'USD';
  };
  installedCost2026: {
    low: number;
    mid: number;
    high: number;
    perSqFtLow: number;
    perSqFtMid: number;
    perSqFtHigh: number;
    currency: 'USD';
  };
  calculatorUrl: string;
}

export type ConcreteGravelResult = ConcreteEstimateResult | GravelEstimateResult;

const AGGREGATE_SPECS: Record<
  AggregateType,
  { name: string; densityTonsPerCuYd: number; lowPerTon: number; highPerTon: number }
> = {
  'crushed-limestone': {
    name: 'Crushed Limestone / Crusher Run',
    densityTonsPerCuYd: 1.45,
    lowPerTon: 36,
    highPerTon: 56,
  },
  '57-stone': {
    name: '#57 Crushed Stone (3/4 in)',
    densityTonsPerCuYd: 1.42,
    lowPerTon: 40,
    highPerTon: 60,
  },
  'pea-gravel': {
    name: 'Pea Gravel (3/8 in)',
    densityTonsPerCuYd: 1.4,
    lowPerTon: 42,
    highPerTon: 64,
  },
  'river-rock': {
    name: 'River Rock (1 to 3 in)',
    densityTonsPerCuYd: 1.35,
    lowPerTon: 58,
    highPerTon: 95,
  },
  'decomposed-granite': {
    name: 'Decomposed Granite (DG)',
    densityTonsPerCuYd: 1.5,
    lowPerTon: 46,
    highPerTon: 76,
  },
};

const CONCRETE_TONS_PER_CU_YD = 2.025;

export function calculateConcreteOrGravel(
  input: ConcreteGravelInput
): ConcreteGravelResult {
  const lengthFt = input.lengthFt;
  const widthFt = input.widthFt;
  const areaSqFt = lengthFt * widthFt;
  const resolvedState: StateCostProfile | undefined = resolveState(input.state);
  const costIndex = resolvedState?.costIndex ?? NATIONAL_DEFAULTS.costIndex;
  const matFactor = 0.45 + 0.55 * costIndex;

  if (input.material === 'concrete') {
    const thicknessInches = input.thicknessInches ?? 4;
    const wastePercent = input.wastePercent ?? 10;

    const netCubicFeet = areaSqFt * (thicknessInches / 12);
    const totalCubicFeet = netCubicFeet * (1 + wastePercent / 100);
    const netCubicYards = netCubicFeet / 27;
    const totalCubicYards = totalCubicFeet / 27;

    const bags80lb = Math.ceil(totalCubicFeet / 0.6);
    const bags60lb = Math.ceil(totalCubicFeet / 0.45);
    const estimatedTons = totalCubicYards * CONCRETE_TONS_PER_CU_YD;

    const shortLoadFeeApplied = totalCubicYards < 3;
    const shortLoadFee = shortLoadFeeApplied ? 175 * costIndex : 0;
    const readyMixLow = totalCubicYards * 148 * matFactor + shortLoadFee;
    const readyMixHigh = totalCubicYards * 188 * matFactor + shortLoadFee * 1.4;

    const baseSqFtLow =
      resolvedState?.avgConcretePerSqFt.low ?? NATIONAL_DEFAULTS.avgConcretePerSqFt.low;
    const baseSqFtHigh =
      resolvedState?.avgConcretePerSqFt.high ?? NATIONAL_DEFAULTS.avgConcretePerSqFt.high;
    const thicknessScale = 0.55 + 0.45 * (thicknessInches / 4);

    const installedLow = areaSqFt * baseSqFtLow * thicknessScale;
    const installedHigh = areaSqFt * baseSqFtHigh * thicknessScale;
    const installedMid = (installedLow + installedHigh) / 2;

    return {
      material: 'concrete',
      dimensions: {
        lengthFt: roundTo(lengthFt, 2),
        widthFt: roundTo(widthFt, 2),
        thicknessInches: roundTo(thicknessInches, 2),
        areaSqFt: roundTo(areaSqFt, 2),
        wastePercent: roundTo(wastePercent, 2),
      },
      volume: {
        netCubicYards: roundTo(netCubicYards, 2),
        totalCubicYards: roundTo(totalCubicYards, 2),
        totalCubicFeet: roundTo(totalCubicFeet, 1),
        bags80lb,
        bags60lb,
        estimatedTons: roundTo(estimatedTons, 2),
      },
      location: {
        scope: resolvedState ? 'state' : 'national',
        stateName: resolvedState?.name ?? 'US National Average',
        stateAbbr: resolvedState?.abbr ?? null,
        region: resolvedState?.region ?? null,
        costIndex,
      },
      readyMixMaterialCost2026: {
        low: roundCurrency(readyMixLow),
        mid: roundCurrency((readyMixLow + readyMixHigh) / 2),
        high: roundCurrency(readyMixHigh),
        shortLoadFeeApplied,
        currency: 'USD',
      },
      installedCost2026: {
        low: roundCurrency(installedLow),
        mid: roundCurrency(installedMid),
        high: roundCurrency(installedHigh),
        perSqFtLow: roundTo(installedLow / areaSqFt, 2),
        perSqFtMid: roundTo(installedMid / areaSqFt, 2),
        perSqFtHigh: roundTo(installedHigh / areaSqFt, 2),
        currency: 'USD',
      },
      calculatorUrl: resolvedState
        ? `https://exteriorestimator.com/states/${resolvedState.slug}`
        : 'https://exteriorestimator.com/concrete-slab-calculator',
    };
  }

  const thicknessInches = input.thicknessInches ?? 4;
  const compactionFactor = input.compactionFactor ?? 1.2;
  const aggregateType: AggregateType = input.aggregateType ?? 'crushed-limestone';
  const spec = AGGREGATE_SPECS[aggregateType];

  const compactedCubicFeet = areaSqFt * (thicknessInches / 12);
  const compactedCubicYards = compactedCubicFeet / 27;
  const looseCubicYards = compactedCubicYards * compactionFactor;
  const tonsNeeded = looseCubicYards * spec.densityTonsPerCuYd;
  const estimatedDumpTruckLoads = Math.max(1, Math.ceil(tonsNeeded / 18));

  const materialLow = tonsNeeded * spec.lowPerTon * matFactor;
  const materialHigh = tonsNeeded * spec.highPerTon * matFactor;
  const deliveryLow = estimatedDumpTruckLoads * 95 * costIndex;
  const deliveryHigh = estimatedDumpTruckLoads * 185 * costIndex;

  const matDelLow = materialLow + deliveryLow;
  const matDelHigh = materialHigh + deliveryHigh;

  const installLaborLow = areaSqFt * 1.25 * costIndex;
  const installLaborHigh = areaSqFt * 2.45 * costIndex;
  const installedLow = matDelLow + installLaborLow;
  const installedHigh = matDelHigh + installLaborHigh;
  const installedMid = (installedLow + installedHigh) / 2;

  return {
    material: 'gravel',
    aggregate: {
      type: aggregateType,
      name: spec.name,
      densityTonsPerCuYd: spec.densityTonsPerCuYd,
    },
    dimensions: {
      lengthFt: roundTo(lengthFt, 2),
      widthFt: roundTo(widthFt, 2),
      compactedDepthInches: roundTo(thicknessInches, 2),
      areaSqFt: roundTo(areaSqFt, 2),
      compactionFactor: roundTo(compactionFactor, 2),
    },
    volume: {
      compactedCubicYards: roundTo(compactedCubicYards, 2),
      looseCubicYards: roundTo(looseCubicYards, 2),
      tonsNeeded: roundTo(tonsNeeded, 2),
      estimatedDumpTruckLoads,
    },
    location: {
      scope: resolvedState ? 'state' : 'national',
      stateName: resolvedState?.name ?? 'US National Average',
      stateAbbr: resolvedState?.abbr ?? null,
      region: resolvedState?.region ?? null,
      costIndex,
    },
    materialAndDeliveryCost2026: {
      low: roundCurrency(matDelLow),
      mid: roundCurrency((matDelLow + matDelHigh) / 2),
      high: roundCurrency(matDelHigh),
      currency: 'USD',
    },
    installedCost2026: {
      low: roundCurrency(installedLow),
      mid: roundCurrency(installedMid),
      high: roundCurrency(installedHigh),
      perSqFtLow: roundTo(installedLow / areaSqFt, 2),
      perSqFtMid: roundTo(installedMid / areaSqFt, 2),
      perSqFtHigh: roundTo(installedHigh / areaSqFt, 2),
      currency: 'USD',
    },
    calculatorUrl: resolvedState
      ? `https://exteriorestimator.com/states/${resolvedState.slug}`
      : 'https://exteriorestimator.com/gravel-calculator',
  };
}
