import { Router } from 'express';
import { prisma } from '../lib/prisma';
import { authenticate, requirePermission } from '../middleware/auth';

const router = Router();
router.use(authenticate);

router.get('/', requirePermission('inventory:read'), async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(String(req.query.page || '1'), 10));
    const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit || '30'), 10)));
    const itemId = req.query.itemId ? String(req.query.itemId) : undefined;
    const batchNumber = req.query.batchNumber ? String(req.query.batchNumber) : undefined;
    const movementType = req.query.movementType ? String(req.query.movementType) : undefined;

    const where: Record<string, unknown> = {};
    if (itemId) where.itemId = itemId;
    if (batchNumber) where.batchNumber = { contains: batchNumber, mode: 'insensitive' };
    if (movementType) where.movementType = movementType;

    const [entries, total] = await Promise.all([
      prisma.stockLedger.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          warehouse: { select: { code: true, name: true } },
          bin: { select: { code: true } },
          item: { select: { sku: true, name: true } },
          createdBy: { select: { fullName: true, email: true } },
        },
      }),
      prisma.stockLedger.count({ where }),
    ]);

    res.json({
      success: true,
      data: entries,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
      requestId: req.requestId,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
