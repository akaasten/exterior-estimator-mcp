import {
  NATIONAL_DEFAULTS,
  resolveState,
  roundCurrency,
  roundTo,
  type IECCZoneTier,
  type StateCostProfile,
} from '../data/states.js';

export type InsulationQuality = 'poor' | 'average' | 'good';
export type EfficiencyTier = 'standard' | 'cold-climate';
export type IECCClimateZoneNumber = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export interface HeatPumpSizingInput {
  squareFeet: number;
  climateZone?: IECCClimateZoneNumber;
  state?: string;
  insulation?: InsulationQuality;
  ceilingHeightFt?: number;
  efficiencyTier?: EfficiencyTier;
}

export interface CostRange2026 {
  low: number;
  mid: number;
  high: number;
  currency: 'USD';
}

export interface HeatPumpSizingResult {
  inputs: {
    squareFeet: number;
    insulation: InsulationQuality;
    ceilingHeightFt: number;
    efficiencyTier: EfficiencyTier;
  };
  climate: {
    climateZoneNumber: IECCClimateZoneNumber;
    ieccLabel: string;
    zoneTier: IECCZoneTier;
    winterDesignF: number;
    baseBtuPerSqFt: number;
    coldClimateUnitRecommended: boolean;
  };
  sizing: {
    estimatedLoadBtuHr: number;
    loadRangeBtuHr: {
      low: number;
      high: number;
    };
    recommendedTonnage: number;
    ratedCapacityBtuHr: number;
    multiSystemNote: string | null;
  };
  location: {
    scope: 'state' | 'national';
    stateName: string;
    stateAbbr: string | null;
    region: string | null;
    costIndex: number;
    electricityCentsKwh: number;
  };
  installedCost2026: {
    ducted: CostRange2026;
    ductlessMiniSplit: CostRange2026;
    federalIra25cMaxCreditUsd: number;
  };
  calculatorUrl: string;
}

interface IECCZoneSpec {
  label: string;
  zoneTier: IECCZoneTier;
  btuPerSqFt: number;
  winterDesignF: number;
}

const IECC_ZONE_SPECS: Record<IECCClimateZoneNumber, IECCZoneSpec> = {
  1: { label: 'IECC Zone 1 (Very Hot / Humid)', zoneTier: 'hot', btuPerSqFt: 28, winterDesignF: 45 },
  2: { label: 'IECC Zone 2 (Hot)', zoneTier: 'hot', btuPerSqFt: 28, winterDesignF: 32 },
  3: { label: 'IECC Zone 3 (Warm)', zoneTier: 'warm', btuPerSqFt: 27, winterDesignF: 23 },
  4: { label: 'IECC Zone 4 (Mixed)', zoneTier: 'mixed', btuPerSqFt: 32, winterDesignF: 15 },
  5: { label: 'IECC Zone 5 (Cool)', zoneTier: 'cool', btuPerSqFt: 37, winterDesignF: 5 },
  6: { label: 'IECC Zone 6 (Cold)', zoneTier: 'cold', btuPerSqFt: 42, winterDesignF: -8 },
  7: { label: 'IECC Zone 7 (Very Cold)', zoneTier: 'cold', btuPerSqFt: 47, winterDesignF: -17 },
};

const INSULATION_MULTIPLIER: Record<InsulationQuality, number> = {
  poor: 1.22,
  average: 1.0,
  good: 0.84,
};

function computeCeilingMultiplier(ceilingHeightFt: number): number {
  if (ceilingHeightFt <= 8) return 1.0;
  const clamped = Math.min(ceilingHeightFt, 16);
  return roundTo(1.0 + (clamped - 8) * 0.08, 4);
}

