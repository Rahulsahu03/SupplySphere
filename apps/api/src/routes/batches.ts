import { Router } from 'express';
import { prisma } from '../lib/prisma';
import { authenticate, requirePermission } from '../middleware/auth';
import { NotFoundError } from '../lib/errors';

const router = Router();
router.use(authenticate);

router.get('/', requirePermission('inventory:read'), async (req, res, next) => {
  try {
    const qualityStatus = req.query.qualityStatus ? String(req.query.qualityStatus) : undefined;
    const batches = await prisma.productionBatch.findMany({
      where: qualityStatus ? { qualityStatus: qualityStatus as 'PENDING' | 'RELEASED' | 'ON_HOLD' | 'FAILED' } : undefined,
      orderBy: { producedAt: 'desc' },
      include: {
        item: { select: { sku: true, name: true } },
        workOrder: { select: { workOrderNumber: true, status: true } },
        inspections: { orderBy: { inspectedAt: 'desc' }, take: 1 },
      },
    });
    res.json({ success: true, data: batches, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

router.get('/:id/traceability', requirePermission('inventory:read'), async (req, res, next) => {
  try {
    const batch = await prisma.productionBatch.findUnique({
      where: { id: String(req.params.id) },
      include: {
        item: true,
        workOrder: {
          include: {
            reservations: { include: { item: { select: { sku: true, name: true } } } },
            materialIssues: { include: { issuedBy: { select: { fullName: true } } } },
          },
        },
        inspections: { include: { results: true, inspector: { select: { fullName: true } } } },
        dispatchLines: { include: { dispatchOrder: true } },
      },
    });
    if (!batch) throw new NotFoundError('Production batch not found');

    const ledgerEvents = await prisma.stockLedger.findMany({
      where: { batchNumber: batch.batchNumber },
      orderBy: { createdAt: 'asc' },
    });

    res.json({ success: true, data: { batch, ledgerEvents }, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

export default router;
