import {
  NATIONAL_DEFAULTS,
  resolveState,
  roundCurrency,
  roundTo,
  type StateCostProfile,
} from '../data/states.js';

export type AsphaltProjectType = 'driveway' | 'parking-lot' | 'resurface';

export interface AsphaltEstimateInput {
  lengthFt: number;
  widthFt: number;
  thicknessInches?: number;
  projectType?: AsphaltProjectType;
  wastePercent?: number;
  baseGravelDepthInches?: number;
  state?: string;
}

export interface AsphaltEstimateResult {
  projectType: AsphaltProjectType;
  dimensions: {
    lengthFt: number;
    widthFt: number;
    thicknessInches: number;
    areaSqFt: number;
  };
  asphalt: {
    densityLbPerCuFt: number;
    compactedVolumeCuFt: number;
    cubicYards: number;
    rawTons: number;
    wastePercent: number;
    totalTons: number;
  };
  baseGravel: {
    depthInches: number;
    cubicYards: number;
    tons: number;
    densityTonsPerCuYd: number;
  };
  location: {
    scope: 'state' | 'national';
    stateName: string;
    stateAbbr: string | null;
    region: string | null;
    costIndex: number;
    freezeThawSubBaseApplied: boolean;
  };
  materialOnlyCost2026: {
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

export const ASPHALT_DENSITY_LB_PER_CU_FT = 145;
const CRUSHED_BASE_TONS_PER_CU_YD = 1.45;

const PROJECT_TYPE_LABOR_SCALE: Record<AsphaltProjectType, number> = {
  driveway: 1.0,
  'parking-lot': 0.94,
  resurface: 0.7,
};

export function calculateAsphaltDriveway(
  input: AsphaltEstimateInput
): AsphaltEstimateResult {
  const lengthFt = input.lengthFt;
  const widthFt = input.widthFt;
  const projectType: AsphaltProjectType = input.projectType ?? 'driveway';
  const defaultThickness =
    projectType === 'parking-lot' ? 4 : projectType === 'resurface' ? 2 : 3;
  const thicknessInches = input.thicknessInches ?? defaultThickness;
  const wastePercent = input.wastePercent ?? 7.5;

  const resolvedState: StateCostProfile | undefined = resolveState(input.state);
  const costIndex = resolvedState?.costIndex ?? NATIONAL_DEFAULTS.costIndex;
  const freezeThaw = resolvedState?.freezeThaw ?? NATIONAL_DEFAULTS.freezeThaw;

  const defaultBaseDepth =
    projectType === 'resurface' ? 0 : freezeThaw ? 6 : 4;
  const baseGravelDepthInches = input.baseGravelDepthInches ?? defaultBaseDepth;

  const areaSqFt = lengthFt * widthFt;
  const compactedVolumeCuFt = areaSqFt * (thicknessInches / 12);
  const cubicYards = compactedVolumeCuFt / 27;
  const rawTons = (compactedVolumeCuFt * ASPHALT_DENSITY_LB_PER_CU_FT) / 2000;
  const totalTons = rawTons * (1 + wastePercent / 100);

  const baseGravelCuFt = areaSqFt * (baseGravelDepthInches / 12);
  const baseGravelCubicYards = baseGravelCuFt / 27;
  const baseGravelTons = baseGravelCubicYards * CRUSHED_BASE_TONS_PER_CU_YD;

  const matFactor = 0.45 + 0.55 * costIndex;
  const materialLow = totalTons * 105 * matFactor;
  const materialHigh = totalTons * 145 * matFactor;

  const baseSqFtLow =
    resolvedState?.avgAsphaltPerSqFt.low ?? NATIONAL_DEFAULTS.avgAsphaltPerSqFt.low;
  const baseSqFtHigh =
    resolvedState?.avgAsphaltPerSqFt.high ?? NATIONAL_DEFAULTS.avgAsphaltPerSqFt.high;

  const thicknessScale = 0.55 + 0.45 * (thicknessInches / 3);
  const typeScale = PROJECT_TYPE_LABOR_SCALE[projectType];
  const freezeSubBaseAdder =
    freezeThaw && projectType !== 'resurface' ? 0.55 * costIndex : 0;

  const installedLow =
    areaSqFt * (baseSqFtLow * thicknessScale * typeScale + freezeSubBaseAdder);
  const installedHigh =
    areaSqFt * (baseSqFtHigh * thicknessScale * typeScale + freezeSubBaseAdder * 1.25);
  const installedMid = (installedLow + installedHigh) / 2;

  const calculatorUrl = resolvedState
    ? `https://exteriorestimator.com/states/${resolvedState.slug}`
    : 'https://exteriorestimator.com/asphalt-calculator';

  return {
    projectType,
    dimensions: {
      lengthFt: roundTo(lengthFt, 2),
      widthFt: roundTo(widthFt, 2),
      thicknessInches: roundTo(thicknessInches, 2),
      areaSqFt: roundTo(areaSqFt, 2),
    },
    asphalt: {
      densityLbPerCuFt: ASPHALT_DENSITY_LB_PER_CU_FT,
      compactedVolumeCuFt: roundTo(compactedVolumeCuFt, 2),
      cubicYards: roundTo(cubicYards, 2),
      rawTons: roundTo(rawTons, 2),
      wastePercent: roundTo(wastePercent, 2),
      totalTons: roundTo(totalTons, 2),
    },
    baseGravel: {
      depthInches: roundTo(baseGravelDepthInches, 2),
      cubicYards: roundTo(baseGravelCubicYards, 2),
      tons: roundTo(baseGravelTons, 2),
      densityTonsPerCuYd: CRUSHED_BASE_TONS_PER_CU_YD,
    },
    location: {
      scope: resolvedState ? 'state' : 'national',
      stateName: resolvedState?.name ?? 'US National Average',
      stateAbbr: resolvedState?.abbr ?? null,
      region: resolvedState?.region ?? null,
      costIndex,
      freezeThawSubBaseApplied: freezeThaw && projectType !== 'resurface',
    },
    materialOnlyCost2026: {
      low: roundCurrency(materialLow),
      mid: roundCurrency((materialLow + materialHigh) / 2),
      high: roundCurrency(materialHigh),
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
    calculatorUrl,
  };
}
