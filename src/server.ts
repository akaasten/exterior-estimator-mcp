import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { calculateAsphaltDriveway } from './calculators/asphalt.js';
import { calculateHeatPumpSizing, type IECCClimateZoneNumber } from './calculators/heatPump.js';
import { calculateConcreteOrGravel } from './calculators/concreteGravel.js';

const READ_ONLY_ANNOTATIONS = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const;

function jsonResult(data: unknown) {
  return {
    content: [
      {
        type: 'text' as const,
        text: JSON.stringify(data, null, 2),
      },
    ],
  };
}

function errorResult(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  return {
    isError: true,
    content: [
      {
        type: 'text' as const,
        text: message,
      },
    ],
  };
}

export function createExteriorEstimatorServer(): McpServer {
  const server = new McpServer({
    name: 'exterior-estimator-mcp',
    version: '1.0.0',
  });

  server.registerTool(
    'estimate_asphalt_driveway',
    {
      title: 'Estimate Asphalt Driveway',
      description:
        'Calculates compacted hot-mix asphalt tonnage (145 lb/ft3 + 5-10% waste), cubic yards, crushed stone base gravel tonnage, and 2026 US installed cost range (low/mid/high) adjusted by optional US state regional cost index and freeze-thaw sub-base rules.',
      inputSchema: {
        lengthFt: z.number().positive().max(5000).describe('Driveway or paving length in feet.'),
        widthFt: z.number().positive().max(5000).describe('Driveway or paving width in feet.'),
        thicknessInches: z
          .number()
          .min(1)
          .max(12)
          .optional()
          .describe('Compacted asphalt thickness in inches (default 3 for driveway, 4 for parking-lot, 2 for resurface).'),
        projectType: z
          .enum(['driveway', 'parking-lot', 'resurface'])
          .optional()
          .describe('Project scope (default: driveway).'),
        wastePercent: z
          .number()
          .min(0)
          .max(25)
          .optional()
          .describe('Hot-mix waste and compaction buffer percentage, typically 5 to 10 (default: 7.5).'),
        baseGravelDepthInches: z
          .number()
          .min(0)
          .max(24)
          .optional()
          .describe('Compacted aggregate base depth in inches (default: 0 for resurface, 6 in freeze-thaw states, 4 otherwise).'),
        state: z
          .string()
          .optional()
          .describe('Optional US state name, 2-letter abbreviation (e.g. "TX"), or slug (e.g. "new-york").'),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async (args) => {
      try {
        const result = calculateAsphaltDriveway(args);
        return jsonResult(result);
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  server.registerTool(
    'estimate_heat_pump_sizing',
    {
      title: 'Estimate Heat Pump Sizing & Cost',
      description:
        'Calculates recommended heating and cooling load in BTU/hr and system tonnage (1.5 to 5+ tons) from conditioned square footage, IECC climate zone (1 to 7) or US state, insulation quality, and ceiling height, plus 2026 US installed cost ranges for ducted vs ductless mini-split systems.',
      inputSchema: {
        squareFeet: z
          .number()
          .min(200)
          .max(25000)
          .describe('Conditioned living area in square feet.'),
        climateZone: z
          .number()
          .int()
          .min(1)
          .max(7)
          .optional()
          .describe('Optional IECC climate zone (1 = very hot/humid through 7 = very cold). Derived from state if omitted.'),
        state: z
          .string()
          .optional()
          .describe('Optional US state name, 2-letter code, or slug used for regional cost multiplier and default IECC climate zone.'),
        insulation: z
          .enum(['poor', 'average', 'good'])
          .optional()
          .describe('Envelope insulation quality: poor, average, or good (default: average).'),
        ceilingHeightFt: z
          .number()
          .min(7)
          .max(20)
          .optional()
          .describe('Average ceiling height in feet (default: 8).'),
        efficiencyTier: z
          .enum(['standard', 'cold-climate'])
          .optional()
          .describe('Equipment tier (defaults to cold-climate in IECC zones 5-7, standard in zones 1-4).'),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async (args) => {
      try {
        const result = calculateHeatPumpSizing({
          ...args,
          climateZone: args.climateZone as IECCClimateZoneNumber | undefined,
        });
        return jsonResult(result);
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  server.registerTool(
    'estimate_concrete_gravel',
    {
      title: 'Estimate Concrete Slab or Gravel Driveway',
      description:
        'Calculates cubic yards, premix bags or aggregate tons, dump truck / ready-mix allowances, and 2026 US installed cost range for concrete slabs (4 to 6 in typical) or gravel driveways (with compaction factor), adjusted by optional US state multiplier.',
      inputSchema: {
        material: z
          .enum(['concrete', 'gravel'])
          .describe('Select "concrete" for poured slabs/patios/driveways or "gravel" for stone driveways/paths.'),
        lengthFt: z.number().positive().max(5000).describe('Project length in feet.'),
        widthFt: z.number().positive().max(5000).describe('Project width in feet.'),
        thicknessInches: z
          .number()
          .min(1)
          .max(36)
          .optional()
          .describe('Slab thickness or compacted stone depth in inches (default: 4; typical concrete slabs 4 to 6 in).'),
        wastePercent: z
          .number()
          .min(0)
          .max(25)
          .optional()
          .describe('Concrete only: subgrade and spill waste percentage (default: 10).'),
        compactionFactor: z
          .number()
          .min(1)
          .max(1.5)
          .optional()
          .describe('Gravel only: loose-to-compacted volume multiplier (default: 1.20 for 20% compaction allowance).'),
        aggregateType: z
          .enum([
            'crushed-limestone',
            '57-stone',
            'pea-gravel',
            'river-rock',
            'decomposed-granite',
          ])
          .optional()
          .describe('Gravel only: stone aggregate type (default: crushed-limestone).'),
        state: z
          .string()
          .optional()
          .describe('Optional US state name, 2-letter abbreviation (e.g. "OH"), or slug.'),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async (args) => {
      try {
        const result = calculateConcreteOrGravel(args);
        return jsonResult(result);
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  return server;
}
