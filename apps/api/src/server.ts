import { createApp } from './app';
import { env } from './config/env';
import { logger } from './lib/logger';
import { prisma } from './lib/prisma';
import { closeQueues } from './services/queueService';

const app = createApp();
const server = app.listen(env.API_PORT, () => {
  logger.info(`SupplySphere API listening on port ${env.API_PORT}`);
});

async function shutdown(signal: string) {
  logger.info(`Received ${signal}; shutting down gracefully...`);
  server.close(async () => {
    await closeQueues();
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
