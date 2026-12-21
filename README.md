# exterior-estimator-mcp

Model Context Protocol (MCP) server for US exterior home improvement estimates. Provides deterministic material volume, HVAC load sizing, and 2026 installed cost ranges adjusted across all 50 US states.

Powered by the calculation models behind the free interactive calculators at [exteriorestimator.com](https://exteriorestimator.com).

## Tools

| Tool | What it calculates | Interactive Web Calculator |
| --- | --- | --- |
| `estimate_asphalt_driveway` | Compacted hot-mix asphalt tonnage (145 lb/ft3 + 5 to 10% waste), cubic yards, base gravel tonnage, and 2026 installed cost range (low/mid/high) | [Asphalt Calculator](https://exteriorestimator.com/asphalt-calculator) |
| `estimate_heat_pump_sizing` | Heating/cooling load in BTU/hr, recommended tonnage (1.5 to 5+ tons) by IECC climate zone (1 to 7) or US state, insulation, and ceiling height, plus 2026 ducted vs ductless mini-split installed costs | [Heat Pump Sizing Calculator](https://exteriorestimator.com/heat-pump-sizing-calculator) |
| `estimate_concrete_gravel` | Cubic yards, 60-lb and 80-lb premix bags or crushed stone tons (with compaction factor), dump truck loads, and 2026 installed cost range | [Concrete](https://exteriorestimator.com/concrete-slab-calculator) & [Gravel](https://exteriorestimator.com/gravel-calculator) |

All three tools support an optional `state` parameter accepting any US state full name (e.g. `"Texas"`), 2-letter abbreviation (e.g. `"TX"`), or slug (e.g. `"new-york"`). When omitted, calculations use US national averages (`costIndex: 1.0`).

## Installation & MCP Configuration

### Claude Desktop

Add this server to your `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "exterior-estimator": {
      "command": "npx",
      "args": ["-y", "exterior-estimator-mcp"]
    }
  }
}
```

### Cursor

Add to `.cursor/mcp.json` in your project or global Cursor MCP settings:

```json
{
  "mcpServers": {
    "exterior-estimator": {
      "command": "npx",
      "args": ["-y", "exterior-estimator-mcp"]
    }
  }
}
```

### Running from a local clone

```bash
git clone https://github.com/akaasten/exterior-estimator-mcp.git
cd exterior-estimator-mcp
npm install
npm run build
```

Then point your MCP client to the built binary:

```json
{
  "mcpServers": {
    "exterior-estimator": {
      "command": "node",
      "args": ["/absolute/path/to/exterior-estimator-mcp/dist/index.js"]
    }
  }
}
```

## Tool Examples

### 1. `estimate_asphalt_driveway`

Input:

```json
{
  "lengthFt": 40,
  "widthFt": 20,
  "thicknessInches": 3,
  "projectType": "driveway",
  "wastePercent": 7.5,
  "state": "NY"
}
```

Output:

```json
{
  "projectType": "driveway",
  "dimensions": {
    "lengthFt": 40,
    "widthFt": 20,
    "thicknessInches": 3,
    "areaSqFt": 800
  },
  "asphalt": {
    "densityLbPerCuFt": 145,
    "compactedVolumeCuFt": 200,
    "cubicYards": 7.41,
    "rawTons": 14.5,
    "wastePercent": 7.5,
    "totalTons": 15.59
  },
  "baseGravel": {
    "depthInches": 6,
    "cubicYards": 14.81,
    "tons": 21.48,
    "densityTonsPerCuYd": 1.45
  },
  "location": {
    "scope": "state",
    "stateName": "New York",
    "stateAbbr": "NY",
    "region": "Northeast",
    "costIndex": 1.26,
    "freezeThawSubBaseApplied": true
  },
  "materialOnlyCost2026": {
    "low": 1871,
    "mid": 2227,
    "high": 2583,
    "currency": "USD"
  },
  "installedCost2026": {
    "low": 4434,
    "mid": 6104,
    "high": 7773,
    "perSqFtLow": 5.54,
    "perSqFtMid": 7.63,
    "perSqFtHigh": 9.72,
    "currency": "USD"
  },
  "calculatorUrl": "https://exteriorestimator.com/states/new-york"
}
```

### 2. `estimate_heat_pump_sizing`

Input:

```json
{
  "squareFeet": 1800,
  "climateZone": 5,
  "insulation": "average",
  "ceilingHeightFt": 9,
  "state": "CO"
}
```

Output highlights:
- `estimatedLoadBtuHr`: `71928` BTU/hr
- `recommendedTonnage`: `6` tons (`ratedCapacityBtuHr`: `72000`)
- `installedCost2026.ducted`: low/mid/high USD adjusted by Colorado's `1.05` cost index
- `installedCost2026.ductlessMiniSplit`: low/mid/high USD comparison

### 3. `estimate_concrete_gravel`

Concrete slab input:

```json
{
  "material": "concrete",
  "lengthFt": 20,
  "widthFt": 20,
  "thicknessInches": 4,
  "wastePercent": 10,
  "state": "OH"
}
```

Gravel driveway input:

```json
{
  "material": "gravel",
  "lengthFt": 40,
  "widthFt": 12,
  "thicknessInches": 4,
  "compactionFactor": 1.2,
  "aggregateType": "crushed-limestone",
  "state": "TX"
}
```

## Development

```bash
npm run build   # Compile TypeScript to dist/
npm test        # Run node:test suite across calculators, 50-state table, and MCP transport
```

## License

MIT (c) 2026 [ExteriorEstimator.com](https://exteriorestimator.com)
