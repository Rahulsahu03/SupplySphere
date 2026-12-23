# SupplySphere Incident Simulation Runbooks (Assessment 15)

## 1. Stock Mismatch
- **Reproduction**: Attempt a negative stock adjustment (`-999999`) via `POST /api/v1/inventory/adjust` or bypass balance checks.
- **Expected Behavior**: API returns `409 Conflict` (`Insufficient on-hand stock`); PostgreSQL `chk_inventory_non_negative` constraint blocks negative values.
- **Diagnostic Logs**: Check `StockLedger` entries for `itemId` + `batchNumber` and compare sum of `quantityDelta` against `InventoryBalance.onHandQty`.
- **Root Cause**: Unreconciled physical count or concurrent adjustment without lock.
- **Recovery Procedure**: Post an auditable `ADJUSTMENT_IN` or `ADJUSTMENT_OUT` with `reason` and unique `idempotencyKey`.
- **Regression Test**: `tests/integration/manufacturing.test.ts` (blocks negative inventory).
- **Prevention**: `SELECT ... FOR UPDATE` row locking in `applyStockMutation` + DB `CHECK` constraints.

## 2. Failed Work Order
- **Reproduction**: Reserve materials for a Work Order, then cancel or fail it via `POST /api/v1/work-orders/:id/cancel`.
- **Expected Behavior**: All unused `MaterialReservation` rows transition to `RELEASED` and `InventoryBalance.reservedQty` is decremented atomically.
- **Diagnostic Logs**: Inspect `StockLedger` for `RESERVATION_RELEASE` entries referencing `workOrderId`.
- **Recovery Procedure**: Re-create work order from active BOM version after resolving floor issue.

## 3. Incorrect BOM
- **Reproduction**: Attempt to create a BOM where `componentItemId === finishedItemId` or with a negative quantity.
- **Expected Behavior**: API returns `400 Bad Request` (`BOM cannot reference the finished item as its own component`).
- **Recovery Procedure**: Create a new `BOMVersion` (`v2.0`) which deactivates the flawed version while preserving historical `bomSnapshot` on existing work orders.

## 4. Supplier Delay
- **Reproduction**: PO remains in `SENT` past `expectedDeliveryDate`.
- **Expected Behavior**: Notification alert generated; MRP suggests alternative reorder quantities.
- **Recovery Procedure**: Expedite with supplier or reassign procurement to secondary supplier.

## 5. Duplicate Receipt
- **Reproduction**: Replay `POST /api/v1/goods-receipts` with the same `idempotencyKey`.
- **Expected Behavior**: `IdempotencyKey` table returns the original `201` response without double-crediting `InventoryBalance` or `StockLedger`.
- **Regression Test**: `tests/integration/manufacturing.test.ts` (`prevents duplicate goods receipt via idempotency key`).

## 6. Production Queue Backlog
- **Reproduction**: Two competing Work Orders simultaneously request `POST /api/v1/work-orders/:id/reserve` for limited raw material.
- **Expected Behavior**: Deterministic `FOR UPDATE` row locking grants stock to the first transaction (`200 OK`) and rejects the second (`409 Conflict`).
- **Regression Test**: `tests/integration/manufacturing.test.ts` (`handles concurrent competing work order reservations atomically`).
