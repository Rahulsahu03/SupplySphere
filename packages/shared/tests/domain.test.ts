import { describe, it, expect } from 'vitest';
import { calculateBomRequiredQty, convertUnit, PO_TRANSITIONS, WORK_ORDER_TRANSITIONS } from '../src/index';

describe('SupplySphere Shared Domain Calculations', () => {
  it('computes BOM required quantity with scrap allowance and unit conversion', () => {
    // 100 units * 2 kg * (1 + 5% scrap) * 1000 g/kg = 210,000 g
    const result = calculateBomRequiredQty(100, 2, 5, 1000);
    expect(result.toNumber()).toBe(210000);
  });

  it('rejects non-positive conversion factor', () => {
    expect(() => convertUnit(10, 0)).toThrow('Unit conversion factor must be positive');
  });

  it('validates PO and WorkOrder state machine transitions', () => {
    expect(PO_TRANSITIONS.DRAFT).toContain('SUBMITTED');
    expect(PO_TRANSITIONS.CLOSED).toHaveLength(0);
    expect(WORK_ORDER_TRANSITIONS.PLANNED).toContain('MATERIALS_RESERVED');
    expect(WORK_ORDER_TRANSITIONS.COMPLETED).toHaveLength(0);
  });
});
