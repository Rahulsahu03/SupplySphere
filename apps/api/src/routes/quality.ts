import { Router } from 'express';
import { createQualityInspectionSchema } from '@supplysphere/validation';
import { prisma } from '../lib/prisma';
import { authenticate, requirePermission } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { BadRequestError, NotFoundError } from '../lib/errors';
import { recordAudit } from '../services/auditService';

const router = Router();
router.use(authenticate);

router.get('/', requirePermission('quality:read'), async (req, res, next) => {
  try {
    const inspections = await prisma.qualityInspection.findMany({
      orderBy: { inspectedAt: 'desc' },
      include: {
        batch: { include: { item: { select: { sku: true, name: true } }, workOrder: { select: { workOrderNumber: true } } } },
        inspector: { select: { fullName: true, email: true } },
        results: true,
      },
    });
    res.json({ success: true, data: inspections, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

router.post('/inspections', requirePermission('quality:write'), validateBody(createQualityInspectionSchema), async (req, res, next) => {
  try {
    const { batchId, checklist, outcome, rejectionReason, notes } = req.body;
    const batch = await prisma.productionBatch.findUnique({ where: { id: batchId } });
    if (!batch) throw new NotFoundError('Production batch not found');

    const inspectionCode = `QC-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;

    const result = await prisma.$transaction(async (tx) => {
      const inspection = await tx.qualityInspection.create({
        data: {
          inspectionCode,
          batchId,
          inspectorId: req.user!.id,
          status: outcome,
          rejectionReason: outcome === 'FAILED' || outcome === 'ON_HOLD' ? rejectionReason : null,
          notes,
          results: {
            create: checklist.map((c: { criterion: string; passed: boolean; measuredValue?: string; notes?: string }) => ({
              criterion: c.criterion,
              passed: c.passed,
              measuredVal: c.measuredValue ?? null,
              notes: c.notes ?? null,
            })),
          },
        },
        include: { results: true },
      });

      await tx.productionBatch.update({
        where: { id: batchId },
        data: { qualityStatus: outcome },
      });

      if (outcome === 'FAILED' || outcome === 'ON_HOLD') {
        await tx.notification.create({
          data: {
            roleTarget: 'PRODUCTION_PLANNER',
            category: 'QUALITY_ALERT',
            severity: 'CRITICAL',
            title: `Quality ${outcome}: ${batch.batchNumber}`,
            message: rejectionReason || `Batch ${batch.batchNumber} placed on ${outcome} by QA.`,
          },
        });
      }

      await recordAudit(
        {
          userId: req.user!.id,
          action: `QUALITY_INSPECTION_${outcome}`,
          entityType: 'QualityInspection',
          entityId: inspection.id,
          afterData: { batchNumber: batch.batchNumber, outcome },
          requestId: req.requestId,
        },
        tx
      );

      return inspection;
    });

    res.status(201).json({ success: true, data: result, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

router.post('/batches/:id/release', requirePermission('quality:release'), async (req, res, next) => {
  try {
    const batch = await prisma.productionBatch.findUnique({ where: { id: String(req.params.id) } });
    if (!batch) throw new NotFoundError('Production batch not found');

    if (batch.qualityStatus === 'FAILED') {
      throw new BadRequestError('Cannot release a FAILED batch without rework and a passing re-inspection');
    }

    const updated = await prisma.$transaction(async (tx) => {
      const b = await tx.productionBatch.update({
        where: { id: batch.id },
        data: { qualityStatus: 'RELEASED' },
      });
      await tx.qualityInspection.updateMany({
        where: { batchId: batch.id },
        data: { status: 'RELEASED', releasedAt: new Date() },
      });
      await recordAudit(
        {
          userId: req.user!.id,
          action: 'BATCH_QUALITY_RELEASED',
          entityType: 'ProductionBatch',
          entityId: batch.id,
          beforeData: { qualityStatus: batch.qualityStatus },
          afterData: { qualityStatus: 'RELEASED' },
          requestId: req.requestId,
        },
        tx
      );
      return b;
    });

    res.json({ success: true, data: updated, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

export default router;
