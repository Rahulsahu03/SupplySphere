import { Router } from 'express';
import crypto from 'crypto';
import { prisma } from '../lib/prisma';
import { env } from '../config/env';
import { authenticate, requirePermission } from '../middleware/auth';
import { BadRequestError, UnauthorizedError } from '../lib/errors';
import { enqueueJob } from '../services/queueService';

const router = Router();

// Public webhook endpoint secured by HMAC-SHA256 signature & idempotency
router.post('/webhooks/supplier', async (req, res, next) => {
  try {
    const signature = req.header('x-webhook-signature');
    const idempotencyKey = req.header('x-idempotency-key') || crypto.randomUUID();
    if (!signature) throw new UnauthorizedError('Missing X-Webhook-Signature header');

    const expected = crypto
      .createHmac('sha256', env.WEBHOOK_HMAC_SECRET)
      .update(JSON.stringify(req.body))
      .digest('hex');

    const sigBuf = Buffer.from(signature);
    const expBuf = Buffer.from(expected);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      throw new UnauthorizedError('Invalid webhook HMAC signature');
    }

    const existing = await prisma.integrationEvent.findUnique({ where: { idempotencyKey } });
    if (existing) {
      return res.json({ success: true, deduplicated: true, data: existing, requestId: req.requestId });
    }

    const event = await prisma.integrationEvent.create({
      data: {
        source: 'SUPPLIER_SANDBOX',
        eventType: String(req.body.eventType || 'PO_ASN_UPDATE'),
        externalRef: String(req.body.externalRef || 'UNKNOWN'),
        idempotencyKey,
        payload: req.body,
        status: 'QUEUED',
      },
    });

    await enqueueJob('integrations', 'process-webhook', { integrationEventId: event.id });
    res.status(202).json({ success: true, sandbox: true, data: event, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

router.use(authenticate);

// Barcode / QR lookup
router.get('/barcode/:code', requirePermission('inventory:read'), async (req, res, next) => {
  try {
    const code = String(req.params.code);
    const [item, batch] = await Promise.all([
      prisma.item.findUnique({ where: { sku: code }, include: { baseUnit: true } }),
      prisma.productionBatch.findUnique({
        where: { batchNumber: code },
        include: { item: true, workOrder: { select: { workOrderNumber: true } } },
      }),
    ]);

    if (!item && !batch) {
      return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: `No SKU or Batch matches barcode ${code}` }, requestId: req.requestId });
    }
    res.json({ success: true, data: { code, item, batch }, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

// CSV Export of Inventory Balances
router.get('/export/inventory.csv', requirePermission('inventory:read'), async (_req, res, next) => {
  try {
    const balances = await prisma.inventoryBalance.findMany({
      include: { warehouse: true, bin: true, item: true },
    });
    const header = 'warehouse_code,bin_code,sku,item_name,batch_number,on_hand_qty,reserved_qty\n';
    const rows = balances
      .map((b) => `${b.warehouse.code},${b.bin.code},${b.item.sku},"${b.item.name}",${b.batchNumber},${b.onHandQty},${b.reservedQty}`)
      .join('\n');
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="supplysphere-inventory.csv"');
    res.send(header + rows);
  } catch (err) {
    next(err);
  }
});

// EDI-like 850 Purchase Order Import (sandboxed parser)
router.post('/import/edi-po', requirePermission('integrations:write'), async (req, res, next) => {
  try {
    const { ediPayload } = req.body;
    if (!ediPayload || typeof ediPayload !== 'string' || !ediPayload.includes('ST*850')) {
      throw new BadRequestError('Invalid EDI 850 payload: must contain ST*850 segment');
    }
    const event = await prisma.integrationEvent.create({
      data: {
        source: 'EDI_850_SANDBOX',
        eventType: 'EDI_PO_IMPORT',
        externalRef: `EDI-${Date.now()}`,
        idempotencyKey: `edi-${crypto.createHash('sha256').update(ediPayload).digest('hex').slice(0, 24)}`,
        payload: { raw: ediPayload },
        status: 'PROCESSED',
      },
    });
    res.status(201).json({ success: true, sandbox: true, data: event, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

// Shipping Sandbox Label Generator
router.post('/sandbox/shipping/label', requirePermission('dispatch:write'), async (req, res) => {
  const { carrierName = 'FedEx Freight Sandbox', dispatchNumber = 'DSP-TEST' } = req.body || {};
  res.json({
    success: true,
    sandbox: true,
    data: {
      carrierName,
      dispatchNumber,
      trackingNumber: `SBX-TRK-${Math.floor(1000000 + Math.random() * 9000000)}`,
      labelFormat: 'ZPL-SANDBOX',
      estimatedTransitDays: 3,
    },
    requestId: req.requestId,
  });
});

// List Integration Events & Job Executions
router.get('/events', requirePermission('integrations:write'), async (req, res, next) => {
  try {
    const [events, jobs] = await Promise.all([
      prisma.integrationEvent.findMany({ orderBy: { createdAt: 'desc' }, take: 30 }),
      prisma.jobExecution.findMany({ orderBy: { startedAt: 'desc' }, take: 30 }),
    ]);
    res.json({ success: true, data: { events, jobs }, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

// Retry Failed Integration Event
router.post('/events/:id/retry', requirePermission('integrations:write'), async (req, res, next) => {
  try {
    const updated = await prisma.integrationEvent.update({
      where: { id: String(req.params.id) },
      data: { status: 'QUEUED', attempts: { increment: 1 } },
    });
    await enqueueJob('integrations', 'process-webhook', { integrationEventId: updated.id });
    res.json({ success: true, data: updated, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

export default router;
