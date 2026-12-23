import crypto from 'crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { ConflictError } from '../lib/errors';

export function hashPayload(payload: unknown): string {
  return crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex');
}

export async function checkIdempotency(key: string, endpoint: string, payload: unknown) {
  const requestHash = hashPayload(payload);
  const existing = await prisma.idempotencyKey.findUnique({ where: { key } });
  if (!existing) {
    return { hit: false as const, requestHash };
  }
  if (existing.endpoint !== endpoint || existing.requestHash !== requestHash) {
    throw new ConflictError('Idempotency key already used with a different request payload');
  }
  return {
    hit: true as const,
    responseCode: existing.responseCode,
    responseBody: existing.responseBody,
  };
}

export async function saveIdempotency(
  key: string,
  endpoint: string,
  requestHash: string,
  responseCode: number,
  responseBody: unknown,
  tx?: Prisma.TransactionClient
) {
  const client = tx ?? prisma;
  return client.idempotencyKey.create({
    data: {
      key,
      endpoint,
      requestHash,
      responseCode,
      responseBody: responseBody as Prisma.InputJsonValue,
    },
  });
}
