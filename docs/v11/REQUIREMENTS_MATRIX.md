# V11 requirements matrix

| ID | Requirement | Status | Evidence / next action |
|---|---|---|---|
| F-001 | Prevent uncontrolled backdated cash shifts | VERIFIED | Ledger-integrity proves later closed shifts and backdated postings are blocked |
| F-002 | Enforce inter-cashbox transfer approvals | IN_PROGRESS | Atomic transfer posting exists; threshold/self-approval/draft-approval workflow pending |
| F-003 | Implement financial period closure | IN_PROGRESS | FinancialPeriods entity, migration, API, branch scope, and audit added; UI/API suite pending |
| F-004 | Implement controlled period reopening and audit | IN_PROGRESS | Independent actor restriction and audit reason added; UI/API suite pending |
| F-005 | Validate PCO/RCO numbering | NOT_STARTED | Audit allocator and add duplicate/concurrency tests |
| F-006 | Reconcile ledger, cashbook, balances, and closed shifts | VERIFIED | `/api/reports/cash-reconciliation` and 10 ledger checks pass |
| F-007 | Validate accounting forms and legal compliance | BLOCKED_OWNER_ACTION | Educational label retained; official forms need external professional validation |
| F-008 | Enforce authentication by default | VERIFIED | Fallback policy and public-route allowlist verified by security and catalog sweeps |
| F-009 | Resolve refresh-token concurrency risks | IMPLEMENTED | 053e633: single-flight refresh per tab, Web Locks + localStorage cross-tab serialization, 409 refresh_superseded retry; reuse detection kept (race window default off). Evidence: `RefreshRotationTests`, `frontend/tests/api.test.js` pass; live multi-tab API run pending |
| F-010 | Verify rate limiting, CSRF, and password hashing | IMPLEMENTED | Facts recorded in SECURITY_AUDIT.md (fixed-window per-IP limits, login lockout, CSRF header + Origin on cookie routes, PBKDF2-SHA512 600k). Hardened: Production refuses SameSite=None refresh cookie. `SecurityConfigurationTests` pass |
| F-011 | Enforce AI read-only access | IMPLEMENTED | 20ac51b: read-only tool allowlist, mutation/injection/secret refusal before tools, per-tool scope check, audit `assistant_refused`. `AssistantPolicyTests` pass; API case in `tests/v11-security.mjs` written, not yet run |
| F-012 | Implement or verify CRM branch isolation | VERIFIED | V10.1 suite proves positive and cross-branch isolation |
| F-013 | Implement scoped integration authentication | IMPLEMENTED | `IntegrationClient` service accounts: SHA-256 hashed 256-bit secret shown once, six scopes, own-system binding, two-secret rotation window, per-client limit, audit of calls/denials; admin API `/api/integration-clients`; migration `V11IntegrationClients`. xUnit pass; `tests/v11-security.mjs` not yet run |
| F-014 | Scan secrets throughout Git history | NOT_STARTED | Preserve history; scan with redaction |
| F-015 | Audit and safely update dependencies | NOT_STARTED | NuGet/npm audit and controlled upgrades |
| F-016 | Establish server-authoritative permissions | IMPLEMENTED | `GET /api/auth/permissions` (`PermissionCatalog`, roles from DB, separation of duties); UI navigation/abilities consume it, local matrix only as fallback. xUnit + `frontend/tests/permissions.test.js` pass; API parity test written, not yet run; per-route ERP parity remains |
| F-017 | Complete four ERP role workspaces | NOT_STARTED | Role workflows and server/UI acceptance tests |
| F-018 | Complete sales, shipment, delivery, and return workflows | NOT_STARTED | End-to-end ERP workflow implementation |
| F-019 | Complete warehouse documents and master data | NOT_STARTED | WMS API/UI and FIFO/FEFO/reservation tests |
| F-020 | Implement server-side pagination, filtering, sorting | IN_PROGRESS | Sales orders use server q/sort/page; remaining ERP lists pending |
| F-021 | Virtualize large lists where justified | NOT_STARTED | Benchmark then implement justified virtualization |
| F-022 | Complete nine role-specific dashboards | NOT_STARTED | Role dashboard inventory and implementation |
| F-023 | Validate accessibility, responsiveness, browser UX | PARTIAL | Existing UI audit; add V11 regression gates |
| F-024 | Move complex endpoint logic into services | NOT_STARTED | Extract prioritized financial/ERP endpoints |
| F-025 | Optimize ledger posting queries | NOT_STARTED | Query plan and benchmark; preserve reconciliation |
| F-026 | Optimize AccessMiddleware database access | NOT_STARTED | Cache/reshape session and permission reads safely |
| F-027 | Improve concurrency, conflict handling, idempotency | NOT_STARTED | Preserve existing identical retry semantics |
| F-028 | Optimize SQL, indexes, BI, and report generation | NOT_STARTED | Baseline plans and targeted indexes |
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

