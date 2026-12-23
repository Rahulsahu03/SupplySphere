import { LedgerMovementType, Prisma } from '@prisma/client';
import Decimal from 'decimal.js';
import { ConflictError, BadRequestError } from '../lib/errors';

export interface StockMutationInput {
  warehouseId: string;
  binId: string;
  itemId: string;
  batchNumber?: string;
  onHandDelta?: string | number | Decimal;
  reservedDelta?: string | number | Decimal;
  movementType: LedgerMovementType;
  referenceType: string;
  referenceId: string;
  idempotencyKey?: string;
  notes?: string;
  userId: string;
}

/**
 * Atomically locks the InventoryBalance row with SELECT ... FOR UPDATE inside a PostgreSQL transaction,
 * enforces non-negative inventory and no over-allocation (onHand >= reserved), and appends an immutable StockLedger record.
 */
export async function applyStockMutation(tx: Prisma.TransactionClient, input: StockMutationInput) {
  const batchNumber = input.batchNumber || 'GENERAL';
  const onHandDelta = new Decimal(input.onHandDelta ?? 0);
  const reservedDelta = new Decimal(input.reservedDelta ?? 0);

  // Ensure row exists before FOR UPDATE lock
  await tx.$executeRaw`
    INSERT INTO "InventoryBalance" ("id", "warehouseId", "binId", "itemId", "batchNumber", "onHandQty", "reservedQty", "updatedAt")
    VALUES (gen_random_uuid(), ${input.warehouseId}::uuid, ${input.binId}::uuid, ${input.itemId}::uuid, ${batchNumber}, 0, 0, NOW())
    ON CONFLICT ("warehouseId", "binId", "itemId", "batchNumber") DO NOTHING
  `;

  const lockedRows = await tx.$queryRaw<Array<{ id: string; onHandQty: string; reservedQty: string }>>`
    SELECT "id", "onHandQty"::text, "reservedQty"::text
    FROM "InventoryBalance"
    WHERE "warehouseId" = ${input.warehouseId}::uuid
      AND "binId" = ${input.binId}::uuid
      AND "itemId" = ${input.itemId}::uuid
      AND "batchNumber" = ${batchNumber}
    FOR UPDATE
  `;

  if (lockedRows.length === 0) {
    throw new BadRequestError('Unable to lock inventory balance row');
  }

  const currentOnHand = new Decimal(lockedRows[0].onHandQty);
  const currentReserved = new Decimal(lockedRows[0].reservedQty);

  const nextOnHand = currentOnHand.add(onHandDelta).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
  const nextReserved = currentReserved.add(reservedDelta).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);

  if (nextOnHand.lt(0)) {
    throw new ConflictError(
      `Insufficient on-hand stock for item ${input.itemId} (batch ${batchNumber}). Available: ${currentOnHand.toFixed(4)}, requested change: ${onHandDelta.toFixed(4)}`
    );
  }
  if (nextReserved.lt(0)) {
    throw new ConflictError('Reserved stock cannot become negative');
  }
  if (nextOnHand.lt(nextReserved)) {
    throw new ConflictError(
      `Over-allocation prevented for item ${input.itemId} (batch ${batchNumber}). On-hand: ${nextOnHand.toFixed(4)}, Reserved would be: ${nextReserved.toFixed(4)}`
    );
  }

  const updated = await tx.inventoryBalance.update({
    where: { id: lockedRows[0].id },
    data: {
      onHandQty: nextOnHand.toFixed(4),
      reservedQty: nextReserved.toFixed(4),
    },
  });

  // Ledger records the quantity delta affecting either onHand or reservation
  const ledgerDelta = !onHandDelta.isZero() ? onHandDelta : reservedDelta;
  const ledgerBalance = !onHandDelta.isZero() ? nextOnHand : nextReserved;

  const ledgerEntry = await tx.stockLedger.create({
    data: {
      warehouseId: input.warehouseId,
      binId: input.binId,
      itemId: input.itemId,
      batchNumber,
      movementType: input.movementType,
      quantityDelta: ledgerDelta.toFixed(4),
      balanceAfter: ledgerBalance.toFixed(4),
      referenceType: input.referenceType,
      referenceId: input.referenceId,
      idempotencyKey: input.idempotencyKey ?? null,
      notes: input.notes ?? null,
      createdById: input.userId,
    },
  });

  return { balance: updated, ledgerEntry };
}
