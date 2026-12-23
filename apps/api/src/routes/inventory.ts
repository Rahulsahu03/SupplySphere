import { Router } from 'express';
import Decimal from 'decimal.js';
import { stockAdjustmentSchema, stockTransferSchema } from '@supplysphere/validation';
import { prisma } from '../lib/prisma';
import { authenticate, requirePermission, assertWarehouseScope } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { checkIdempotency, saveIdempotency } from '../services/idempotencyService';
import { applyStockMutation } from '../services/ledgerService';
import { recordAudit } from '../services/auditService';

const router = Router();
router.use(authenticate);

router.get('/', requirePermission('inventory:read'), async (req, res, next) => {
  try {
    const warehouseId = req.query.warehouseId ? String(req.query.warehouseId) : undefined;
    const itemId = req.query.itemId ? String(req.query.itemId) : undefined;

    const where: Record<string, unknown> = {};
    if (warehouseId) {
      assertWarehouseScope(req.user!, warehouseId);
      where.warehouseId = warehouseId;
    } else if (req.user!.warehouseIds.length > 0 && req.user!.role !== 'FINANCE_OFFICER') {
      where.warehouseId = { in: req.user!.warehouseIds };
    }
    if (itemId) where.itemId = itemId;

    const balances = await prisma.inventoryBalance.findMany({
      where,
      include: {
        warehouse: { select: { id: true, code: true, name: true } },
        bin: { select: { id: true, code: true, zone: true } },
        item: { select: { id: true, sku: true, name: true, itemType: true, reorderPoint: true, standardCost: true, baseUnit: { select: { code: true } } } },
      },
      orderBy: [{ item: { sku: 'asc' } }, { batchNumber: 'asc' }],
    });

    const enriched = balances.map((b) => {
      const onHand = new Decimal(b.onHandQty.toString());
      const reserved = new Decimal(b.reservedQty.toString());
      const available = onHand.sub(reserved);
      return {
        ...b,
        availableQty: available.toFixed(4),
        isLowStock: available.lte(new Decimal(b.item.reorderPoint.toString())),
      };
    });

    res.json({ success: true, data: enriched, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

router.post('/adjust', requirePermission('inventory:adjust'), validateBody(stockAdjustmentSchema), async (req, res, next) => {
  try {
    const { warehouseId, binId, itemId, quantityDelta, reason, batchNumber, idempotencyKey } = req.body;
    assertWarehouseScope(req.user!, warehouseId);

    const idem = await checkIdempotency(idempotencyKey, 'POST /api/v1/inventory/adjust', req.body);
    if (idem.hit) return res.status(idem.responseCode).json(idem.responseBody);

    const delta = new Decimal(quantityDelta);
    const movementType = delta.gt(0) ? 'ADJUSTMENT_IN' : 'ADJUSTMENT_OUT';

    const result = await prisma.$transaction(async (tx) => {
      const mutation = await applyStockMutation(tx, {
        warehouseId,
        binId,
        itemId,
        batchNumber,
        onHandDelta: delta,
        movementType,
        referenceType: 'STOCK_ADJUSTMENT',
        referenceId: idempotencyKey,
        idempotencyKey: `adj-${idempotencyKey}`,
        notes: reason,
        userId: req.user!.id,
      });

      await recordAudit(
        {
          userId: req.user!.id,
          action: 'STOCK_ADJUSTED',
          entityType: 'InventoryBalance',
          entityId: mutation.balance.id,
          afterData: { warehouseId, binId, itemId, quantityDelta: delta.toFixed(4), reason },
          requestId: req.requestId,
        },
        tx
      );

      const responseBody = { success: true, data: mutation, requestId: req.requestId };
      await saveIdempotency(idempotencyKey, 'POST /api/v1/inventory/adjust', idem.requestHash, 200, responseBody, tx);
      return responseBody;
    });

    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.post('/transfer', requirePermission('inventory:transfer'), validateBody(stockTransferSchema), async (req, res, next) => {
  try {
    const { sourceWarehouseId, sourceBinId, targetWarehouseId, targetBinId, itemId, quantity, batchNumber, idempotencyKey } = req.body;
    assertWarehouseScope(req.user!, sourceWarehouseId);

    const idem = await checkIdempotency(idempotencyKey, 'POST /api/v1/inventory/transfer', req.body);
    if (idem.hit) return res.status(idem.responseCode).json(idem.responseBody);

    const qty = new Decimal(quantity);

    const result = await prisma.$transaction(async (tx) => {
      const outMutation = await applyStockMutation(tx, {
        warehouseId: sourceWarehouseId,
        binId: sourceBinId,
        itemId,
        batchNumber,
        onHandDelta: qty.neg(),
        movementType: 'TRANSFER_OUT',
        referenceType: 'STOCK_TRANSFER',
        referenceId: idempotencyKey,
        idempotencyKey: `xfer-out-${idempotencyKey}`,
        notes: `Transfer to warehouse ${targetWarehouseId} bin ${targetBinId}`,
        userId: req.user!.id,
      });

      const inMutation = await applyStockMutation(tx, {
        warehouseId: targetWarehouseId,
        binId: targetBinId,
        itemId,
        batchNumber,
        onHandDelta: qty,
        movementType: 'TRANSFER_IN',
        referenceType: 'STOCK_TRANSFER',
        referenceId: idempotencyKey,
        idempotencyKey: `xfer-in-${idempotencyKey}`,
        notes: `Transfer from warehouse ${sourceWarehouseId} bin ${sourceBinId}`,
        userId: req.user!.id,
      });

      await recordAudit(
        {
          userId: req.user!.id,
          action: 'STOCK_TRANSFERRED',
          entityType: 'InventoryBalance',
          entityId: outMutation.balance.id,
          afterData: { sourceWarehouseId, targetWarehouseId, itemId, quantity: qty.toFixed(4) },
          requestId: req.requestId,
        },
        tx
      );

      const responseBody = { success: true, data: { out: outMutation, in: inMutation }, requestId: req.requestId };
      await saveIdempotency(idempotencyKey, 'POST /api/v1/inventory/transfer', idem.requestHash, 200, responseBody, tx);
      return responseBody;
    });

    res.json(result);
  } catch (err) {
    next(err);
  }
});

export default router;
