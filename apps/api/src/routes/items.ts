import { Router } from 'express';
import { prisma } from '../lib/prisma';
import { authenticate, requirePermission } from '../middleware/auth';

const router = Router();
router.use(authenticate);

router.get('/', requirePermission('inventory:read'), async (req, res, next) => {
  try {
    const itemType = req.query.itemType ? String(req.query.itemType) : undefined;
    const items = await prisma.item.findMany({
      where: itemType ? { itemType: itemType as 'RAW_MATERIAL' | 'COMPONENT' | 'FINISHED_GOOD' } : undefined,
      include: { baseUnit: true },
      orderBy: { sku: 'asc' },
    });
    res.json({ success: true, data: items, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

router.get('/units', requirePermission('inventory:read'), async (req, res, next) => {
  try {
    const [units, conversions] = await Promise.all([
      prisma.unit.findMany({ orderBy: { code: 'asc' } }),
      prisma.unitConversion.findMany({ include: { fromUnit: true, toUnit: true } }),
    ]);
    res.json({ success: true, data: { units, conversions }, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

router.get('/plants', async (req, res, next) => {
  try {
    const plants = await prisma.plant.findMany({
      include: { departments: true },
      orderBy: { code: 'asc' },
    });
    res.json({ success: true, data: plants, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

export default router;
