import { Router } from 'express';
import { prisma } from '../lib/prisma';
import { authenticate, requirePermission } from '../middleware/auth';
import { BadRequestError } from '../lib/errors';

const router = Router();
router.use(authenticate);

router.get('/', requirePermission('inventory:read'), async (req, res, next) => {
  try {
    const where: Record<string, unknown> = {};
    if (req.user!.warehouseIds.length > 0 && req.user!.role !== 'FINANCE_OFFICER') {
      where.id = { in: req.user!.warehouseIds };
    }
    const warehouses = await prisma.warehouse.findMany({
      where,
      include: {
        plant: { select: { id: true, code: true, name: true } },
        bins: { orderBy: { code: 'asc' } },
      },
      orderBy: { code: 'asc' },
    });
    res.json({ success: true, data: warehouses, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

router.post('/', requirePermission('warehouse:write'), async (req, res, next) => {
  try {
    const { plantId, code, name, warehouseType } = req.body;
    if (!plantId || !code || !name || !warehouseType) {
      throw new BadRequestError('plantId, code, name, and warehouseType are required');
    }
    const wh = await prisma.warehouse.create({
      data: { plantId, code, name, warehouseType },
    });
    res.status(201).json({ success: true, data: wh, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/bins', requirePermission('warehouse:write'), async (req, res, next) => {
  try {
    const { code, zone, capacity } = req.body;
    if (!code || !zone || !capacity) {
      throw new BadRequestError('code, zone, and capacity are required');
    }
    const bin = await prisma.bin.create({
      data: { warehouseId: String(req.params.id), code, zone, capacity: String(capacity) },
    });
    res.status(201).json({ success: true, data: bin, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

export default router;
