# V11 requirements matrix

| ID | Requirement | Status | Evidence / next action |
|---|---|---|---|
| F-001 | Prevent uncontrolled backdated cash shifts | VERIFIED | Ledger-integrity proves later closed shifts and backdated postings are blocked |
| F-002 | Enforce inter-cashbox transfer approvals | IN_PROGRESS | Implemented: org threshold (admin, audited), pending_approval drafts that do not touch balances, independent approver (API 403 + `CK_Transfers_IndependentDecision`), mandatory rejection reason, one-way status transitions, idempotent retries, atomic posting on approval, decision history and audit; migration `V11TransferApprovals` (snapshot consistent, `has-pending-model-changes`: none); xUnit `TransferApprovalRulesTests` pass; UI queue on Transfers page. Next: execute `tests/v11-finance.mjs` on a disposable DB |
| F-003 | Implement financial period closure | IN_PROGRESS | API, branch scope, audit and server guards (transfers incl. approval-time posting); UI on Shifts page (organization/branch, day/month/custom, overlap 409 surfaced). Next: execute `tests/v11-finance.mjs` (close, overlap, RBAC, closed-period refusal with rollback) |
| F-004 | Implement controlled period reopening and audit | IN_PROGRESS | Reopening by a different employee with mandatory reason, audited; UI hides the action for the closer and explains why. Next: execute `tests/v11-finance.mjs` reopening cases |
| F-005 | Validate PCO/RCO numbering | IN_PROGRESS | `GET /api/reports/document-numbering` reconciles counters vs posted documents (gaps, duplicates, beyond-counter, unparsed, unnumbered drafts); xUnit `DocumentNumberingRulesTests` pass; API check in `tests/v11-finance.mjs` not yet executed; concurrency allocation test and UI pending |
| F-006 | Reconcile ledger, cashbook, balances, and closed shifts | VERIFIED | `/api/reports/cash-reconciliation` and 10 ledger checks pass |
| F-007 | Validate accounting forms and legal compliance | BLOCKED_OWNER_ACTION | Educational label retained; official forms need external professional validation |
| F-008 | Enforce authentication by default | VERIFIED | Fallback policy and public-route allowlist verified by security and catalog sweeps |
| F-009 | Resolve refresh-token concurrency risks | NOT_STARTED | Cross-tab test and server reconciliation |
| F-010 | Verify rate limiting, CSRF, and password hashing | PARTIAL | Reproduce current behavior and measure production configuration |
| F-011 | Enforce AI read-only access | NOT_STARTED | Server-side capability allowlist and tests |
| F-012 | Implement or verify CRM branch isolation | VERIFIED | V10.1 suite proves positive and cross-branch isolation |
| F-013 | Implement scoped integration authentication | NOT_STARTED | Design dedicated service identity and scopes |
| F-014 | Scan secrets throughout Git history | NOT_STARTED | Preserve history; scan with redaction |
| F-015 | Audit and safely update dependencies | NOT_STARTED | NuGet/npm audit and controlled upgrades |
| F-016 | Establish server-authoritative permissions | NOT_STARTED | Server contract and UI parity tests |
| F-017 | Complete four ERP role workspaces | IN_PROGRESS | erpAbilities maps storekeeper/sales_rep/logistician/marketer to server role groups; paged ERP pages show role actions (ship/return, order steps, trip load/delivery, campaigns); frontend tests pass; tests/v11-erp.mjs role checks written, not yet run; browser workday pending |
| F-018 | Complete sales, shipment, delivery, and return workflows | IN_PROGRESS | DocumentStates drives order/shipment/trip transitions with Russian 409 texts and nextStates in views; UI: confirm, FEFO reserve, pick list, ship, deliver, return, trip load; xUnit pass; tests/v11-erp.mjs transitions written, not yet run; payment/cash-document browser leg pending |
| F-019 | Complete warehouse documents and master data | IN_PROGRESS | FEFO/FIFO allocator and StockAllocator.Usable covered by xUnit; GET /stock/reservations (FEFO journal) and /stock/alerts (expired/expiring lots, drafts, in transit); lots expiry filter and badges in UI; API suite not yet run; serials, labels, count UX pending |
| F-020 | Implement server-side pagination, filtering, sorting | IN_PROGRESS | ListQuery (q/sort/page/pageSize, 400 on unknown sort) for partners, products, stock, lots, reservations, stock documents, purchase/sales orders, shipments, returns, trips; legacy array without page kept; UI uses usePagedList/DataView pager; tests/v11-erp.mjs written, not yet run; small reference lists (warehouses, brands, fleet, campaigns) stay unpaged |
| F-021 | Virtualize large lists where justified | PARTIAL | Decision: virtualization not justified now - ERP tables render at most 100 server rows per page (default 50) and use native table semantics for screen readers; revisit only if a measured large-dataset interaction test shows jank |
| F-022 | Complete nine role-specific dashboards | IN_PROGRESS | RoleDashboard shows start KPIs for all nine roles from existing APIs (dashboard, approvals, audit, backups, users, sales/shipments/trips/stock/alerts/campaigns/equipment), filtered by canSee; frontend test checks coverage; live data verification pending |
| F-023 | Validate accessibility, responsiveness, browser UX | PARTIAL | Changed ERP pages: labelled pager with aria-live, scope=col headers, caption, focusable scroll region, focus-visible outlines, 320-1920 px wrapping for filters/actions/KPIs, Phosphor icons only; browser width/axe run pending |
| F-024 | Move complex endpoint logic into services | PARTIAL | Settlement and representative receipt logic in IDebtDocumentService/IRepresentativeReceiptService (07c7958), DI registered, unit/source tests; API suite tests/v11-performance.mjs not run; other ERP endpoints pending |
| F-025 | Optimize ledger posting queries | IN_PROGRESS | Aggregated posting window (7299f6e), equivalence proven on 5000 random ledgers; scripts/perf/ledger-bench.mjs ready, not run; no timings claimed |
| F-026 | Optimize AccessMiddleware database access | IN_PROGRESS | One-query AccessSnapshot (1ca492c): 4-6 reads to 1 by code analysis, no cache; revocation checks in tests/v11-performance.mjs not run; latency not measured |
| F-027 | Improve concurrency, conflict handling, idempotency | IN_PROGRESS | 40001/40P01 classified at any depth (a96026f), 409 without automatic write retry, RequestKey/expectedVersion idempotency unchanged; concurrent API checks not run |
| F-028 | Optimize SQL, indexes, BI, and report generation | IN_PROGRESS | Index-only migration V11PerformanceIndexes via dotnet ef, snapshot consistent (47f6a00); EXPLAIN evidence and BI/report work pending |
| F-029 | Optimize frontend bundles and icon dependencies | VERIFIED | `lucide-react` removed; Phosphor-only icon implementation |
| F-030 | Implement 3-2-1 backup | NOT_STARTED | Infrastructure and automation; no off-host secret exposure |
| F-031 | Verify disaster recovery and measure RPO/RTO | NOT_STARTED | Isolated restore, timed recovery evidence |
| F-032 | Run complete backend, frontend, PostgreSQL, Docker, E2E suites | IN_PROGRESS | Baseline build/unit/frontend pass; API/E2E pending |
| F-033 | Execute controlled load testing | NOT_STARTED | Synthetic environment only |
| F-034 | Implement monitoring, logs, tracing, alerting | NOT_STARTED | Add metrics/tracing and run evidence |
| F-035 | Protect main; implement CI gates, staging, rollback | PARTIAL | CI exists; branch protection and staging remain external/configuration |
| F-036 | Align diploma specification and ERP scope | NOT_STARTED | Consolidate docs and preserve diploma topic |
| F-037 | Resolve licensing, SECURITY.md, Release, QuestPDF | BLOCKED_OWNER_ACTION | LICENSE/SECURITY decisions, QuestPDF terms, GitHub Release |
| F-038 | Complete RU/TG/EN localization QA | NOT_STARTED | Third-party Tajik linguistic QA required |
| F-039 | Validate real Ollama and unify configuration | NOT_STARTED | Real-model validation in resource-capable environment |
| F-040 | Consolidate documentation and corporate content | IN_PROGRESS | V11 tracker and baseline documents initialized |

