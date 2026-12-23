import { Router } from 'express';
import { createSupplierSchema, updateSupplierSchema } from '@supplysphere/validation';
import { prisma } from '../lib/prisma';
import { authenticate, requirePermission } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { NotFoundError } from '../lib/errors';
import { recordAudit } from '../services/auditService';

const router = Router();
router.use(authenticate);

router.get('/', requirePermission('suppliers:read'), async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(String(req.query.page || '1'), 10));
    const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit || '20'), 10)));
    const search = String(req.query.search || '').trim();
    const category = String(req.query.category || '').trim();
    const isActiveParam = req.query.isActive;

    const where: Record<string, unknown> = {};
    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { code: { contains: search, mode: 'insensitive' } },
        { category: { contains: search, mode: 'insensitive' } },
      ];
    }
    if (category) where.category = category;
    if (isActiveParam !== undefined) where.isActive = isActiveParam === 'true';

    const [items, total] = await Promise.all([
      prisma.supplier.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: { _count: { select: { purchaseOrders: true } } },
      }),
      prisma.supplier.count({ where }),
    ]);

    res.json({
      success: true,
      data: items,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
      requestId: req.requestId,
    });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', requirePermission('suppliers:read'), async (req, res, next) => {
  try {
    const supplier = await prisma.supplier.findUnique({
      where: { id: String(req.params.id) },
      include: {
        purchaseOrders: {
          orderBy: { createdAt: 'desc' },
          take: 20,
          select: { id: true, poNumber: true, status: true, totalAmount: true, createdAt: true },
        },
      },
    });
    if (!supplier) throw new NotFoundError('Supplier not found');
    res.json({ success: true, data: supplier, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

router.post('/', requirePermission('suppliers:write'), validateBody(createSupplierSchema), async (req, res, next) => {
  try {
    const supplier = await prisma.supplier.create({ data: req.body });
    await recordAudit({
      userId: req.user!.id,
      action: 'SUPPLIER_CREATED',
      entityType: 'Supplier',
      entityId: supplier.id,
      afterData: supplier,
      requestId: req.requestId,
    });
    res.status(201).json({ success: true, data: supplier, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', requirePermission('suppliers:write'), validateBody(updateSupplierSchema), async (req, res, next) => {
  try {
    const before = await prisma.supplier.findUnique({ where: { id: String(req.params.id) } });
    if (!before) throw new NotFoundError('Supplier not found');

    const updated = await prisma.supplier.update({
      where: { id: String(req.params.id) },
      data: req.body,
    });
    await recordAudit({
      userId: req.user!.id,
      action: 'SUPPLIER_UPDATED',
      entityType: 'Supplier',
      entityId: updated.id,
      beforeData: before,
      afterData: updated,
      requestId: req.requestId,
    });
    res.json({ success: true, data: updated, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

export default router;
