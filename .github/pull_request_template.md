## Summary
Describe the domain change and which Assessment(s) it addresses.

## Domain & Schema Checklist
- [ ] TypeScript type checking passes (`npm run typecheck`)
- [ ] Automated tests pass (`vitest`, `pytest`, integration)
- [ ] No secrets or `.env` files committed
- [ ] If `/database/prisma/schema.prisma` changed:
  - [ ] Migration is backward-compatible and sequenced
  - [ ] `InventoryBalance` non-negative and no-over-allocation constraints preserved
  - [ ] Stock ledger immutability preserved
- [ ] Authorization enforced server-side with RBAC and scope checks
