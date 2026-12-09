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
| F-009 | Resolve refresh-token concurrency risks | NOT_STARTED | Cross-tab test and server reconciliation |
| F-010 | Verify rate limiting, CSRF, and password hashing | PARTIAL | Reproduce current behavior and measure production configuration |
| F-011 | Enforce AI read-only access | NOT_STARTED | Server-side capability allowlist and tests |
| F-012 | Implement or verify CRM branch isolation | VERIFIED | V10.1 suite proves positive and cross-branch isolation |
| F-013 | Implement scoped integration authentication | NOT_STARTED | Design dedicated service identity and scopes |
| F-014 | Scan secrets throughout Git history | VERIFIED | `scripts/security/scan-secrets.mjs` over `git log --all`: 0 unreviewed findings (17 reviewed test fixtures/placeholders allowlisted by fingerprint); history preserved; CI gate added. gitleaks not installed locally, CI gitleaks history run is informational (SECURITY_AUDIT, F-014) |
| F-015 | Audit and safely update dependencies | VERIFIED | NuGet vulnerable incl. transitive: none; npm audit frontend and tests/e2e: 0; NuGet patch updates applied (build 0 errors, xUnit 236/236); majors, OpenTelemetry 1.21, QuestPDF, npm minors documented (SECURITY_AUDIT, F-015) |
| F-016 | Establish server-authoritative permissions | NOT_STARTED | Server contract and UI parity tests |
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
| F-030 | Implement 3-2-1 backup | PARTIAL | `scripts/backup/backup-321.mjs`: primary + second medium + rclone off-host, SHA-256 manifests, AES-256-GCM, retention, log; unit tests 5/5. Off-host target BLOCKED_OWNER_ACTION (storage, credentials) |
| F-031 | Verify disaster recovery and measure RPO/RTO | PARTIAL | `scripts/backup/restore-verify.mjs` restores into an isolated cluster or empty `*_restore` DB and measures RTO/RPO; not executed yet, no measured values; independent-host restore BLOCKED_OWNER_ACTION |
| F-032 | Run complete backend, frontend, PostgreSQL, Docker, E2E suites | IN_PROGRESS | Baseline build/unit/frontend pass; API/E2E pending |
| F-033 | Execute controlled load testing | PARTIAL | `tests/load/read-mix.mjs` + README: loopback-only read mix with thresholds; not executed, no results claimed |
| F-034 | Implement monitoring, logs, tracing, alerting | IMPLEMENTED | Correlation id, JSON logs, `/metrics` (admin or token, never anonymous: 401 keeps the OpenAPI anonymous sweep valid), optional OTLP, `/health` {status, utc}, `/health/ready` with DB and migrations, `deploy/monitoring/alerts.yml`; runtime alert evidence and Grafana pending |
| F-035 | Protect main; implement CI gates, staging, rollback | PARTIAL | CI gates: build, xUnit, frontend test/build, NuGet/npm audit, secret scan (tree + history), EF model, API/E2E, containers, promtool; rollback documented in DEPLOYMENT_GUIDE. Branch protection and staging: BLOCKED_OWNER_ACTION |
| F-036 | Align diploma specification and ERP scope | IN_PROGRESS | DIPLOMA_GUIDE keeps the topic and maps demo steps to code/tests; DEPLOYMENT_GUIDE, OPERATIONS_RUNBOOK, INCIDENT_RESPONSE written from code |
| F-037 | Resolve licensing, SECURITY.md, Release, QuestPDF | PARTIAL | SECURITY.md added (GitHub Security Advisories). LICENSE choice, QuestPDF licence confirmation, GitHub Release: BLOCKED_OWNER_ACTION |
| F-038 | Complete RU/TG/EN localization QA | NOT_STARTED | Third-party Tajik linguistic QA required |
| F-039 | Validate real Ollama and unify configuration | NOT_STARTED | Real-model validation in resource-capable environment |
| F-040 | Consolidate documentation and corporate content | IN_PROGRESS | ADMIN/USER manuals, BACKUP_RECOVERY, SECURITY_AUDIT sections and tests/load README written from the current code |

