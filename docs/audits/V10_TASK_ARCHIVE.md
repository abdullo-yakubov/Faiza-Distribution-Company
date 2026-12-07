# V10 task archive

These historical planning files were removed from the V10 task area during branch consolidation. They are preserved here for auditability.

## V10 integration plan

1. Preserve V8.1 cash invariants.
2. Integrate Agent 02, then Agent 03, Agent 04 and Agent 01 as separate commits.
3. After each merge run build and focused tests.
4. Verify EF migration order and replay V8.1 to V10 on a database copy.
5. Run API, security, ledger, warehouse, banking, E2E, Docker and backup checks.
6. Update the requirements matrix only with evidence.

Current checkpoint: Agents 01, 02, 03 and 04 were integrated. Full PostgreSQL, security, infrastructure and E2E validation remained pending at the time of this archive.

## V10 integration checklist

- [x] Integrate Agent 02 and verify build
- [x] Integrate Agent 01 and verify frontend build
- [x] Integrate Agent 03 backend slice
- [x] Add Agent 03 API/WMS integration tests
- [x] Integrate Agent 04
- [ ] Run full PostgreSQL migration and E2E suites
- [ ] Update final requirements matrix
