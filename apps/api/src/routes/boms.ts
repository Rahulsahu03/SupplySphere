import { Router } from 'express';
import Decimal from 'decimal.js';
import { createBomSchema } from '@supplysphere/validation';
import { prisma } from '../lib/prisma';
import { authenticate, requirePermission } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { BadRequestError, NotFoundError } from '../lib/errors';
import { recordAudit } from '../services/auditService';

const router = Router();
router.use(authenticate);

router.get('/', requirePermission('bom:read'), async (req, res, next) => {
  try {
    const boms = await prisma.bOM.findMany({
      include: {
        finishedItem: { select: { id: true, sku: true, name: true, baseUnit: true } },
        versions: {
          orderBy: { createdAt: 'desc' },
          include: {
            lines: {
              include: {
                componentItem: { select: { id: true, sku: true, name: true, standardCost: true, baseUnit: { select: { id: true, code: true } } } },
                unit: { select: { id: true, code: true } },
              },
            },
          },
        },
      },
      orderBy: { code: 'asc' },
    });
    res.json({ success: true, data: boms, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

router.post('/', requirePermission('bom:write'), validateBody(createBomSchema), async (req, res, next) => {
  try {
    const { finishedItemId, code, name, versionLabel, effectiveFrom, lines } = req.body;

    const finishedItem = await prisma.item.findUnique({ where: { id: finishedItemId } });
    if (!finishedItem) throw new BadRequestError('Finished item not found');

    // Calculate BOM unit cost with scrap allowance and unit conversions
    let totalUnitCost = new Decimal(0);
    for (const line of lines) {
      if (line.componentItemId === finishedItemId) {
        throw new BadRequestError('BOM cannot reference the finished item as its own component');
      }
      const comp = await prisma.item.findUnique({ where: { id: line.componentItemId } });
      if (!comp) throw new BadRequestError(`Component item ${line.componentItemId} not found`);

      let factor = new Decimal(1);
      if (line.unitId !== comp.baseUnitId) {
        const conv = await prisma.unitConversion.findUnique({
          where: { fromUnitId_toUnitId: { fromUnitId: line.unitId, toUnitId: comp.baseUnitId } },
        });
        if (!conv) throw new BadRequestError(`No unit conversion from ${line.unitId} to ${comp.baseUnitId}`);
        factor = new Decimal(conv.factor.toString());
      }

      const qtyInBase = new Decimal(line.quantityPerUnit)
        .mul(new Decimal(1).add(new Decimal(line.scrapAllowancePct).div(100)))
        .mul(factor);

      totalUnitCost = totalUnitCost.add(qtyInBase.mul(new Decimal(comp.standardCost.toString())));
    }

    const result = await prisma.$transaction(async (tx) => {
      let bom = await tx.bOM.findUnique({ where: { code } });
      if (!bom) {
        bom = await tx.bOM.create({
          data: { code, name, finishedItemId },
        });
      }

      // Deactivate previous active versions if creating a new active version
      await tx.bOMVersion.updateMany({
        where: { bomId: bom.id, isActive: true },
        data: { isActive: false },
      });

      const version = await tx.bOMVersion.create({
        data: {
          bomId: bom.id,
          versionLabel,
          isActive: true,
          effectiveFrom: effectiveFrom ? new Date(effectiveFrom) : new Date(),
          totalUnitCost: totalUnitCost.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2),
          lines: {
            create: lines.map((l: { componentItemId: string; unitId: string; quantityPerUnit: string; scrapAllowancePct: string }) => ({
              componentItemId: l.componentItemId,
              unitId: l.unitId,
              quantityPerUnit: l.quantityPerUnit,
              scrapAllowancePct: l.scrapAllowancePct,
            })),
          },
        },
        include: { lines: true },
      });

      await recordAudit(
        {
          userId: req.user!.id,
          action: 'BOM_VERSION_CREATED',
          entityType: 'BOMVersion',
          entityId: version.id,
          afterData: version,
          requestId: req.requestId,
        },
        tx
      );

      return { bom, version };
    });

    res.status(201).json({ success: true, data: result, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

router.patch('/versions/:id/toggle', requirePermission('bom:write'), async (req, res, next) => {
  try {
    const version = await prisma.bOMVersion.findUnique({ where: { id: String(req.params.id) } });
    if (!version) throw new NotFoundError('BOM version not found');
    const updated = await prisma.bOMVersion.update({
      where: { id: version.id },
      data: { isActive: !version.isActive },
    });
    res.json({ success: true, data: updated, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

export default router;
