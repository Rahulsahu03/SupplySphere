import { Router } from 'express';
import Decimal from 'decimal.js';
import { createDispatchOrderSchema } from '@supplysphere/validation';
import { prisma } from '../lib/prisma';
import { authenticate, requirePermission, assertWarehouseScope } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { BadRequestError, ConflictError, NotFoundError } from '../lib/errors';
import { checkIdempotency, saveIdempotency } from '../services/idempotencyService';
import { applyStockMutation } from '../services/ledgerService';
import { recordAudit } from '../services/auditService';

const router = Router();
router.use(authenticate);

router.get('/', requirePermission('dispatch:read'), async (req, res, next) => {
  try {
    const dispatches = await prisma.dispatchOrder.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        warehouse: { select: { code: true, name: true } },
        lines: { include: { batch: { include: { item: { select: { sku: true, name: true } } } }, bin: { select: { code: true } } } },
      },
    });
    res.json({ success: true, data: dispatches, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

router.post('/', requirePermission('dispatch:write'), validateBody(createDispatchOrderSchema), async (req, res, next) => {
  try {
    const { warehouseId, customerName, destinationAddress, carrierName, idempotencyKey, lines } = req.body;
    assertWarehouseScope(req.user!, warehouseId);

    const idem = await checkIdempotency(idempotencyKey, 'POST /api/v1/dispatch', req.body);
    if (idem.hit) return res.status(idem.responseCode).json(idem.responseBody);

    const result = await prisma.$transaction(async (tx) => {
      for (const line of lines) {
        const batch = await tx.productionBatch.findUnique({ where: { id: line.batchId } });
        if (!batch) throw new NotFoundError(`Batch ${line.batchId} not found`);

        // Critical Business Rule: Prevent dispatch of quality-held, pending, or rejected batches
        if (batch.qualityStatus !== 'RELEASED') {
          throw new ConflictError(
            `Batch ${batch.batchNumber} cannot be dispatched because quality status is ${batch.qualityStatus}. Only RELEASED batches may be dispatched.`
          );
        }

        const reqQty = new Decimal(line.quantity);
        const remaining = new Decimal(batch.quantity.toString()).sub(new Decimal(batch.dispatchedQty.toString()));
        if (reqQty.gt(remaining)) {
          throw new ConflictError(`Dispatch quantity ${reqQty.toFixed(4)} exceeds remaining batch quantity ${remaining.toFixed(4)}`);
        }
      }

      const dispatchNumber = `DSP-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
      const order = await tx.dispatchOrder.create({
        data: {
          dispatchNumber,
          warehouseId,
          customerName,
          destinationAddress,
          carrierName,
          trackingNumber: `TRK-SBX-${Math.floor(100000 + Math.random() * 900000)}`,
          status: 'PACKED',
          idempotencyKey,
          dispatchedById: req.user!.id,
          lines: {
            create: lines.map((l: { batchId: string; binId: string; quantity: string }) => ({
              batchId: l.batchId,
              binId: l.binId,
              quantity: l.quantity,
            })),
          },
        },
        include: { lines: true },
      });

      const responseBody = { success: true, data: order, requestId: req.requestId };
      await saveIdempotency(idempotencyKey, 'POST /api/v1/dispatch', idem.requestHash, 201, responseBody, tx);
      return responseBody;
    });

    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

router.post('/:id/confirm', requirePermission('dispatch:write'), async (req, res, next) => {
  try {
    const result = await prisma.$transaction(async (tx) => {
      const order = await tx.dispatchOrder.findUnique({
        where: { id: String(req.params.id) },
        include: { lines: { include: { batch: true } } },
      });
      if (!order) throw new NotFoundError('Dispatch order not found');
      if (order.status === 'DISPATCHED') return order;
      if (order.status !== 'PACKED' && order.status !== 'PENDING') {
        throw new BadRequestError(`Cannot confirm dispatch in status ${order.status}`);
      }

      for (const line of order.lines) {
        if (line.batch.qualityStatus !== 'RELEASED') {
          throw new ConflictError(`Batch ${line.batch.batchNumber} is no longer RELEASED (status: ${line.batch.qualityStatus})`);
        }
        await applyStockMutation(tx, {
          warehouseId: order.warehouseId,
          binId: line.binId,
          itemId: line.batch.itemId,
          batchNumber: line.batch.batchNumber,
          onHandDelta: new Decimal(line.quantity.toString()).neg(),
          movementType: 'DISPATCH',
          referenceType: 'DISPATCH_ORDER',
          referenceId: order.id,
          idempotencyKey: `dsp-${order.id}-${line.id}`,
          notes: `Dispatched to ${order.customerName} (${order.trackingNumber})`,
          userId: req.user!.id,
        });

        await tx.productionBatch.update({
          where: { id: line.batchId },
          data: {
            dispatchedQty: new Decimal(line.batch.dispatchedQty.toString())
              .add(new Decimal(line.quantity.toString()))
              .toFixed(4),
          },
        });
      }

      const updated = await tx.dispatchOrder.update({
        where: { id: order.id },
        data: { status: 'DISPATCHED', dispatchedAt: new Date() },
      });

      await recordAudit(
        {
          userId: req.user!.id,
          action: 'DISPATCH_CONFIRMED',
          entityType: 'DispatchOrder',
          entityId: order.id,
          afterData: { dispatchNumber: order.dispatchNumber, trackingNumber: order.trackingNumber },
          requestId: req.requestId,
        },
        tx
      );

      return updated;
    });

    res.json({ success: true, data: result, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

export default router;
