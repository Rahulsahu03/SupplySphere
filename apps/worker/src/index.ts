import dotenv from 'dotenv';
import path from 'path';
import { Worker, Job } from 'bullmq';
import IORedis from 'ioredis';
import { PrismaClient } from '@prisma/client';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const prisma = new PrismaClient();
const REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6379';

const connection = new IORedis(REDIS_URL, {
  maxRetriesPerRequest: null,
});

async function processIntegrationJob(job: Job) {
  const exec = await prisma.jobExecution.create({
    data: {
      jobName: job.name,
      queueName: 'integrations',
      bullJobId: job.id ? String(job.id) : null,
      status: 'RUNNING',
      attempts: job.attemptsMade + 1,
      payload: job.data,
    },
  });

  try {
    const { integrationEventId } = job.data as { integrationEventId?: string };
    if (integrationEventId) {
      await prisma.integrationEvent.update({
        where: { id: integrationEventId },
        data: { status: 'PROCESSED', attempts: { increment: 1 } },
      });
    }

    await prisma.jobExecution.update({
      where: { id: exec.id },
      data: {
        status: 'COMPLETED',
        result: { processedAt: new Date().toISOString() },
        completedAt: new Date(),
      },
    });
    return { ok: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await prisma.jobExecution.update({
      where: { id: exec.id },
      data: { status: 'FAILED', errorMsg: msg.slice(0, 480), completedAt: new Date() },
    });
    throw err;
  }
}

async function processNotificationJob(job: Job) {
  const { roleTarget, category, severity, title, message } = job.data as {
    roleTarget?: string;
    category: string;
    severity: string;
    title: string;
    message: string;
  };
  await prisma.notification.create({
    data: {
      roleTarget: roleTarget ?? null,
      category: category || 'SYSTEM',
      severity: severity || 'INFO',
      title: title || 'System Notification',
      message: message || '',
    },
  });
  return { notified: true };
}

const integrationWorker = new Worker('integrations', processIntegrationJob, { connection });
const notificationWorker = new Worker('notifications', processNotificationJob, { connection });

integrationWorker.on('completed', (job) => {
  console.log(JSON.stringify({ level: 'info', worker: 'integrations', jobId: job.id, status: 'completed' }));
});
integrationWorker.on('failed', (job, err) => {
  console.error(JSON.stringify({ level: 'error', worker: 'integrations', jobId: job?.id, error: err.message }));
});

console.log('SupplySphere BullMQ workers started (integrations, notifications).');

async function shutdown(signal: string) {
  console.log(`Worker received ${signal}, closing gracefully...`);
  await integrationWorker.close();
  await notificationWorker.close();
  await connection.quit();
  await prisma.$disconnect();
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
