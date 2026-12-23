import { Router } from 'express';
import Decimal from 'decimal.js';
import { createGoodsReceiptSchema } from '@supplysphere/validation';
import { prisma } from '../lib/prisma';
import { authenticate, requirePermission, assertWarehouseScope } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { BadRequestError, ConflictError, NotFoundError } from '../lib/errors';
import { checkIdempotency, saveIdempotency } from '../services/idempotencyService';
import { applyStockMutation } from '../services/ledgerService';
import { recordAudit } from '../services/auditService';

const router = Router();
router.use(authenticate);

router.get('/', requirePermission('gr:read'), async (req, res, next) => {
  try {
    const where: Record<string, unknown> = {};
    if (req.user!.warehouseIds.length > 0 && req.user!.role !== 'FINANCE_OFFICER') {
      where.warehouseId = { in: req.user!.warehouseIds };
    }
    const receipts = await prisma.goodsReceipt.findMany({
      where,
      orderBy: { receivedAt: 'desc' },
      take: 50,
      include: {
        purchaseOrder: { select: { poNumber: true, supplier: { select: { name: true } } } },
        warehouse: { select: { code: true, name: true } },
        lines: { include: { bin: { select: { code: true } }, purchaseOrderLine: { include: { item: { select: { sku: true, name: true } } } } } },
      },
    });
    res.json({ success: true, data: receipts, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

router.post('/', requirePermission('gr:write'), validateBody(createGoodsReceiptSchema), async (req, res, next) => {
  try {
    const { purchaseOrderId, warehouseId, idempotencyKey, deliveryNoteRef, lines } = req.body;
    assertWarehouseScope(req.user!, warehouseId);

    const idem = await checkIdempotency(idempotencyKey, 'POST /api/v1/goods-receipts', req.body);
    if (idem.hit) {
      return res.status(idem.responseCode).json(idem.responseBody);
    }

    const result = await prisma.$transaction(async (tx) => {
      const po = await tx.purchaseOrder.findUnique({
        where: { id: purchaseOrderId },
        include: { lines: true },
      });
      if (!po) throw new NotFoundError('Purchase order not found');
      if (!['APPROVED', 'SENT', 'PARTIALLY_RECEIVED'].includes(po.status)) {
        throw new BadRequestError(`Cannot receive goods for PO in status ${po.status}`);
      }
      if (po.warehouseId !== warehouseId) {
        throw new BadRequestError('Receipt warehouse must match Purchase Order target warehouse');
      }

      const receiptNumber = `GR-${new Date().getFullYear()}-${Math.floor(10000 + Math.random() * 90000)}`;
      const receipt = await tx.goodsReceipt.create({
        data: {
          receiptNumber,
          purchaseOrderId,
          warehouseId,
          receivedById: req.user!.id,
          idempotencyKey,
          deliveryNoteRef,
        },
      });

      const poLineMap = new Map(po.lines.map((l) => [l.id, l]));

      for (const line of lines) {
        const poLine = poLineMap.get(line.purchaseOrderLineId);
        if (!poLine) throw new BadRequestError(`PO line ${line.purchaseOrderLineId} does not belong to this PO`);

        const recvQty = new Decimal(line.receivedQty);
        const alreadyRecv = new Decimal(poLine.receivedQty.toString());
        const ordered = new Decimal(poLine.orderedQty.toString());

        if (alreadyRecv.add(recvQty).gt(ordered)) {
          throw new ConflictError(
            `Over-receipt prevented for PO line ${poLine.id}. Ordered: ${ordered.toFixed(4)}, Already received: ${alreadyRecv.toFixed(4)}, Attempted: ${recvQty.toFixed(4)}`
          );
        }

        const batchNumber = line.batchNumber || `BATCH-RM-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;

        await tx.goodsReceiptLine.create({
          data: {
            goodsReceiptId: receipt.id,
            purchaseOrderLineId: poLine.id,
            binId: line.binId,
            receivedQty: recvQty.toFixed(4),
            batchNumber,
          },
        });

        await tx.purchaseOrderLine.update({
          where: { id: poLine.id },
          data: { receivedQty: alreadyRecv.add(recvQty).toFixed(4) },
        });

        await applyStockMutation(tx, {
          warehouseId,
          binId: line.binId,
          itemId: poLine.itemId,
          batchNumber,
          onHandDelta: recvQty,
          movementType: 'RECEIPT',
          referenceType: 'GOODS_RECEIPT',
          referenceId: receipt.id,
          idempotencyKey: `gr-${receipt.id}-${poLine.id}`,
          notes: `Received against ${po.poNumber}`,
          userId: req.user!.id,
        });
      }

      // Recompute PO status
      const updatedLines = await tx.purchaseOrderLine.findMany({ where: { purchaseOrderId } });
      const allReceived = updatedLines.every((l) => new Decimal(l.receivedQty.toString()).gte(new Decimal(l.orderedQty.toString())));
      const nextStatus = allReceived ? 'RECEIVED' : 'PARTIALLY_RECEIVED';

      await tx.purchaseOrder.update({
        where: { id: purchaseOrderId },
        data: { status: nextStatus },
      });

      await recordAudit(
        {
          userId: req.user!.id,
          action: 'GOODS_RECEIPT_POSTED',
          entityType: 'GoodsReceipt',
          entityId: receipt.id,
          afterData: { receiptNumber, purchaseOrderId, nextPoStatus: nextStatus },
          requestId: req.requestId,
        },
        tx
      );

      const fullReceipt = await tx.goodsReceipt.findUnique({
        where: { id: receipt.id },
        include: { lines: true },
      });

      const responseBody = { success: true, data: fullReceipt, requestId: req.requestId };
      await saveIdempotency(idempotencyKey, 'POST /api/v1/goods-receipts', idem.requestHash, 201, responseBody, tx);
      return responseBody;
    });

    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

export default router;
