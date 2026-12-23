import { Queue } from 'bullmq';
import IORedis from 'ioredis';
import { env } from '../config/env';
import { logger } from '../lib/logger';

let connection: IORedis | null = null;
let integrationQueue: Queue | null = null;
let notificationQueue: Queue | null = null;

function getConnection() {
  if (!connection) {
    connection = new IORedis(env.REDIS_URL, {
      maxRetriesPerRequest: null,
      lazyConnect: true,
      enableOfflineQueue: false,
    });
    connection.on('error', (err) => {
      logger.warn('Redis connection warning', { error: err.message });
    });
  }
  return connection;
}

export async function enqueueJob(queueName: 'integrations' | 'notifications', jobName: string, payload: Record<string, unknown>) {
  try {
    const conn = getConnection();
    if (queueName === 'integrations') {
      if (!integrationQueue) integrationQueue = new Queue('integrations', { connection: conn });
      return await integrationQueue.add(jobName, payload, {
        attempts: 3,
        backoff: { type: 'exponential', delay: 1000 },
        removeOnComplete: 100,
        removeOnFail: 200,
      });
    } else {
      if (!notificationQueue) notificationQueue = new Queue('notifications', { connection: conn });
      return await notificationQueue.add(jobName, payload, {
        attempts: 3,
        backoff: { type: 'exponential', delay: 1000 },
        removeOnComplete: 100,
        removeOnFail: 200,
      });
    }
  } catch (err) {
    logger.warn('Queue enqueue skipped (Redis unavailable)', { queueName, jobName, error: (err as Error).message });
    return null;
  }
}

export async function closeQueues() {
  await integrationQueue?.close();
  await notificationQueue?.close();
  await connection?.quit();
}
