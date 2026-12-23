# SupplySphere Architecture & Data Flow

## System Architecture
```mermaid
flowchart LR
  User["Browser (Next.js App Router :3000)"] -->|HTTPS / REST + JWT| Proxy["Nginx Reverse Proxy (:443)"]
  Proxy --> API["Express.js Business API (:4000)"]
  API -->|Prisma Transactions + FOR UPDATE| PG[("PostgreSQL 16 (System of Record)")]
  API -->|Enqueue Jobs| Redis[("Redis 7")]
  Worker["BullMQ Worker"] -->|Consume & Record JobExecution| Redis
  Worker --> PG
  API -->|X-Internal-Token| Planning["FastAPI MRP Service (:8001)"]
  API -->|X-Internal-Token| Analytics["FastAPI Analytics Service (:8002)"]
  Analytics -->|Read-Only Queries| PG
```

## Database Entity-Relationship Diagram
```mermaid
erDiagram
  Role ||--o{ User : "assigned to"
  User ||--o{ UserScope : "scoped to"
  Supplier ||--o{ PurchaseOrder : "fulfills"
  PurchaseOrder ||--|{ PurchaseOrderLine : "contains"
  PurchaseOrder ||--o{ GoodsReceipt : "receives"
  Warehouse ||--|{ Bin : "contains"
  Item ||--o{ InventoryBalance : "tracked in"
  Item ||--o{ StockLedger : "audited in"
  BOM ||--|{ BOMVersion : "versioned as"
  BOMVersion ||--o{ WorkOrder : "snapshots into"
  WorkOrder ||--o{ MaterialReservation : "reserves"
  WorkOrder ||--o{ ProductionBatch : "produces"
  ProductionBatch ||--o{ QualityInspection : "inspected by"
  ProductionBatch ||--o{ DispatchLine : "shipped via"
```
