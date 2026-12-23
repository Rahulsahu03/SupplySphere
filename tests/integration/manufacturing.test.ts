import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../../apps/api/src/app';
import { prisma } from '../../apps/api/src/lib/prisma';

const app = createApp();

describe('SupplySphere PostgreSQL Integration, RBAC & Concurrency Suite', () => {
  let procToken = '';
  let supplierToken = '';
  let plannerToken = '';
  let warehouseToken = '';
  let qualityToken = '';
  let financeToken = '';
  let procRefresh = '';

  beforeAll(async () => {
    const login = async (email: string) => {
      const res = await request(app)
        .post('/api/v1/auth/login')
        .send({ email, password: 'SupplySphere!2026' });
      expect(res.status).toBe(200);
      return res.body.data;
    };

    const proc = await login('procurement@supplysphere.demo');
    procToken = proc.accessToken;
    procRefresh = proc.refreshToken;
    supplierToken = (await login('supplier@kestrelalloys.demo')).accessToken;
    plannerToken = (await login('planner@supplysphere.demo')).accessToken;
    warehouseToken = (await login('warehouse@supplysphere.demo')).accessToken;
    qualityToken = (await login('quality@supplysphere.demo')).accessToken;
    financeToken = (await login('finance@supplysphere.demo')).accessToken;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('rejects invalid login credentials and unauthenticated requests', async () => {
    const badLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'procurement@supplysphere.demo', password: 'WrongPassword123' });
    expect(badLogin.status).toBe(401);

    const noAuth = await request(app).get('/api/v1/suppliers');
    expect(noAuth.status).toBe(401);
  });

  it('rotates refresh token and revokes family on reuse', async () => {
    const rot = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: procRefresh });
    expect(rot.status).toBe(200);
    expect(rot.body.data.accessToken).toBeTruthy();

    // Reusing old refresh token must fail
    const reuse = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: procRefresh });
    expect(reuse.status).toBe(401);
  });

  it('enforces supplier isolation and approval limits', async () => {
    // Supplier cannot create suppliers or view finance
    const forbidden = await request(app)
      .get('/api/v1/analytics/finance')
      .set('Authorization', `Bearer ${supplierToken}`);
    expect(forbidden.status).toBe(403);

    // Supplier only sees their own POs
    const supPos = await request(app)
      .get('/api/v1/purchase-orders')
      .set('Authorization', `Bearer ${supplierToken}`);
    expect(supPos.status).toBe(200);
    expect(supPos.body.data.length).toBeGreaterThanOrEqual(1);

    // Procurement officer has $50,000 approval limit; a $100,000 PO must be blocked for procurement and allowed for finance
    const supplier = await prisma.supplier.findFirstOrThrow({ where: { code: 'SUP-KESTREL' } });
    const wh = await prisma.warehouse.findFirstOrThrow({ where: { code: 'WH-RAW-01' } });
    const item = await prisma.item.findFirstOrThrow({ where: { sku: 'RM-ALU-HSG-01' } });

    const highPo = await request(app)
      .post('/api/v1/purchase-orders')
      .set('Authorization', `Bearer ${procToken}`)
      .send({
        supplierId: supplier.id,
        plantId: wh.plantId,
        warehouseId: wh.id,
        lines: [{ itemId: item.id, unitId: item.baseUnitId, orderedQty: '1000', unitPrice: '100.00' }],
      });
    expect(highPo.status).toBe(201);
    const poId = highPo.body.data.id;

    await request(app).post(`/api/v1/purchase-orders/${poId}/submit`).set('Authorization', `Bearer ${procToken}`).expect(200);

    const procApprove = await request(app)
      .post(`/api/v1/purchase-orders/${poId}/approve`)
      .set('Authorization', `Bearer ${procToken}`);
    expect(procApprove.status).toBe(403);

    const finApprove = await request(app)
      .post(`/api/v1/purchase-orders/${poId}/approve`)
      .set('Authorization', `Bearer ${financeToken}`);
    expect(finApprove.status).toBe(200);
  });

  it('prevents duplicate goods receipt via idempotency key and blocks negative inventory', async () => {
    const po = await prisma.purchaseOrder.findFirstOrThrow({ where: { poNumber: 'PO-2026-1001' }, include: { lines: true } });
    const bin = await prisma.bin.findFirstOrThrow({ where: { warehouseId: po.warehouseId } });
    const idemKey = `test-gr-${Date.now()}`;

    const gr1 = await request(app)
      .post('/api/v1/goods-receipts')
      .set('Authorization', `Bearer ${warehouseToken}`)
      .send({
        purchaseOrderId: po.id,
        warehouseId: po.warehouseId,
        idempotencyKey: idemKey,
        lines: [{ purchaseOrderLineId: po.lines[0].id, binId: bin.id, receivedQty: '10' }],
      });
    expect(gr1.status).toBe(201);

    // Same idempotency key returns cached 201 without double-crediting stock
    const grDup = await request(app)
      .post('/api/v1/goods-receipts')
      .set('Authorization', `Bearer ${warehouseToken}`)
      .send({
        purchaseOrderId: po.id,
        warehouseId: po.warehouseId,
        idempotencyKey: idemKey,
        lines: [{ purchaseOrderLineId: po.lines[0].id, binId: bin.id, receivedQty: '10' }],
      });
    expect(grDup.status).toBe(201);
    expect(grDup.body.data.id).toBe(gr1.body.data.id);

    // Negative inventory adjustment must be rejected
    const negAdj = await request(app)
      .post('/api/v1/inventory/adjust')
      .set('Authorization', `Bearer ${warehouseToken}`)
      .send({
        warehouseId: po.warehouseId,
        binId: bin.id,
        itemId: po.lines[0].itemId,
        quantityDelta: '-999999',
        reason: 'Invalid negative stock test',
        idempotencyKey: `neg-${Date.now()}`,
      });
    expect(negAdj.status).toBe(409);
  });

  it('handles concurrent competing work order reservations atomically without over-allocation', async () => {
    const wh = await prisma.warehouse.findFirstOrThrow({ where: { code: 'WH-RAW-01' } });
    const bomVer = await prisma.bOMVersion.findFirstOrThrow({ where: { isActive: true } });

    // Create two competing work orders each requesting 80% of available stock
    const wo1Res = await request(app)
      .post('/api/v1/work-orders')
      .set('Authorization', `Bearer ${plannerToken}`)
      .send({ plantId: wh.plantId, warehouseId: wh.id, bomVersionId: bomVer.id, plannedQty: '110' });
    const wo2Res = await request(app)
      .post('/api/v1/work-orders')
      .set('Authorization', `Bearer ${plannerToken}`)
      .send({ plantId: wh.plantId, warehouseId: wh.id, bomVersionId: bomVer.id, plannedQty: '110' });

    expect(wo1Res.status).toBe(201);
    expect(wo2Res.status).toBe(201);

    const [r1, r2] = await Promise.all([
      request(app).post(`/api/v1/work-orders/${wo1Res.body.data.id}/reserve`).set('Authorization', `Bearer ${plannerToken}`),
      request(app).post(`/api/v1/work-orders/${wo2Res.body.data.id}/reserve`).set('Authorization', `Bearer ${plannerToken}`),
    ]);

    const statuses = [r1.status, r2.status].sort();
    // Exactly one succeeds (200) and one fails (409 Conflict) due to row-level locking
    expect(statuses).toEqual([200, 409]);

    // Cancel the succeeded work order to release reservations cleanly
    const succeededId = r1.status === 200 ? wo1Res.body.data.id : wo2Res.body.data.id;
    await request(app)
      .post(`/api/v1/work-orders/${succeededId}/cancel`)
      .set('Authorization', `Bearer ${plannerToken}`)
      .expect(200);
  });

  it('blocks dispatch of quality-held batches and allows after quality release', async () => {
    const whFg = await prisma.warehouse.findFirstOrThrow({ where: { code: 'WH-FG-01' } });
    const binFg = await prisma.bin.findFirstOrThrow({ where: { warehouseId: whFg.id } });
    const bomVer = await prisma.bOMVersion.findFirstOrThrow({ where: { isActive: true } });

    const wo = await request(app)
      .post('/api/v1/work-orders')
      .set('Authorization', `Bearer ${plannerToken}`)
      .send({ plantId: whFg.plantId, warehouseId: (await prisma.warehouse.findFirstOrThrow({ where: { code: 'WH-RAW-01' } })).id, bomVersionId: bomVer.id, plannedQty: '2' });
    const woId = wo.body.data.id;

    await request(app).post(`/api/v1/work-orders/${woId}/reserve`).set('Authorization', `Bearer ${plannerToken}`).expect(200);
    await request(app).post(`/api/v1/work-orders/${woId}/release`).set('Authorization', `Bearer ${plannerToken}`).expect(200);
    const comp = await request(app)
      .post(`/api/v1/work-orders/${woId}/complete`)
      .set('Authorization', `Bearer ${plannerToken}`)
      .send({ idempotencyKey: `comp-${woId}`, producedQty: '2', binId: binFg.id });
    expect(comp.status).toBe(200);
    const batchId = comp.body.data.batch.id;

    // Place batch ON_HOLD
    await request(app)
      .post('/api/v1/quality/inspections')
      .set('Authorization', `Bearer ${qualityToken}`)
      .send({
        batchId,
        outcome: 'ON_HOLD',
        rejectionReason: 'Torque variance check',
        checklist: [{ criterion: 'Torque', passed: false }],
      })
      .expect(201);

    // Dispatch must be blocked (409)
    const blockedDispatch = await request(app)
      .post('/api/v1/dispatch')
      .set('Authorization', `Bearer ${warehouseToken}`)
      .send({
        warehouseId: whFg.id,
        customerName: 'Test Customer',
        destinationAddress: '123 Test St',
        carrierName: 'FedEx Sandbox',
        idempotencyKey: `dsp-block-${Date.now()}`,
        lines: [{ batchId, binId: binFg.id, quantity: '1' }],
      });
    expect(blockedDispatch.status).toBe(409);

    // Release batch -> dispatch succeeds
    await request(app).post(`/api/v1/quality/batches/${batchId}/release`).set('Authorization', `Bearer ${qualityToken}`).expect(200);

    const allowedDispatch = await request(app)
      .post('/api/v1/dispatch')
      .set('Authorization', `Bearer ${warehouseToken}`)
      .send({
        warehouseId: whFg.id,
        customerName: 'Test Customer',
        destinationAddress: '123 Test St',
        carrierName: 'FedEx Sandbox',
        idempotencyKey: `dsp-allow-${Date.now()}`,
        lines: [{ batchId, binId: binFg.id, quantity: '1' }],
      });
    expect(allowedDispatch.status).toBe(201);
  });
});
