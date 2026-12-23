import Decimal from 'decimal.js';

Decimal.set({ precision: 20, rounding: Decimal.ROUND_HALF_UP });

export const ROLES = {
  PROCUREMENT_OFFICER: 'PROCUREMENT_OFFICER',
  SUPPLIER: 'SUPPLIER',
  WAREHOUSE_OPERATOR: 'WAREHOUSE_OPERATOR',
  PRODUCTION_PLANNER: 'PRODUCTION_PLANNER',
  QUALITY_INSPECTOR: 'QUALITY_INSPECTOR',
  FINANCE_OFFICER: 'FINANCE_OFFICER',
} as const;

export type RoleName = (typeof ROLES)[keyof typeof ROLES];

export const PO_STATUS = {
  DRAFT: 'DRAFT',
  SUBMITTED: 'SUBMITTED',
  APPROVED: 'APPROVED',
  SENT: 'SENT',
  PARTIALLY_RECEIVED: 'PARTIALLY_RECEIVED',
  RECEIVED: 'RECEIVED',
  CLOSED: 'CLOSED',
  CANCELLED: 'CANCELLED',
} as const;

export type PurchaseOrderStatus = (typeof PO_STATUS)[keyof typeof PO_STATUS];

export const PO_TRANSITIONS: Record<PurchaseOrderStatus, PurchaseOrderStatus[]> = {
  DRAFT: ['SUBMITTED', 'CANCELLED'],
  SUBMITTED: ['APPROVED', 'CANCELLED'],
  APPROVED: ['SENT', 'CANCELLED'],
  SENT: ['PARTIALLY_RECEIVED', 'RECEIVED', 'CANCELLED'],
  PARTIALLY_RECEIVED: ['PARTIALLY_RECEIVED', 'RECEIVED', 'CLOSED'],
  RECEIVED: ['CLOSED'],
  CLOSED: [],
  CANCELLED: [],
};

export const WORK_ORDER_STATUS = {
  PLANNED: 'PLANNED',
  MATERIALS_RESERVED: 'MATERIALS_RESERVED',
  RELEASED: 'RELEASED',
  IN_PROGRESS: 'IN_PROGRESS',
  COMPLETED: 'COMPLETED',
  FAILED: 'FAILED',
  CANCELLED: 'CANCELLED',
} as const;

export type WorkOrderStatus = (typeof WORK_ORDER_STATUS)[keyof typeof WORK_ORDER_STATUS];

export const WORK_ORDER_TRANSITIONS: Record<WorkOrderStatus, WorkOrderStatus[]> = {
  PLANNED: ['MATERIALS_RESERVED', 'CANCELLED'],
  MATERIALS_RESERVED: ['RELEASED', 'CANCELLED'],
  RELEASED: ['IN_PROGRESS', 'FAILED', 'CANCELLED'],
  IN_PROGRESS: ['COMPLETED', 'FAILED', 'CANCELLED'],
  COMPLETED: [],
  FAILED: ['CANCELLED'],
  CANCELLED: [],
};

export const QUALITY_STATUS = {
  PENDING: 'PENDING',
  IN_INSPECTION: 'IN_INSPECTION',
  PASSED: 'PASSED',
  FAILED: 'FAILED',
  ON_HOLD: 'ON_HOLD',
  REWORK: 'REWORK',
  RELEASED: 'RELEASED',
} as const;

export type QualityStatus = (typeof QUALITY_STATUS)[keyof typeof QUALITY_STATUS];

export const DISPATCH_STATUS = {
  PENDING: 'PENDING',
  PACKED: 'PACKED',
  DISPATCHED: 'DISPATCHED',
  DELIVERED: 'DELIVERED',
  CANCELLED: 'CANCELLED',
} as const;

export type DispatchStatus = (typeof DISPATCH_STATUS)[keyof typeof DISPATCH_STATUS];

export const LEDGER_MOVEMENT_TYPE = {
  RECEIPT: 'RECEIPT',
  RESERVATION: 'RESERVATION',
  RESERVATION_RELEASE: 'RESERVATION_RELEASE',
  CONSUMPTION: 'CONSUMPTION',
  PRODUCTION_OUTPUT: 'PRODUCTION_OUTPUT',
  DISPATCH: 'DISPATCH',
  TRANSFER_OUT: 'TRANSFER_OUT',
  TRANSFER_IN: 'TRANSFER_IN',
  ADJUSTMENT_IN: 'ADJUSTMENT_IN',
  ADJUSTMENT_OUT: 'ADJUSTMENT_OUT',
  REVERSAL: 'REVERSAL',
} as const;

export type LedgerMovementType = (typeof LEDGER_MOVEMENT_TYPE)[keyof typeof LEDGER_MOVEMENT_TYPE];

export function toDecimal(value: string | number | Decimal): Decimal {
  return new Decimal(value);
}

export function roundQty(value: string | number | Decimal): string {
  return new Decimal(value).toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toFixed(4);
}

export function roundMoney(value: string | number | Decimal): string {
  return new Decimal(value).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2);
}

export function convertUnit(
  quantity: string | number | Decimal,
  conversionFactor: string | number | Decimal
): Decimal {
  const qty = new Decimal(quantity);
  const factor = new Decimal(conversionFactor);
  if (factor.lte(0)) {
    throw new Error('Unit conversion factor must be positive');
  }
  return qty.mul(factor);
}

export function calculateBomRequiredQty(
  productionQty: string | number | Decimal,
  qtyPerUnit: string | number | Decimal,
  scrapAllowancePct: string | number | Decimal = 0,
  conversionFactor: string | number | Decimal = 1
): Decimal {
  const prod = new Decimal(productionQty);
  const perUnit = new Decimal(qtyPerUnit);
  const scrap = new Decimal(scrapAllowancePct).div(100);
  const baseQty = prod.mul(perUnit).mul(new Decimal(1).add(scrap));
  return convertUnit(baseQty, conversionFactor).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
}

export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
  meta?: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
  requestId: string;
}

export interface ApiErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
  requestId: string;
}