export function calculateHeatPumpSizing(
  input: HeatPumpSizingInput
): HeatPumpSizingResult {
  const squareFeet = input.squareFeet;
  const insulation: InsulationQuality = input.insulation ?? 'average';
  const ceilingHeightFt = input.ceilingHeightFt ?? 8;

  const resolvedState: StateCostProfile | undefined = resolveState(input.state);
  const costIndex = resolvedState?.costIndex ?? NATIONAL_DEFAULTS.costIndex;

  let climateZoneNumber: IECCClimateZoneNumber;
  let ieccLabel: string;
  let zoneTier: IECCZoneTier;
  let winterDesignF: number;
  let baseBtuPerSqFt: number;

  if (input.climateZone !== undefined) {
    climateZoneNumber = input.climateZone;
    const spec = IECC_ZONE_SPECS[climateZoneNumber];
    ieccLabel = spec.label;
    zoneTier = spec.zoneTier;
    winterDesignF = spec.winterDesignF;
    baseBtuPerSqFt = spec.btuPerSqFt;
  } else if (resolvedState) {
    climateZoneNumber = resolvedState.primaryClimateZone;
    ieccLabel = resolvedState.ieccZone;
    zoneTier = resolvedState.zoneTier;
    winterDesignF = resolvedState.winterDesignF;
    baseBtuPerSqFt = resolvedState.btuPerSqFtBase;
  } else {
    climateZoneNumber = NATIONAL_DEFAULTS.primaryClimateZone;
    ieccLabel = NATIONAL_DEFAULTS.ieccZone;
    zoneTier = NATIONAL_DEFAULTS.zoneTier;
    winterDesignF = NATIONAL_DEFAULTS.winterDesignF;
    baseBtuPerSqFt = NATIONAL_DEFAULTS.btuPerSqFtBase;
  }

  const coldClimateUnitRecommended =
    climateZoneNumber >= 5 || zoneTier === 'cool' || zoneTier === 'cold';
  const efficiencyTier: EfficiencyTier =
    input.efficiencyTier ?? (coldClimateUnitRecommended ? 'cold-climate' : 'standard');

  const insFactor = INSULATION_MULTIPLIER[insulation];
  const ceilingFactor = computeCeilingMultiplier(ceilingHeightFt);

  const estimatedLoadBtuHr = Math.round(
    squareFeet * baseBtuPerSqFt * insFactor * ceilingFactor
  );
  const recommendedTonnage = Math.max(
    1.5,
    Math.round((estimatedLoadBtuHr / 12000) * 2) / 2
  );
  const ratedCapacityBtuHr = recommendedTonnage * 12000;

  const effMult = efficiencyTier === 'cold-climate' ? 1.16 : 1.0;
  const laborFactor = 0.55 + 0.45 * costIndex;

  const ductedLow = (4600 + recommendedTonnage * 1550) * effMult * laborFactor;
  const ductedHigh = (7200 + recommendedTonnage * 2300) * effMult * laborFactor;

  const ductlessLow = (2800 + recommendedTonnage * 2200) * effMult * laborFactor;
  const ductlessHigh = (4500 + recommendedTonnage * 3200) * effMult * laborFactor;

  const calculatorUrl = resolvedState
    ? `https://exteriorestimator.com/states/${resolvedState.slug}`
    : 'https://exteriorestimator.com/heat-pump-sizing-calculator';

  return {
    inputs: {
      squareFeet: roundTo(squareFeet, 0),
      insulation,
      ceilingHeightFt: roundTo(ceilingHeightFt, 1),
      efficiencyTier,
    },
    climate: {
      climateZoneNumber,
      ieccLabel,
      zoneTier,
      winterDesignF,
      baseBtuPerSqFt,
      coldClimateUnitRecommended,
    },
    sizing: {
      estimatedLoadBtuHr,
      loadRangeBtuHr: {
        low: Math.round(estimatedLoadBtuHr * 0.9),
        high: Math.round(estimatedLoadBtuHr * 1.1),
      },
      recommendedTonnage,
      ratedCapacityBtuHr,
      multiSystemNote:
        recommendedTonnage > 5
          ? 'Loads above 5 tons typically require two smaller heat pump systems or a multi-zone variable-capacity setup.'
          : null,
    },
    location: {
      scope: resolvedState ? 'state' : 'national',
      stateName: resolvedState?.name ?? 'US National Average',
      stateAbbr: resolvedState?.abbr ?? null,
      region: resolvedState?.region ?? null,
      costIndex,
      electricityCentsKwh:
        resolvedState?.electricityCentsKwh ?? NATIONAL_DEFAULTS.electricityCentsKwh,
    },
    installedCost2026: {
      ducted: {
        low: roundCurrency(ductedLow),
        mid: roundCurrency((ductedLow + ductedHigh) / 2),
        high: roundCurrency(ductedHigh),
        currency: 'USD',
      },
      ductlessMiniSplit: {
        low: roundCurrency(ductlessLow),
        mid: roundCurrency((ductlessLow + ductlessHigh) / 2),
        high: roundCurrency(ductlessHigh),
        currency: 'USD',
      },
      federalIra25cMaxCreditUsd: 2000,
    },
    calculatorUrl,
  };
}
