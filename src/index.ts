#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createExteriorEstimatorServer } from './server.js';

async function main() {
  const server = createExteriorEstimatorServer();
  const transport = new StdioServerTransport();

  const shutdown = async () => {
    await server.close();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  await server.connect(transport);
}

main().catch((error) => {
  console.error('Fatal error in exterior-estimator-mcp:', error);
  process.exit(1);
});
