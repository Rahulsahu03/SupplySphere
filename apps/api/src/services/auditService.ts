import { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';

export interface AuditInput {
  userId?: string | null;
  action: string;
  entityType: string;
  entityId: string;
  beforeData?: unknown;
  afterData?: unknown;
  requestId?: string;
}

export async function recordAudit(
  input: AuditInput,
  tx?: Prisma.TransactionClient
) {
  const client = tx ?? prisma;
  return client.auditLog.create({
    data: {
      userId: input.userId ?? null,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      beforeData: input.beforeData !== undefined ? (input.beforeData as Prisma.InputJsonValue) : Prisma.JsonNull,
      afterData: input.afterData !== undefined ? (input.afterData as Prisma.InputJsonValue) : Prisma.JsonNull,
      requestId: input.requestId ?? null,
    },
  });
}
