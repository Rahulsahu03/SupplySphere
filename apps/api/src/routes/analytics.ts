import { Router } from 'express';
import Decimal from 'decimal.js';
import { prisma } from '../lib/prisma';
import { env } from '../config/env';
import { authenticate, requirePermission } from '../middleware/auth';

const router = Router();
router.use(authenticate);

async function callPythonService(url: string, method: 'GET' | 'POST', body?: unknown) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), env.SERVICE_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method,
      headers: {
        'Content-Type': 'application/json',
        'X-Internal-Token': env.INTERNAL_SERVICE_TOKEN,
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`Upstream service returned ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timeout);
  }
}

router.get('/dashboard', requirePermission('dashboard:read'), async (req, res, next) => {
  try {
    const isSupplier = req.user!.role === 'SUPPLIER';

    const [
      totalSuppliers,
      activePos,
      balances,
      activeWos,
      completedWos,
      inspections,
      dispatches,
      recentAudits,
      suppliers,
    ] = await Promise.all([
      prisma.supplier.count({ where: { isActive: true } }),
      prisma.purchaseOrder.count({
        where: {
          status: { in: ['SUBMITTED', 'APPROVED', 'SENT', 'PARTIALLY_RECEIVED'] },
          ...(isSupplier && req.user!.supplierId ? { supplierId: req.user!.supplierId } : {}),
        },
      }),
      prisma.inventoryBalance.findMany({
        include: { item: { select: { sku: true, name: true, itemType: true, standardCost: true, reorderPoint: true } } },
      }),
      prisma.workOrder.count({ where: { status: { in: ['PLANNED', 'MATERIALS_RESERVED', 'RELEASED', 'IN_PROGRESS'] } } }),
      prisma.workOrder.findMany({ where: { status: 'COMPLETED' }, select: { plannedQty: true, producedQty: true } }),
      prisma.qualityInspection.findMany({ select: { status: true } }),
      prisma.dispatchOrder.findMany({ select: { status: true } }),
      prisma.auditLog.findMany({
        take: 10,
        orderBy: { createdAt: 'desc' },
        include: { user: { select: { fullName: true, role: { select: { name: true } } } } },
      }),
      prisma.supplier.findMany({
        where: { isActive: true },
        select: { name: true, deliveryReliability: true, qualityAcceptancePct: true },
        take: 6,
      }),
    ]);

    let inventoryValue = new Decimal(0);
    let rawMaterialAvailable = new Decimal(0);
    let lowStockAlerts = 0;

    for (const b of balances) {
      const onHand = new Decimal(b.onHandQty.toString());
      const reserved = new Decimal(b.reservedQty.toString());
      const avail = onHand.sub(reserved);
      inventoryValue = inventoryValue.add(onHand.mul(new Decimal(b.item.standardCost.toString())));
      if (b.item.itemType === 'RAW_MATERIAL' || b.item.itemType === 'COMPONENT') {
        rawMaterialAvailable = rawMaterialAvailable.add(avail);
      }
      if (avail.lte(new Decimal(b.item.reorderPoint.toString()))) {
        lowStockAlerts++;
      }
    }

    const totalProduced = completedWos.reduce((acc, w) => acc.add(new Decimal(w.producedQty.toString())), new Decimal(0));
    const passedCount = inspections.filter((i) => i.status === 'PASSED' || i.status === 'RELEASED').length;
    const pendingInspections = inspections.filter((i) => i.status === 'PENDING' || i.status === 'IN_INSPECTION').length;
    const qualityPassRate = inspections.length > 0 ? Math.round((passedCount / inspections.length) * 1000) / 10 : 100;
    const dispatchedCount = dispatches.filter((d) => d.status === 'DISPATCHED' || d.status === 'DELIVERED').length;
    const dispatchPerformance = dispatches.length > 0 ? Math.round((dispatchedCount / dispatches.length) * 1000) / 10 : 100;

    res.json({
      success: true,
      data: {
        kpis: {
          totalSuppliers,
          activePurchaseOrders: activePos,
          inventoryValue: inventoryValue.toDecimalPlaces(2).toNumber(),
          rawMaterialAvailable: rawMaterialAvailable.toDecimalPlaces(2).toNumber(),
          lowStockAlerts,
          activeWorkOrders: activeWos,
          productionOutput: totalProduced.toDecimalPlaces(2).toNumber(),
          qualityPassRate,
          pendingInspections,
          dispatchPerformance,
        },
        supplierPerformance: suppliers.map((s) => ({
          name: s.name.split(' ')[0],
          deliveryReliability: Number(s.deliveryReliability),
          qualityAcceptance: Number(s.qualityAcceptancePct),
        })),
        recentActivities: recentAudits,
      },
      requestId: req.requestId,
    });
  } catch (err) {
    next(err);
  }
});

router.get('/finance', requirePermission('finance:read'), async (req, res, next) => {
  try {
    const pos = await prisma.purchaseOrder.findMany({
      include: { supplier: { select: { name: true } }, lines: true },
    });

    let totalExpenditure = new Decimal(0);
    let approvedValue = new Decimal(0);
    let pendingApprovals = 0;
    const bySupplier: Record<string, Decimal> = {};

    for (const po of pos) {
      const amt = new Decimal(po.totalAmount.toString());
      if (po.status !== 'CANCELLED') totalExpenditure = totalExpenditure.add(amt);
      if (['APPROVED', 'SENT', 'PARTIALLY_RECEIVED', 'RECEIVED', 'CLOSED'].includes(po.status)) {
        approvedValue = approvedValue.add(amt);
      }
      if (po.status === 'SUBMITTED') pendingApprovals++;
      const sName = po.supplier.name;
      bySupplier[sName] = (bySupplier[sName] || new Decimal(0)).add(amt);
    }

    res.json({
      success: true,
      data: {
        totalExpenditure: totalExpenditure.toFixed(2),
        approvedPurchaseValue: approvedValue.toFixed(2),
        pendingApprovals,
        supplierExpenditure: Object.entries(bySupplier).map(([supplier, amount]) => ({
          supplier,
          amount: amount.toDecimalPlaces(2).toNumber(),
        })),
      },
      requestId: req.requestId,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/mrp/run', requirePermission('planning:read'), async (req, res, next) => {
  try {
    // Load live BOM & Inventory from PostgreSQL and send to Python MRP service
    const { bomVersionId, plannedQty } = req.body;
    const bomVersion = await prisma.bOMVersion.findUnique({
      where: { id: bomVersionId },
      include: {
        bom: { include: { finishedItem: true } },
        lines: { include: { componentItem: true } },
      },
    });
    if (!bomVersion) return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'BOM version not found' }, requestId: req.requestId });

    const balances = await prisma.inventoryBalance.findMany({
      where: { itemId: { in: bomVersion.lines.map((l) => l.componentItemId) } },
    });

    const availMap: Record<string, Decimal> = {};
    for (const b of balances) {
      const avail = new Decimal(b.onHandQty.toString()).sub(new Decimal(b.reservedQty.toString()));
      availMap[b.itemId] = (availMap[b.itemId] || new Decimal(0)).add(avail);
    }

    const mrpPayload = {
      finished_sku: bomVersion.bom.finishedItem.sku,
      production_quantity: Number(plannedQty || 100),
      materials: bomVersion.lines.map((l) => ({
        sku: l.componentItem.sku,
        name: l.componentItem.name,
        qty_per_unit: Number(l.quantityPerUnit),
        scrap_allowance_pct: Number(l.scrapAllowancePct),
        available_stock: Number((availMap[l.componentItemId] || new Decimal(0)).toFixed(4)),
        lead_time_days: l.componentItem.leadTimeDays,
        safety_stock: Number(l.componentItem.safetyStock),
        daily_demand_avg: 15,
      })),
    };

    const planningBase = process.env.PLANNING_SERVICE_URL || env.PLANNING_SERVICE_URL;
    try {
      const mrpUrl = new URL('/api/v1/mrp/calculate', planningBase).toString();
      const mrpResult = await callPythonService(mrpUrl, 'POST', mrpPayload);
      return res.json({ success: true, source: 'python-planning-service', data: mrpResult, requestId: req.requestId });
    } catch {
      // Deterministic local fallback if Python service is not running in unit test env
      const materials = mrpPayload.materials.map((m) => {
        const gross = Number((mrpPayload.production_quantity * m.qty_per_unit * (1 + m.scrap_allowance_pct / 100)).toFixed(4));
        const net = Math.max(0, Number((gross - m.available_stock).toFixed(4)));
        const reorderPoint = Number((m.daily_demand_avg * m.lead_time_days + m.safety_stock).toFixed(4));
        return {
          sku: m.sku,
          name: m.name,
          gross_requirement: gross,
          available_stock: m.available_stock,
          net_shortage: net,
          reorder_point: reorderPoint,
          suggested_order_qty: net > 0 ? Math.ceil(net * 1.1) : 0,
        };
      });
      return res.json({
        success: true,
        source: 'api-fallback',
        data: { finished_sku: mrpPayload.finished_sku, production_quantity: mrpPayload.production_quantity, materials },
        requestId: req.requestId,
      });
    }
  } catch (err) {
    next(err);
  }
});

router.get('/operations', requirePermission('analytics:read'), async (req, res, next) => {
  try {
    const startDate = req.query.startDate ? String(req.query.startDate) : undefined;
    const endDate = req.query.endDate ? String(req.query.endDate) : undefined;
    const qs = new URLSearchParams();
    if (startDate) qs.set('start_date', startDate);
    if (endDate) qs.set('end_date', endDate);

    const analyticsBase = process.env.ANALYTICS_SERVICE_URL || env.ANALYTICS_SERVICE_URL;
    try {
      const analyticsUrl = new URL(`/api/v1/analytics/summary?${qs.toString()}`, analyticsBase).toString();
      const data = await callPythonService(analyticsUrl, 'GET');
      return res.json({ success: true, source: 'python-analytics-service', data, requestId: req.requestId });
    } catch {
      return res.json({
        success: true,
        source: 'api-fallback',
        data: { note: 'Python analytics service unavailable; start services/analytics on port 8002 for live read-only PG analytics.' },
        requestId: req.requestId,
      });
    }
  } catch (err) {
    next(err);
  }
});

export default router;
