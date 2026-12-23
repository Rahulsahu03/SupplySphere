import { Router } from 'express';
import Decimal from 'decimal.js';
import { createWorkOrderSchema, issueMaterialsSchema, completeWorkOrderSchema } from '@supplysphere/validation';
import { calculateBomRequiredQty, WORK_ORDER_TRANSITIONS, WorkOrderStatus } from '@supplysphere/shared';
import { prisma } from '../lib/prisma';
import { authenticate, requirePermission, assertPlantScope, assertWarehouseScope } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { BadRequestError, ConflictError, NotFoundError } from '../lib/errors';
import { applyStockMutation } from '../services/ledgerService';
import { checkIdempotency, saveIdempotency } from '../services/idempotencyService';
import { recordAudit } from '../services/auditService';

const router = Router();
router.use(authenticate);

router.get('/', requirePermission('wo:read'), async (req, res, next) => {
  try {
    const status = req.query.status ? String(req.query.status) : undefined;
    const where: Record<string, unknown> = {};
    if (status) where.status = status;

    const workOrders = await prisma.workOrder.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: {
        plant: { select: { code: true, name: true } },
        warehouse: { select: { code: true, name: true } },
        bomVersion: {
          include: {
            bom: { include: { finishedItem: { select: { id: true, sku: true, name: true } } } },
          },
        },
        reservations: { include: { item: { select: { sku: true, name: true } } } },
        batches: true,
      },
    });
    res.json({ success: true, data: workOrders, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

router.post('/', requirePermission('wo:write'), validateBody(createWorkOrderSchema), async (req, res, next) => {
  try {
    const { plantId, warehouseId, bomVersionId, plannedQty, scheduledStart, scheduledEnd, notes } = req.body;
    assertPlantScope(req.user!, plantId);
    assertWarehouseScope(req.user!, warehouseId);

    const bomVersion = await prisma.bOMVersion.findUnique({
      where: { id: bomVersionId },
      include: {
        bom: { include: { finishedItem: true } },
        lines: { include: { componentItem: true, unit: true } },
      },
    });
    if (!bomVersion || !bomVersion.isActive) {
      throw new BadRequestError('Active BOM version not found');
    }

    // Resolve unit conversion factors for snapshot
    const snapshotLines = [];
    for (const line of bomVersion.lines) {
      let factor = '1.000000';
      if (line.unitId !== line.componentItem.baseUnitId) {
        const conv = await prisma.unitConversion.findUnique({
          where: { fromUnitId_toUnitId: { fromUnitId: line.unitId, toUnitId: line.componentItem.baseUnitId } },
        });
        if (!conv) throw new BadRequestError(`Missing unit conversion for component ${line.componentItem.sku}`);
        factor = conv.factor.toString();
      }
      snapshotLines.push({
        componentItemId: line.componentItemId,
        sku: line.componentItem.sku,
        name: line.componentItem.name,
        unitCode: line.unit.code,
        quantityPerUnit: line.quantityPerUnit.toString(),
        scrapAllowancePct: line.scrapAllowancePct.toString(),
        conversionFactor: factor,
      });
    }

    const woNumber = `WO-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
    const wo = await prisma.workOrder.create({
      data: {
        workOrderNumber: woNumber,
        plantId,
        warehouseId,
        bomVersionId,
        bomSnapshot: {
          bomCode: bomVersion.bom.code,
          versionLabel: bomVersion.versionLabel,
          finishedItemId: bomVersion.bom.finishedItemId,
          finishedItemSku: bomVersion.bom.finishedItem.sku,
          lines: snapshotLines,
        },
        plannedQty: new Decimal(plannedQty).toFixed(4),
        status: 'PLANNED',
        scheduledStart: scheduledStart ? new Date(scheduledStart) : null,
        scheduledEnd: scheduledEnd ? new Date(scheduledEnd) : null,
        notes,
        createdById: req.user!.id,
      },
    });

    await recordAudit({
      userId: req.user!.id,
      action: 'WORK_ORDER_CREATED',
      entityType: 'WorkOrder',
      entityId: wo.id,
      afterData: wo,
      requestId: req.requestId,
    });

    res.status(201).json({ success: true, data: wo, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

/**
 * Atomic material reservation across competing work orders using PostgreSQL row locking.
 */
router.post('/:id/reserve', requirePermission('wo:write'), async (req, res, next) => {
  try {
    const result = await prisma.$transaction(async (tx) => {
      const wo = await tx.workOrder.findUnique({ where: { id: String(req.params.id) } });
      if (!wo) throw new NotFoundError('Work order not found');
      if (wo.status !== 'PLANNED') {
        throw new BadRequestError(`Work order must be PLANNED to reserve materials (current: ${wo.status})`);
      }

      const snapshot = wo.bomSnapshot as {
        lines: Array<{
          componentItemId: string;
          sku: string;
          quantityPerUnit: string;
          scrapAllowancePct: string;
          conversionFactor: string;
        }>;
      };

      const createdReservations = [];
      for (const line of snapshot.lines) {
        const requiredQty = calculateBomRequiredQty(
          wo.plannedQty.toString(),
          line.quantityPerUnit,
          line.scrapAllowancePct,
          line.conversionFactor
        );

        // Lock all inventory balances for this item in the warehouse ordered deterministically to prevent deadlocks
        const balances = await tx.$queryRaw<
          Array<{ id: string; binId: string; batchNumber: string; onHandQty: string; reservedQty: string }>
        >`
          SELECT "id", "binId", "batchNumber", "onHandQty"::text, "reservedQty"::text
          FROM "InventoryBalance"
          WHERE "warehouseId" = ${wo.warehouseId}::uuid
            AND "itemId" = ${line.componentItemId}::uuid
            AND ("onHandQty" - "reservedQty") > 0
          ORDER BY "batchNumber" ASC, "id" ASC
          FOR UPDATE
        `;

        let remainingToReserve = requiredQty;
        for (const bal of balances) {
          if (remainingToReserve.lte(0)) break;
          const avail = new Decimal(bal.onHandQty).sub(new Decimal(bal.reservedQty));
          if (avail.lte(0)) continue;

          const take = Decimal.min(avail, remainingToReserve);
          await applyStockMutation(tx, {
            warehouseId: wo.warehouseId,
            binId: bal.binId,
            itemId: line.componentItemId,
            batchNumber: bal.batchNumber,
            reservedDelta: take,
            movementType: 'RESERVATION',
            referenceType: 'WORK_ORDER',
            referenceId: wo.id,
            notes: `Reserved for ${wo.workOrderNumber}`,
            userId: req.user!.id,
          });

          const reservation = await tx.materialReservation.create({
            data: {
              workOrderId: wo.id,
              itemId: line.componentItemId,
              binId: bal.binId,
              batchNumber: bal.batchNumber,
              reservedQty: take.toFixed(4),
              status: 'ACTIVE',
            },
          });
          createdReservations.push(reservation);
          remainingToReserve = remainingToReserve.sub(take);
        }

        if (remainingToReserve.gt(0)) {
          throw new ConflictError(
            `Insufficient available stock for ${line.sku}. Required: ${requiredQty.toFixed(4)}, Shortfall: ${remainingToReserve.toFixed(4)}`
          );
        }
      }

      const updatedWo = await tx.workOrder.update({
        where: { id: wo.id },
        data: { status: 'MATERIALS_RESERVED' },
        include: { reservations: true },
      });

      await recordAudit(
        {
          userId: req.user!.id,
          action: 'WORK_ORDER_MATERIALS_RESERVED',
          entityType: 'WorkOrder',
          entityId: wo.id,
          afterData: { reservationsCount: createdReservations.length },
          requestId: req.requestId,
        },
        tx
      );

      return updatedWo;
    });

    res.json({ success: true, data: result, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/release', requirePermission('wo:release'), async (req, res, next) => {
  try {
    const wo = await prisma.workOrder.findUnique({ where: { id: String(req.params.id) } });
    if (!wo) throw new NotFoundError('Work order not found');
    const allowed = WORK_ORDER_TRANSITIONS[wo.status as WorkOrderStatus] || [];
    if (!allowed.includes('RELEASED')) {
      throw new BadRequestError(`Cannot release work order in status ${wo.status}`);
    }
    const updated = await prisma.workOrder.update({
      where: { id: wo.id },
      data: { status: 'RELEASED' },
    });
    await recordAudit({
      userId: req.user!.id,
      action: 'WORK_ORDER_RELEASED',
      entityType: 'WorkOrder',
      entityId: wo.id,
      requestId: req.requestId,
    });
    res.json({ success: true, data: updated, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/issue-materials', requirePermission('wo:consume'), validateBody(issueMaterialsSchema), async (req, res, next) => {
  try {
    const { idempotencyKey, issues } = req.body;
    const idem = await checkIdempotency(idempotencyKey, `POST /api/v1/work-orders/${req.params.id}/issue-materials`, req.body);
    if (idem.hit) return res.status(idem.responseCode).json(idem.responseBody);

    const result = await prisma.$transaction(async (tx) => {
      const wo = await tx.workOrder.findUnique({ where: { id: String(req.params.id) } });
      if (!wo) throw new NotFoundError('Work order not found');
      if (!['RELEASED', 'IN_PROGRESS'].includes(wo.status)) {
        throw new BadRequestError(`Work order must be RELEASED or IN_PROGRESS to issue materials (current: ${wo.status})`);
      }

      for (const itemIssue of issues) {
        const resv = await tx.materialReservation.findUnique({ where: { id: itemIssue.reservationId } });
        if (!resv || resv.workOrderId !== wo.id) {
          throw new BadRequestError(`Reservation ${itemIssue.reservationId} does not belong to this work order`);
        }

        const issueQty = new Decimal(itemIssue.issuedQty);
        const reserved = new Decimal(resv.reservedQty.toString());
        const alreadyIssued = new Decimal(resv.issuedQty.toString());
        if (alreadyIssued.add(issueQty).gt(reserved)) {
          throw new ConflictError(
            `Cannot consume beyond reserved quantity. Reserved: ${reserved.toFixed(4)}, Already issued: ${alreadyIssued.toFixed(4)}, Requested: ${issueQty.toFixed(4)}`
          );
        }

        const nextIssued = alreadyIssued.add(issueQty);
        await tx.materialReservation.update({
          where: { id: resv.id },
          data: {
            issuedQty: nextIssued.toFixed(4),
            status: nextIssued.eq(reserved) ? 'FULFILLED' : 'PARTIALLY_ISSUED',
          },
        });

        await tx.materialIssue.create({
          data: {
            workOrderId: wo.id,
            reservationId: resv.id,
            issuedQty: issueQty.toFixed(4),
            issuedById: req.user!.id,
          },
        });

        await applyStockMutation(tx, {
          warehouseId: wo.warehouseId,
          binId: resv.binId,
          itemId: resv.itemId,
          batchNumber: resv.batchNumber,
          onHandDelta: issueQty.neg(),
          reservedDelta: issueQty.neg(),
          movementType: 'CONSUMPTION',
          referenceType: 'WORK_ORDER_ISSUE',
          referenceId: wo.id,
          idempotencyKey: `wo-issue-${idempotencyKey}-${resv.id}`,
          notes: `Consumed for ${wo.workOrderNumber}`,
          userId: req.user!.id,
        });
      }

      const updatedWo = await tx.workOrder.update({
        where: { id: wo.id },
        data: { status: 'IN_PROGRESS' },
        include: { reservations: true },
      });

      const responseBody = { success: true, data: updatedWo, requestId: req.requestId };
      await saveIdempotency(idempotencyKey, `POST /api/v1/work-orders/${req.params.id}/issue-materials`, idem.requestHash, 200, responseBody, tx);
      return responseBody;
    });

    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.post('/:id/complete', requirePermission('wo:complete'), validateBody(completeWorkOrderSchema), async (req, res, next) => {
  try {
    const { idempotencyKey, producedQty, binId, batchNumber } = req.body;
    const idem = await checkIdempotency(idempotencyKey, `POST /api/v1/work-orders/${req.params.id}/complete`, req.body);
    if (idem.hit) return res.status(idem.responseCode).json(idem.responseBody);

    const result = await prisma.$transaction(async (tx) => {
      const wo = await tx.workOrder.findUnique({ where: { id: String(req.params.id) } });
      if (!wo) throw new NotFoundError('Work order not found');
      if (!['RELEASED', 'IN_PROGRESS'].includes(wo.status)) {
        throw new BadRequestError(`Work order cannot be completed from status ${wo.status}`);
      }

      const bin = await tx.bin.findUnique({ where: { id: binId } });
      if (!bin) throw new BadRequestError('Target finished goods bin not found');

      const snapshot = wo.bomSnapshot as { finishedItemId: string };
      const finalBatchNumber = batchNumber || `BATCH-FG-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;
      const qty = new Decimal(producedQty);

      const batch = await tx.productionBatch.create({
        data: {
          batchNumber: finalBatchNumber,
          workOrderId: wo.id,
          itemId: snapshot.finishedItemId,
          quantity: qty.toFixed(4),
          qualityStatus: 'PENDING',
        },
      });

      await applyStockMutation(tx, {
        warehouseId: bin.warehouseId,
        binId: bin.id,
        itemId: snapshot.finishedItemId,
        batchNumber: finalBatchNumber,
        onHandDelta: qty,
        movementType: 'PRODUCTION_OUTPUT',
        referenceType: 'WORK_ORDER_OUTPUT',
        referenceId: wo.id,
        idempotencyKey: `wo-out-${idempotencyKey}`,
        notes: `Produced batch ${finalBatchNumber} from ${wo.workOrderNumber}`,
        userId: req.user!.id,
      });

      const updatedWo = await tx.workOrder.update({
        where: { id: wo.id },
        data: {
          producedQty: qty.toFixed(4),
          status: 'COMPLETED',
          completedAt: new Date(),
        },
      });

      await recordAudit(
        {
          userId: req.user!.id,
          action: 'WORK_ORDER_COMPLETED',
          entityType: 'WorkOrder',
          entityId: wo.id,
          afterData: { batchNumber: finalBatchNumber, producedQty: qty.toFixed(4) },
          requestId: req.requestId,
        },
        tx
      );

      const responseBody = { success: true, data: { workOrder: updatedWo, batch }, requestId: req.requestId };
      await saveIdempotency(idempotencyKey, `POST /api/v1/work-orders/${req.params.id}/complete`, idem.requestHash, 200, responseBody, tx);
      return responseBody;
    });

    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.post('/:id/cancel', requirePermission('wo:write'), async (req, res, next) => {
  try {
    const failureReason = req.body?.reason ? String(req.body.reason) : 'Cancelled by planner';
    const result = await prisma.$transaction(async (tx) => {
      const wo = await tx.workOrder.findUnique({
        where: { id: String(req.params.id) },
        include: { reservations: true },
      });
      if (!wo) throw new NotFoundError('Work order not found');
      if (['COMPLETED', 'CANCELLED'].includes(wo.status)) {
        throw new BadRequestError(`Cannot cancel work order in status ${wo.status}`);
      }

      // Release all unused reservations
      for (const resv of wo.reservations) {
        if (resv.status === 'RELEASED' || resv.status === 'FULFILLED') continue;
        const unused = new Decimal(resv.reservedQty.toString()).sub(new Decimal(resv.issuedQty.toString()));
        if (unused.gt(0)) {
          await applyStockMutation(tx, {
            warehouseId: wo.warehouseId,
            binId: resv.binId,
            itemId: resv.itemId,
            batchNumber: resv.batchNumber,
            reservedDelta: unused.neg(),
            movementType: 'RESERVATION_RELEASE',
            referenceType: 'WORK_ORDER_CANCEL',
            referenceId: wo.id,
            notes: `Released unused reservation on cancel of ${wo.workOrderNumber}`,
            userId: req.user!.id,
          });
        }
        await tx.materialReservation.update({
          where: { id: resv.id },
          data: { status: 'RELEASED' },
        });
      }

      const updated = await tx.workOrder.update({
        where: { id: wo.id },
        data: { status: 'CANCELLED', failureReason },
      });

      await recordAudit(
        {
          userId: req.user!.id,
          action: 'WORK_ORDER_CANCELLED',
          entityType: 'WorkOrder',
          entityId: wo.id,
          afterData: { reason: failureReason },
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
