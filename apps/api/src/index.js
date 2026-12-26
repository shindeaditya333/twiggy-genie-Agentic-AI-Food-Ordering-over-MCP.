import dns from 'node:dns';
dns.setDefaultResultOrder('ipv4first');

import { createApp } from './app.js';
import { env } from './config/env.js';
import { prisma } from './db/prisma.js';
import { startOrderStatusSimulator } from './services/commerce.js';

const app = createApp();
const simulatorTimer = startOrderStatusSimulator();

const server = app.listen(env.port, () => {
  console.log(`Twiggy Genie API + MCP server listening on http://localhost:${env.port}`);
  console.log(`MCP Streamable HTTP endpoint: http://localhost:${env.port}/mcp`);
});

async function shutdown(signal) {
  console.log(`\nReceived ${signal}, shutting down gracefully...`);
  if (simulatorTimer) clearInterval(simulatorTimer);
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));

