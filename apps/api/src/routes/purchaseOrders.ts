import { Router } from 'express';
import Decimal from 'decimal.js';
import { createPurchaseOrderSchema } from '@supplysphere/validation';
import { PO_TRANSITIONS, PurchaseOrderStatus } from '@supplysphere/shared';
import { prisma } from '../lib/prisma';
import { authenticate, requirePermission, assertWarehouseScope, assertPlantScope } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { BadRequestError, ForbiddenError, NotFoundError } from '../lib/errors';
import { recordAudit } from '../services/auditService';

const router = Router();
router.use(authenticate);

router.get('/', requirePermission('po:read'), async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(String(req.query.page || '1'), 10));
    const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit || '20'), 10)));
    const status = req.query.status ? String(req.query.status) : undefined;
    const search = String(req.query.search || '').trim();

    const where: Record<string, unknown> = {};
    // Supplier isolation: suppliers can ONLY see their own POs
    if (req.user!.role === 'SUPPLIER') {
      if (!req.user!.supplierId) throw new ForbiddenError('Supplier account is not linked to a supplier entity');
      where.supplierId = req.user!.supplierId;
    } else if (req.user!.warehouseIds.length > 0 && req.user!.role !== 'FINANCE_OFFICER') {
      where.warehouseId = { in: req.user!.warehouseIds };
    }

    if (status) where.status = status;
    if (search) {
      where.OR = [
        { poNumber: { contains: search, mode: 'insensitive' } },
        { supplier: { name: { contains: search, mode: 'insensitive' } } },
      ];
    }

    const [orders, total] = await Promise.all([
      prisma.purchaseOrder.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          supplier: { select: { id: true, code: true, name: true } },
          warehouse: { select: { id: true, code: true, name: true } },
          lines: { include: { item: { select: { sku: true, name: true } }, unit: { select: { code: true } } } },
        },
      }),
      prisma.purchaseOrder.count({ where }),
    ]);

    res.json({
      success: true,
      data: orders,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
      requestId: req.requestId,
    });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', requirePermission('po:read'), async (req, res, next) => {
  try {
    const po = await prisma.purchaseOrder.findUnique({
      where: { id: String(req.params.id) },
      include: {
        supplier: true,
        plant: true,
        warehouse: true,
        lines: { include: { item: true, unit: true } },
        goodsReceipts: { include: { lines: true } },
      },
    });
    if (!po) throw new NotFoundError('Purchase order not found');

    if (req.user!.role === 'SUPPLIER' && po.supplierId !== req.user!.supplierId) {
      throw new ForbiddenError('Suppliers can only access their own purchase orders');
    }

    res.json({ success: true, data: po, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

router.post('/', requirePermission('po:write'), validateBody(createPurchaseOrderSchema), async (req, res, next) => {
  try {
    const { supplierId, plantId, warehouseId, expectedDeliveryDate, notes, lines } = req.body;
    assertPlantScope(req.user!, plantId);
    assertWarehouseScope(req.user!, warehouseId);

    const supplier = await prisma.supplier.findUnique({ where: { id: supplierId } });
    if (!supplier || !supplier.isActive) throw new BadRequestError('Supplier not found or inactive');

    let totalAmount = new Decimal(0);
    const computedLines = lines.map((l: { itemId: string; unitId: string; orderedQty: string; unitPrice: string }) => {
      const qty = new Decimal(l.orderedQty);
      const price = new Decimal(l.unitPrice);
      const lineTotal = qty.mul(price).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      totalAmount = totalAmount.add(lineTotal);
      return {
        itemId: l.itemId,
        unitId: l.unitId,
        orderedQty: qty.toFixed(4),
        unitPrice: price.toFixed(2),
        lineTotal: lineTotal.toFixed(2),
      };
    });

    const poNumber = `PO-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
    const po = await prisma.purchaseOrder.create({
      data: {
        poNumber,
        supplierId,
        plantId,
        warehouseId,
        status: 'DRAFT',
        totalAmount: totalAmount.toFixed(2),
        expectedDeliveryDate: expectedDeliveryDate ? new Date(expectedDeliveryDate) : null,
        notes,
        createdById: req.user!.id,
        lines: { create: computedLines },
      },
      include: { lines: true },
    });

    await recordAudit({
      userId: req.user!.id,
      action: 'PO_CREATED',
      entityType: 'PurchaseOrder',
      entityId: po.id,
      afterData: po,
      requestId: req.requestId,
    });

    res.status(201).json({ success: true, data: po, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

async function transitionPo(poId: string, targetStatus: PurchaseOrderStatus, userId: string, requestId: string, extraData: Record<string, unknown> = {}) {
  const po = await prisma.purchaseOrder.findUnique({ where: { id: poId } });
  if (!po) throw new NotFoundError('Purchase order not found');

  const allowed = PO_TRANSITIONS[po.status as PurchaseOrderStatus] || [];
  if (!allowed.includes(targetStatus)) {
    throw new BadRequestError(`Invalid PO state transition from ${po.status} to ${targetStatus}`);
  }

  const updated = await prisma.purchaseOrder.update({
    where: { id: poId },
    data: { status: targetStatus, ...extraData },
  });

  await recordAudit({
    userId,
    action: `PO_${targetStatus}`,
    entityType: 'PurchaseOrder',
    entityId: poId,
    beforeData: { status: po.status },
    afterData: { status: targetStatus, ...extraData },
    requestId,
  });

  return updated;
}

router.post('/:id/submit', requirePermission('po:write'), async (req, res, next) => {
  try {
    const updated = await transitionPo(String(req.params.id), 'SUBMITTED', req.user!.id, req.requestId);
    res.json({ success: true, data: updated, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/approve', requirePermission('po:approve'), async (req, res, next) => {
  try {
    const po = await prisma.purchaseOrder.findUnique({ where: { id: String(req.params.id) } });
    if (!po) throw new NotFoundError('Purchase order not found');

    // Approval limit enforcement
    if (req.user!.approvalLimit !== null) {
      const limit = new Decimal(req.user!.approvalLimit);
      const poTotal = new Decimal(po.totalAmount.toString());
      if (poTotal.gt(limit)) {
        throw new ForbiddenError(
          `PO total ($${poTotal.toFixed(2)}) exceeds your approval limit ($${limit.toFixed(2)}). Escalate to Finance Officer.`
        );
      }
    }

    const updated = await transitionPo(String(req.params.id), 'APPROVED', req.user!.id, req.requestId, {
      approvedById: req.user!.id,
      approvedAt: new Date(),
    });
    res.json({ success: true, data: updated, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/send', requirePermission('po:write'), async (req, res, next) => {
  try {
    const updated = await transitionPo(String(req.params.id), 'SENT', req.user!.id, req.requestId);
    res.json({ success: true, data: updated, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/confirm', requirePermission('po:confirm'), async (req, res, next) => {
  try {
    const po = await prisma.purchaseOrder.findUnique({ where: { id: String(req.params.id) } });
    if (!po) throw new NotFoundError('Purchase order not found');
    if (req.user!.role === 'SUPPLIER' && po.supplierId !== req.user!.supplierId) {
      throw new ForbiddenError('Cannot confirm purchase order belonging to another supplier');
    }
    if (po.status !== 'SENT' && po.status !== 'APPROVED') {
      throw new BadRequestError(`PO cannot be confirmed in status ${po.status}`);
    }
    const updated = await prisma.purchaseOrder.update({
      where: { id: po.id },
      data: { supplierConfirmedAt: new Date(), status: 'SENT' },
    });
    await recordAudit({
      userId: req.user!.id,
      action: 'PO_SUPPLIER_CONFIRMED',
      entityType: 'PurchaseOrder',
      entityId: po.id,
      afterData: { supplierConfirmedAt: updated.supplierConfirmedAt },
      requestId: req.requestId,
    });
    res.json({ success: true, data: updated, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/cancel', requirePermission('po:write'), async (req, res, next) => {
  try {
    const updated = await transitionPo(String(req.params.id), 'CANCELLED', req.user!.id, req.requestId);
    res.json({ success: true, data: updated, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

export default router;
