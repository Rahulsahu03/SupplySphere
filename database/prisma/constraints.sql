-- Critical database-level safety constraints (Assessment 03 & Business Rules)
-- Prevent negative inventory and over-allocation at the PostgreSQL engine level.

ALTER TABLE "InventoryBalance"
  DROP CONSTRAINT IF EXISTS chk_inventory_non_negative,
  ADD CONSTRAINT chk_inventory_non_negative CHECK ("onHandQty" >= 0 AND "reservedQty" >= 0);

ALTER TABLE "InventoryBalance"
  DROP CONSTRAINT IF EXISTS chk_inventory_no_overallocation,
  ADD CONSTRAINT chk_inventory_no_overallocation CHECK ("onHandQty" >= "reservedQty");

ALTER TABLE "PurchaseOrderLine"
  DROP CONSTRAINT IF EXISTS chk_po_line_qty,
  ADD CONSTRAINT chk_po_line_qty CHECK ("orderedQty" > 0 AND "receivedQty" >= 0);

ALTER TABLE "GoodsReceiptLine"
  DROP CONSTRAINT IF EXISTS chk_gr_line_qty,
  ADD CONSTRAINT chk_gr_line_qty CHECK ("receivedQty" > 0);

ALTER TABLE "MaterialReservation"
  DROP CONSTRAINT IF EXISTS chk_reservation_qty,
  ADD CONSTRAINT chk_reservation_qty CHECK ("reservedQty" > 0 AND "issuedQty" >= 0 AND "issuedQty" <= "reservedQty");

ALTER TABLE "BOMLine"
  DROP CONSTRAINT IF EXISTS chk_bom_line_qty,
  ADD CONSTRAINT chk_bom_line_qty CHECK ("quantityPerUnit" > 0 AND "scrapAllowancePct" >= 0);
