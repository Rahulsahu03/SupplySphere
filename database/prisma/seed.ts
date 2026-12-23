import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  console.log('Seeding SupplySphere enterprise manufacturing database...');

  const passwordHash = await bcrypt.hash('SupplySphere!2026', 10);

  // 1. Roles
  const roleDefs = [
    { name: 'PROCUREMENT_OFFICER', description: 'Manages suppliers and purchase orders up to approval limit', approvalLimit: '50000.00' },
    { name: 'SUPPLIER', description: 'External supplier portal user with isolated PO access', approvalLimit: null },
    { name: 'WAREHOUSE_OPERATOR', description: 'Manages goods receipt, bins, transfers, and dispatch', approvalLimit: null },
    { name: 'PRODUCTION_PLANNER', description: 'Manages BOMs, MRP, work orders, and material reservations', approvalLimit: null },
    { name: 'QUALITY_INSPECTOR', description: 'Performs batch quality inspections, holds, and releases', approvalLimit: null },
    { name: 'FINANCE_OFFICER', description: 'Executive finance oversight, high-value PO approvals, and valuation', approvalLimit: '250000.00' },
  ];

  const roles: Record<string, { id: string }> = {};
  for (const r of roleDefs) {
    roles[r.name] = await prisma.role.upsert({
      where: { name: r.name },
      update: { description: r.description, approvalLimit: r.approvalLimit },
      create: r,
    });
  }

  // 2. Permissions
  const permissionCodes = [
    'dashboard:read', 'suppliers:read', 'suppliers:write',
    'po:read', 'po:write', 'po:approve', 'po:confirm',
    'gr:read', 'gr:write',
    'warehouse:read', 'warehouse:write', 'inventory:read', 'inventory:adjust', 'inventory:transfer',
    'bom:read', 'bom:write',
    'wo:read', 'wo:write', 'wo:release', 'wo:consume', 'wo:complete',
    'quality:read', 'quality:write', 'quality:release',
    'dispatch:read', 'dispatch:write',
    'finance:read', 'analytics:read', 'planning:read', 'audit:read', 'integrations:write',
  ];

  const permissions: Record<string, { id: string }> = {};
  for (const code of permissionCodes) {
    permissions[code] = await prisma.permission.upsert({
      where: { code },
      update: {},
      create: { code, description: `Permission for ${code}` },
    });
  }

  const rolePermMap: Record<string, string[]> = {
    PROCUREMENT_OFFICER: ['dashboard:read', 'suppliers:read', 'suppliers:write', 'po:read', 'po:write', 'po:approve', 'inventory:read', 'planning:read', 'analytics:read', 'audit:read', 'integrations:write'],
    SUPPLIER: ['dashboard:read', 'po:read', 'po:confirm'],
    WAREHOUSE_OPERATOR: ['dashboard:read', 'po:read', 'gr:read', 'gr:write', 'warehouse:read', 'warehouse:write', 'inventory:read', 'inventory:adjust', 'inventory:transfer', 'dispatch:read', 'dispatch:write', 'integrations:write'],
    PRODUCTION_PLANNER: ['dashboard:read', 'inventory:read', 'bom:read', 'bom:write', 'wo:read', 'wo:write', 'wo:release', 'wo:consume', 'wo:complete', 'planning:read', 'analytics:read'],
    QUALITY_INSPECTOR: ['dashboard:read', 'inventory:read', 'wo:read', 'quality:read', 'quality:write', 'quality:release', 'analytics:read'],
    FINANCE_OFFICER: ['dashboard:read', 'suppliers:read', 'po:read', 'po:approve', 'inventory:read', 'finance:read', 'analytics:read', 'audit:read'],
  };

  for (const [roleName, codes] of Object.entries(rolePermMap)) {
    const roleId = roles[roleName].id;
    for (const code of codes) {
      await prisma.rolePermission.upsert({
        where: { roleId_permissionId: { roleId, permissionId: permissions[code].id } },
        update: {},
        create: { roleId, permissionId: permissions[code].id },
      });
    }
  }

  // 3. Plants & Departments
  const plantWest = await prisma.plant.upsert({
    where: { code: 'PLT-WEST' },
    update: {},
    create: { code: 'PLT-WEST', name: 'Apex Precision Works', location: 'San Jose, CA' },
  });
  const plantEast = await prisma.plant.upsert({
    where: { code: 'PLT-EAST' },
    update: {},
    create: { code: 'PLT-EAST', name: 'Meridian Assembly Hub', location: 'Pittsburgh, PA' },
  });

  const deptProc = await prisma.department.upsert({
    where: { plantId_code: { plantId: plantWest.id, code: 'DEPT-PROC' } },
    update: {},
    create: { plantId: plantWest.id, code: 'DEPT-PROC', name: 'Global Procurement' },
  });
  const deptProd = await prisma.department.upsert({
    where: { plantId_code: { plantId: plantWest.id, code: 'DEPT-PROD' } },
    update: {},
    create: { plantId: plantWest.id, code: 'DEPT-PROD', name: 'Actuator Assembly' },
  });

  // 4. Warehouses & Bins
  const whRaw = await prisma.warehouse.upsert({
    where: { code: 'WH-RAW-01' },
    update: {},
    create: { plantId: plantWest.id, code: 'WH-RAW-01', name: 'West Raw Materials Depot', warehouseType: 'RAW_MATERIAL' },
  });
  const whFg = await prisma.warehouse.upsert({
    where: { code: 'WH-FG-01' },
    update: {},
    create: { plantId: plantWest.id, code: 'WH-FG-01', name: 'West Finished Goods Hub', warehouseType: 'FINISHED_GOODS' },
  });
  const whEast = await prisma.warehouse.upsert({
    where: { code: 'WH-EAST-01' },
    update: {},
    create: { plantId: plantEast.id, code: 'WH-EAST-01', name: 'East Regional Warehouse', warehouseType: 'MIXED' },
  });

  const binRawA1 = await prisma.bin.upsert({
    where: { warehouseId_code: { warehouseId: whRaw.id, code: 'A-01-01' } },
    update: {},
    create: { warehouseId: whRaw.id, code: 'A-01-01', zone: 'Metals & Alloys', capacity: '5000.0000' },
  });
  const binRawB2 = await prisma.bin.upsert({
    where: { warehouseId_code: { warehouseId: whRaw.id, code: 'B-02-01' } },
    update: {},
    create: { warehouseId: whRaw.id, code: 'B-02-01', zone: 'Electronics ESD', capacity: '2000.0000' },
  });
  const binFgC1 = await prisma.bin.upsert({
    where: { warehouseId_code: { warehouseId: whFg.id, code: 'FG-C-01' } },
    update: {},
    create: { warehouseId: whFg.id, code: 'FG-C-01', zone: 'Dispatch Ready', capacity: '1500.0000' },
  });

  // 5. Units & Conversions
  const unitEa = await prisma.unit.upsert({ where: { code: 'EA' }, update: {}, create: { code: 'EA', name: 'Each' } });
  const unitKg = await prisma.unit.upsert({ where: { code: 'KG' }, update: {}, create: { code: 'KG', name: 'Kilogram' } });
  const unitG = await prisma.unit.upsert({ where: { code: 'G' }, update: {}, create: { code: 'G', name: 'Gram' } });
  const unitM = await prisma.unit.upsert({ where: { code: 'M' }, update: {}, create: { code: 'M', name: 'Meter' } });

  await prisma.unitConversion.upsert({
    where: { fromUnitId_toUnitId: { fromUnitId: unitKg.id, toUnitId: unitG.id } },
    update: {},
    create: { fromUnitId: unitKg.id, toUnitId: unitG.id, factor: '1000.000000' },
  });
  await prisma.unitConversion.upsert({
    where: { fromUnitId_toUnitId: { fromUnitId: unitG.id, toUnitId: unitKg.id } },
    update: {},
    create: { fromUnitId: unitG.id, toUnitId: unitKg.id, factor: '0.001000' },
  });

  // 6. Suppliers
  const supKestrel = await prisma.supplier.upsert({
    where: { code: 'SUP-KESTREL' },
    update: {},
    create: {
      code: 'SUP-KESTREL',
      name: 'Kestrel Alloys & Steel Corp',
      category: 'Metals & CNC Forgings',
      contactName: 'Elena Vance',
      contactEmail: 'orders@kestrelalloys.demo',
      contactPhone: '+1-408-555-0142',
      address: '420 Foundry Way, Oakland, CA 94607',
      leadTimeDays: 5,
      deliveryReliability: '96.50',
      qualityAcceptancePct: '98.80',
    },
  });
  const supVanguard = await prisma.supplier.upsert({
    where: { code: 'SUP-VANGUARD' },
    update: {},
    create: {
      code: 'SUP-VANGUARD',
      name: 'Vanguard Micro-Electronics Ltd',
      category: 'Control Boards & Sensors',
      contactName: 'Marcus Chen',
      contactEmail: 'sales@vanguardmicro.demo',
      contactPhone: '+1-512-555-0198',
      address: '890 Silicon Pkwy, Austin, TX 78758',
      leadTimeDays: 7,
      deliveryReliability: '93.20',
      qualityAcceptancePct: '97.40',
    },
  });
  await prisma.supplier.upsert({
    where: { code: 'SUP-NORDIC' },
    update: {},
    create: {
      code: 'SUP-NORDIC',
      name: 'Nordic Polymers & Seals GmbH',
      category: 'Industrial Seals & Gaskets',
      contactName: 'Freja Lindqvist',
      contactEmail: 'dispatch@nordicseals.demo',
      contactPhone: '+49-40-555-0115',
      address: 'Industriestrasse 14, Hamburg',
      leadTimeDays: 10,
      deliveryReliability: '98.10',
      qualityAcceptancePct: '99.20',
    },
  });

  // 7. Demo Users (all 6 roles)
  const demoUsers = [
    { email: 'procurement@supplysphere.demo', fullName: 'Claire Sterling', role: 'PROCUREMENT_OFFICER', approvalLimit: '50000.00', plantId: plantWest.id, warehouseId: whRaw.id, departmentId: deptProc.id },
    { email: 'supplier@kestrelalloys.demo', fullName: 'Elena Vance (Kestrel)', role: 'SUPPLIER', supplierId: supKestrel.id, approvalLimit: null },
    { email: 'warehouse@supplysphere.demo', fullName: 'Derrick Thorne', role: 'WAREHOUSE_OPERATOR', approvalLimit: null, plantId: plantWest.id, warehouseId: whRaw.id },
    { email: 'planner@supplysphere.demo', fullName: 'Maya Patel', role: 'PRODUCTION_PLANNER', approvalLimit: null, plantId: plantWest.id, warehouseId: whRaw.id, departmentId: deptProd.id },
    { email: 'quality@supplysphere.demo', fullName: 'Liam OConnor', role: 'QUALITY_INSPECTOR', approvalLimit: null, plantId: plantWest.id, warehouseId: whFg.id },
    { email: 'finance@supplysphere.demo', fullName: 'Arthur Pendelton', role: 'FINANCE_OFFICER', approvalLimit: '250000.00', plantId: plantWest.id },
  ];

  const usersByEmail: Record<string, { id: string }> = {};
  for (const u of demoUsers) {
    const user = await prisma.user.upsert({
      where: { email: u.email },
      update: { fullName: u.fullName, roleId: roles[u.role].id, supplierId: u.supplierId ?? null, approvalLimit: u.approvalLimit },
      create: {
        email: u.email,
        passwordHash,
        fullName: u.fullName,
        roleId: roles[u.role].id,
        supplierId: u.supplierId ?? null,
        approvalLimit: u.approvalLimit,
      },
    });
    usersByEmail[u.email] = user;

    if (u.plantId || u.warehouseId) {
      const existingScope = await prisma.userScope.findFirst({ where: { userId: user.id } });
      if (!existingScope) {
        await prisma.userScope.create({
          data: {
            userId: user.id,
            plantId: u.plantId ?? null,
            warehouseId: u.warehouseId ?? null,
            departmentId: u.departmentId ?? null,
          },
        });
      }
      // Give warehouse operator & quality inspector access to WH-FG-01 too
      if (u.role === 'WAREHOUSE_OPERATOR' || u.role === 'PRODUCTION_PLANNER') {
        const fgScope = await prisma.userScope.findFirst({ where: { userId: user.id, warehouseId: whFg.id } });
        if (!fgScope) {
          await prisma.userScope.create({ data: { userId: user.id, plantId: plantWest.id, warehouseId: whFg.id } });
        }
      }
    }
  }

  // 8. Items
  const itemHousing = await prisma.item.upsert({
    where: { sku: 'RM-ALU-HSG-01' },
    update: {},
    create: {
      sku: 'RM-ALU-HSG-01',
      name: 'CNC Aluminum 6061 Actuator Housing',
      itemType: 'RAW_MATERIAL',
      baseUnitId: unitEa.id,
      standardCost: '42.50',
      reorderPoint: '120.0000',
      safetyStock: '50.0000',
      leadTimeDays: 5,
    },
  });
  const itemCopper = await prisma.item.upsert({
    where: { sku: 'RM-CU-WIRE-02' },
    update: {},
    create: {
      sku: 'RM-CU-WIRE-02',
      name: 'Enameled Copper Winding Wire',
      itemType: 'RAW_MATERIAL',
      baseUnitId: unitKg.id,
      standardCost: '18.00',
      reorderPoint: '80.0000',
      safetyStock: '30.0000',
      leadTimeDays: 6,
    },
  });
  const itemBoard = await prisma.item.upsert({
    where: { sku: 'CMP-PCB-SERVO-03' },
    update: {},
    create: {
      sku: 'CMP-PCB-SERVO-03',
      name: 'Closed-Loop Servo Control PCB v4',
      itemType: 'COMPONENT',
      baseUnitId: unitEa.id,
      standardCost: '65.00',
      reorderPoint: '100.0000',
      safetyStock: '40.0000',
      leadTimeDays: 7,
    },
  });
  const itemFinished = await prisma.item.upsert({
    where: { sku: 'FG-SERVO-ACT-500' },
    update: {},
    create: {
      sku: 'FG-SERVO-ACT-500',
      name: 'Industrial Servo Actuator 500W',
      itemType: 'FINISHED_GOOD',
      baseUnitId: unitEa.id,
      standardCost: '215.00',
      reorderPoint: '25.0000',
      safetyStock: '10.0000',
      leadTimeDays: 3,
    },
  });

  // 9. Initial Inventory Balances + Ledger
  const warehouseUser = usersByEmail['warehouse@supplysphere.demo'];
  const initialStocks = [
    { warehouseId: whRaw.id, binId: binRawA1.id, itemId: itemHousing.id, batchNumber: 'BATCH-RM-2026-001', qty: '240.0000' },
    { warehouseId: whRaw.id, binId: binRawA1.id, itemId: itemCopper.id, batchNumber: 'BATCH-RM-2026-002', qty: '150.0000' },
    { warehouseId: whRaw.id, binId: binRawB2.id, itemId: itemBoard.id, batchNumber: 'BATCH-RM-2026-003', qty: '180.0000' },
    { warehouseId: whFg.id, binId: binFgC1.id, itemId: itemFinished.id, batchNumber: 'BATCH-FG-2026-001', qty: '35.0000' },
  ];

  for (const s of initialStocks) {
    const existing = await prisma.inventoryBalance.findUnique({
      where: { warehouseId_binId_itemId_batchNumber: { warehouseId: s.warehouseId, binId: s.binId, itemId: s.itemId, batchNumber: s.batchNumber } },
    });
    if (!existing) {
      await prisma.inventoryBalance.create({
        data: {
          warehouseId: s.warehouseId,
          binId: s.binId,
          itemId: s.itemId,
          batchNumber: s.batchNumber,
          onHandQty: s.qty,
          reservedQty: '0.0000',
        },
      });
      await prisma.stockLedger.create({
        data: {
          warehouseId: s.warehouseId,
          binId: s.binId,
          itemId: s.itemId,
          batchNumber: s.batchNumber,
          movementType: 'RECEIPT',
          quantityDelta: s.qty,
          balanceAfter: s.qty,
          referenceType: 'SEED_OPENING',
          referenceId: s.batchNumber,
          idempotencyKey: `seed-open-${s.batchNumber}`,
          notes: 'Initial synthetic opening inventory balance',
          createdById: warehouseUser.id,
        },
      });
    }
  }

  // 10. BOM & BOM Version
  const bom = await prisma.bOM.upsert({
    where: { code: 'BOM-SERVO-500' },
    update: {},
    create: {
      code: 'BOM-SERVO-500',
      name: 'Industrial Servo Actuator 500W Assembly',
      finishedItemId: itemFinished.id,
    },
  });

  const existingVer = await prisma.bOMVersion.findUnique({
    where: { bomId_versionLabel: { bomId: bom.id, versionLabel: 'v1.0' } },
  });
  let bomVersion = existingVer;
  if (!bomVersion) {
    bomVersion = await prisma.bOMVersion.create({
      data: {
        bomId: bom.id,
        versionLabel: 'v1.0',
        isActive: true,
        totalUnitCost: '134.50',
        lines: {
          create: [
            { componentItemId: itemHousing.id, unitId: unitEa.id, quantityPerUnit: '1.0000', scrapAllowancePct: '2.00' },
            { componentItemId: itemCopper.id, unitId: unitKg.id, quantityPerUnit: '1.5000', scrapAllowancePct: '5.00' },
            { componentItemId: itemBoard.id, unitId: unitEa.id, quantityPerUnit: '1.0000', scrapAllowancePct: '1.00' },
          ],
        },
      },
    });
  }

  // 11. Sample Purchase Order
  const procUser = usersByEmail['procurement@supplysphere.demo'];
  const existingPo = await prisma.purchaseOrder.findUnique({ where: { poNumber: 'PO-2026-1001' } });
  if (!existingPo) {
    await prisma.purchaseOrder.create({
      data: {
        poNumber: 'PO-2026-1001',
        supplierId: supKestrel.id,
        plantId: plantWest.id,
        warehouseId: whRaw.id,
        status: 'SENT',
        totalAmount: '8500.00',
        expectedDeliveryDate: new Date(Date.now() + 4 * 86400000),
        notes: 'Q4 safety stock replenishment for CNC housings',
        createdById: procUser.id,
        approvedById: procUser.id,
        approvedAt: new Date(),
        supplierConfirmedAt: new Date(),
        lines: {
          create: [
            { itemId: itemHousing.id, unitId: unitEa.id, orderedQty: '200.0000', receivedQty: '0.0000', unitPrice: '42.50', lineTotal: '8500.00' },
          ],
        },
      },
    });
  }

  // 12. Sample Work Order + Production Batch + Quality Inspection
  const plannerUser = usersByEmail['planner@supplysphere.demo'];
  const qualityUser = usersByEmail['quality@supplysphere.demo'];
  const existingWo = await prisma.workOrder.findUnique({ where: { workOrderNumber: 'WO-2026-5001' } });
  if (!existingWo && bomVersion) {
    const wo = await prisma.workOrder.create({
      data: {
        workOrderNumber: 'WO-2026-5001',
        plantId: plantWest.id,
        warehouseId: whRaw.id,
        bomVersionId: bomVersion.id,
        bomSnapshot: { code: bom.code, versionLabel: 'v1.0', lines: [{ sku: 'RM-ALU-HSG-01', qtyPerUnit: '1.0000' }] },
        plannedQty: '35.0000',
        producedQty: '35.0000',
        status: 'COMPLETED',
        completedAt: new Date(),
        createdById: plannerUser.id,
      },
    });

    const batch = await prisma.productionBatch.upsert({
      where: { batchNumber: 'BATCH-FG-2026-001' },
      update: {},
      create: {
        batchNumber: 'BATCH-FG-2026-001',
        workOrderId: wo.id,
        itemId: itemFinished.id,
        quantity: '35.0000',
        qualityStatus: 'RELEASED',
      },
    });

    await prisma.qualityInspection.upsert({
      where: { inspectionCode: 'QC-2026-001' },
      update: {},
      create: {
        inspectionCode: 'QC-2026-001',
        batchId: batch.id,
        inspectorId: qualityUser.id,
        status: 'RELEASED',
        notes: 'All torque and thermal endurance checks passed.',
        releasedAt: new Date(),
        results: {
          create: [
            { criterion: 'Torque Load Test (Nm)', passed: true, measuredVal: '12.4 Nm' },
            { criterion: 'Insulation Resistance', passed: true, measuredVal: '520 MOhm' },
          ],
        },
      },
    });
  }

  // 13. Sample Notifications & Audit
  const existingNotif = await prisma.notification.findFirst({ where: { title: 'Low Stock Watch: Enameled Copper Wire' } });
  if (!existingNotif) {
    await prisma.notification.createMany({
      data: [
        {
          roleTarget: 'PROCUREMENT_OFFICER',
          category: 'LOW_STOCK',
          severity: 'WARNING',
          title: 'Low Stock Watch: Enameled Copper Wire',
          message: 'Available stock at WH-RAW-01 is approaching reorder point (80 KG).',
        },
        {
          roleTarget: 'WAREHOUSE_OPERATOR',
          category: 'PO_INBOUND',
          severity: 'INFO',
          title: 'Inbound Shipment Confirmed: PO-2026-1001',
          message: 'Kestrel Alloys confirmed 200 EA of CNC Aluminum Actuator Housing.',
        },
      ],
    });
  }

  console.log('SupplySphere database seed completed successfully.');
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
