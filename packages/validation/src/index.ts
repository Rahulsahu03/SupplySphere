import { z } from 'zod';

export const positiveDecimalString = z
  .union([z.string(), z.number()])
  .transform((v) => String(v))
  .refine((v) => /^\d+(\.\d{1,4})?$/.test(v) && parseFloat(v) > 0, {
    message: 'Must be a positive decimal number with up to 4 decimal places',
  });

export const nonNegativeDecimalString = z
  .union([z.string(), z.number()])
  .transform((v) => String(v))
  .refine((v) => /^\d+(\.\d{1,4})?$/.test(v) && parseFloat(v) >= 0, {
    message: 'Must be a non-negative decimal number with up to 4 decimal places',
  });

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
});

export const refreshTokenSchema = z.object({
  refreshToken: z.string().min(10).optional(),
});

export const createSupplierSchema = z.object({
  code: z.string().min(2).max(32),
  name: z.string().min(2).max(160),
  category: z.string().min(2).max(80),
  contactName: z.string().min(2).max(120),
  contactEmail: z.string().email(),
  contactPhone: z.string().min(5).max(40),
  leadTimeDays: z.number().int().min(1).max(365),
  address: z.string().min(5).max(300),
});

export const updateSupplierSchema = createSupplierSchema.partial().extend({
  isActive: z.boolean().optional(),
});

export const poLineInputSchema = z.object({
  itemId: z.string().uuid(),
  unitId: z.string().uuid(),
  orderedQty: positiveDecimalString,
  unitPrice: positiveDecimalString,
});

export const createPurchaseOrderSchema = z.object({
  supplierId: z.string().uuid(),
  plantId: z.string().uuid(),
  warehouseId: z.string().uuid(),
  expectedDeliveryDate: z.string().datetime().optional(),
  notes: z.string().max(500).optional(),
  lines: z.array(poLineInputSchema).min(1),
});

export const createGoodsReceiptSchema = z.object({
  purchaseOrderId: z.string().uuid(),
  warehouseId: z.string().uuid(),
  idempotencyKey: z.string().min(8).max(128),
  deliveryNoteRef: z.string().max(100).optional(),
  lines: z
    .array(
      z.object({
        purchaseOrderLineId: z.string().uuid(),
        binId: z.string().uuid(),
        receivedQty: positiveDecimalString,
        batchNumber: z.string().min(3).max(64).optional(),
      })
    )
    .min(1),
});

export const stockAdjustmentSchema = z.object({
  warehouseId: z.string().uuid(),
  binId: z.string().uuid(),
  itemId: z.string().uuid(),
  quantityDelta: z
    .union([z.string(), z.number()])
    .transform((v) => String(v))
    .refine((v) => /^-?\d+(\.\d{1,4})?$/.test(v) && parseFloat(v) !== 0, {
      message: 'quantityDelta must be a non-zero decimal',
    }),
  reason: z.string().min(5).max(300),
  batchNumber: z.string().max(64).optional(),
  idempotencyKey: z.string().min(8).max(128),
});

export const stockTransferSchema = z.object({
  sourceWarehouseId: z.string().uuid(),
  sourceBinId: z.string().uuid(),
  targetWarehouseId: z.string().uuid(),
  targetBinId: z.string().uuid(),
  itemId: z.string().uuid(),
  quantity: positiveDecimalString,
  batchNumber: z.string().max(64).optional(),
  idempotencyKey: z.string().min(8).max(128),
});

export const createBomSchema = z.object({
  finishedItemId: z.string().uuid(),
  code: z.string().min(2).max(40),
  name: z.string().min(2).max(160),
  versionLabel: z.string().min(1).max(20).default('v1.0'),
  effectiveFrom: z.string().datetime().optional(),
  lines: z
    .array(
      z.object({
        componentItemId: z.string().uuid(),
        unitId: z.string().uuid(),
        quantityPerUnit: positiveDecimalString,
        scrapAllowancePct: nonNegativeDecimalString.default('0'),
      })
    )
    .min(1),
});

export const createWorkOrderSchema = z.object({
  plantId: z.string().uuid(),
  warehouseId: z.string().uuid(),
  bomVersionId: z.string().uuid(),
  plannedQty: positiveDecimalString,
  scheduledStart: z.string().datetime().optional(),
  scheduledEnd: z.string().datetime().optional(),
  notes: z.string().max(500).optional(),
});

export const issueMaterialsSchema = z.object({
  idempotencyKey: z.string().min(8).max(128),
  issues: z
    .array(
      z.object({
        reservationId: z.string().uuid(),
        issuedQty: positiveDecimalString,
      })
    )
    .min(1),
});

export const completeWorkOrderSchema = z.object({
  idempotencyKey: z.string().min(8).max(128),
  producedQty: positiveDecimalString,
  binId: z.string().uuid(),
  batchNumber: z.string().min(3).max(64).optional(),
});

export const createQualityInspectionSchema = z.object({
  batchId: z.string().uuid(),
  checklist: z.array(
    z.object({
      criterion: z.string().min(2).max(120),
      passed: z.boolean(),
      measuredValue: z.string().max(80).optional(),
      notes: z.string().max(240).optional(),
    })
  ),
  outcome: z.enum(['PASSED', 'FAILED', 'ON_HOLD', 'REWORK']),
  rejectionReason: z.string().max(300).optional(),
  notes: z.string().max(500).optional(),
});

export const createDispatchOrderSchema = z.object({
  warehouseId: z.string().uuid(),
  customerName: z.string().min(2).max(160),
  destinationAddress: z.string().min(5).max(300),
  carrierName: z.string().min(2).max(80),
  idempotencyKey: z.string().min(8).max(128),
  lines: z
    .array(
      z.object({
        batchId: z.string().uuid(),
        binId: z.string().uuid(),
        quantity: positiveDecimalString,
      })
    )
    .min(1),
});
