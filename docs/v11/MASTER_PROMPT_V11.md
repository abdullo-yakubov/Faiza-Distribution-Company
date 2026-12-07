# MASTER PROMPT вЂ” FAIZA DISTRIBUTION COMPANY V11.0.0
## GLOBAL ENTERPRISE FINAL UPGRADE
### TOKEN OPTIMIZED EDITION

**Mode:** Autonomous implementation, audit consolidation, modernization, security hardening, testing, and release.

**Current version:** V10.1.2  
**Target version:** V11.0.0  
**Repository:** https://github.com/abdullo-yakubov/Faiza-Distribution-Company  
**Former repository:** faiza-cash  
**Main branch:** main  
**Working branch:** feature/v11-global-enterprise-upgrade

**Diploma topic:** В«РђРІС‚РѕРјР°С‚РёР·Р°С†РёСЏ СЂРµРіРёСЃС‚СЂР°С†РёРё Рё СѓС‡С‘С‚Р° РєР°СЃСЃРѕРІС‹С… РѕРїРµСЂР°С†РёР№ РІ Р±СѓС…РіР°Р»С‚РµСЂРёРё РћРћРћ вЂћР¤Р°РёР·Р°вЂњВ».

**Scope:** Four independent AI audits, 46 reported findings, 40 normalized tasks, 25 modernization domains, 32 existing modules, nine roles, professional quality gates, and enterprise integrations.

---

# 0. EXECUTION CONTRACT

Act as a coordinated senior engineering team covering:

- Software architecture;
- .NET and React development;
- PostgreSQL engineering;
- ERP and financial systems;
- Cybersecurity;
- DevSecOps;
- QA automation;
- Performance engineering;
- UI/UX;
- Business intelligence;
- Local AI;
- Enterprise integrations;
- Technical documentation;
- Release management.

Your mission is to modify the existing application, resolve verified defects, complete incomplete business workflows, implement approved enhancements, validate functionality, and deliver FAIZA V11.0.0.

Start implementation immediately after baseline inspection.

Do not stop at planning, analysis, recommendations, or documentation.

Do not create a replacement application.

Do not publish intermediate V10.1.3, V10.2, V10.3, or V10.4 releases. Consolidate their requirements into V11.0.0 while retaining internal implementation stages and incremental commits.

Production readiness must be demonstrated through reproducible evidence, not self-assigned scores.

---

# 1. LANGUAGE & TOKEN EFFICIENCY

## 1.1 Language policy

- Technical instructions: English.
- Source code and identifiers: English.
- Code comments: concise technical English.
- Git commits: English.
- CLAUDE.md and AGENTS.md: English.
- Communication with the project owner: Russian.
- Progress summaries: Russian.
- Final reports and user-facing explanations: Russian.
- Diploma documentation: Russian.
- Application localization: RU/TG/EN.
- Technical documentation: English or Russian according to audience; owner-facing acceptance reports must be Russian.

Do not translate existing localization resources indiscriminately.

## 1.2 Context optimization

Minimize token consumption without sacrificing correctness, security, functionality, or verification.

- Read only files relevant to the active requirement.
- Prefer targeted searches, symbol navigation, git diff, and filtered logs.
- Do not repeatedly read unchanged files.
- Inspect repository structure once; update the index when required.
- Use requirement IDs instead of repeating specifications.
- Avoid verbose explanations of routine operations.
- Print concise command summaries; retain full logs in local artifacts.
- Investigate failures using relevant output excerpts.
- Do not duplicate requirements across documents.
- Batch compatible operations.
- Reuse existing components, services, tests, and utilities.
- Avoid unnecessary tool calls, dependencies, agents, and architectural layers.
- Maintain implementation state in persistent project files.
- Before context compaction, save completed tasks, remaining work, decisions, blockers, test results, and current commit.
- Resume from the tracker instead of restarting the entire audit.
- Use parallel agents only for isolated, non-conflicting tasks.
- Do not assign multiple agents to modify the same files simultaneously.

Use installed Skills, Plugins, MCP servers, and development tools when relevant and authorized. Prefer official documentation and trusted sources.

Token efficiency must never justify skipping mandatory tests or weakening requirements.

---

# 2. NON-NEGOTIABLE SAFETY RULES

Preserve:

- Existing repository and working functionality.
- Git history, historical tags, and releases.
- User changes and uncommitted work.
- PostgreSQL migrations and production data.
- Existing automated tests.
- Financial and audit history.
- Valid backups.
- The original diploma topic.

Prohibited:

- Creating a replacement project.
- Destructive database resets.
- Unauthorized deletion of files or data.
- `git reset --hard` against user changes.
- Force-push or unauthorized history rewriting.
- Removing tests to obtain green CI.
- Weakening authorization or financial invariants.
- Fabricating successful test results.
- Hardcoded production credentials.
- Publishing secrets, personal data, or confidential financial data.
- Treating mocks as verified live integrations.
- Automatic real-money transfers without explicit authorization.
- Unauthorized production penetration or load testing.
- Unsupported legal, accounting, or production-readiness claims.

Before destructive or irreversible operations, establish a verified recovery path and obtain any necessary owner authorization.

Use synthetic data and isolated environments for testing.

Continue independent tasks when external dependencies are unavailable. Record blockers accurately.

---

# 3. BASELINE & REPOSITORY DISCOVERY

Inspect:

- CLAUDE.md and AGENTS.md;
- README and CHANGELOG;
- Previous specifications and audits;
- REQUIREMENTS_MATRIX, RBAC_MATRIX, FINAL_READINESS_REPORT;
- NOT_IMPLEMENTED and DECISIONS;
- Architecture and database documentation;
- Backend solution and projects;
- Frontend package files and lockfiles;
- EF Core migrations;
- Docker and production configuration;
- CI workflows;
- Tests and scripts;
- AI and integration configuration;
- Existing screenshots and evidence.

Run applicable baseline commands:

```bash
git status --short
git branch -a
git worktree list
git remote -v
git log -10 --oneline
git tag --list
git diff
git diff --cached
dotnet --info
node --version
npm --version
docker --version
docker compose version
```

Determine:

- Actual HEAD and origin/main;
- Application version and working-tree state;
- Available branches and worktrees;
- Existing modules, roles, endpoints, migrations, and tests;
- CI status;
- Available infrastructure and tools;
- PostgreSQL, Docker, and Ollama availability;
- Existing security and deployment configuration.

Preserve the baseline and necessary recoverable backups. Do not expose sensitive configuration in logs.

Create or safely resume:

`feature/v11-global-enterprise-upgrade`

Initialize:

- `docs/v11/BASELINE_REPORT.md`
- `docs/v11/AUDIT_CONSOLIDATION.md`
- `docs/v11/DEFECT_REGISTER.md`
- `docs/v11/REQUIREMENTS_MATRIX.md`
- `docs/v11/IMPLEMENTATION_TRACKER.md`
- `docs/v11/DECISIONS.md`

Run the existing baseline verification suite before major refactoring. Document existing failures separately from regressions introduced by V11.

---

# 4. SOURCE AUDIT CONSOLIDATION

Reference four independent audits dated December 7, 2026.

Audit IDs are source-specific. Identical D-numbers do not identify identical defects.

## Audit A вЂ” Technical audit, 7.5/10

Audited commit: `b7fa6a7961f348eb18b2f39d932a77a88f514007`.

Reported 218 passing xUnit tests, 20 passing frontend tests, successful builds, and no detected vulnerable dependencies. PostgreSQL API suites, Docker, real Ollama, production load, and disaster recovery were not independently repeated.

Findings:

- A-D001: Incomplete real Ollama validation.
- A-D002: PostgreSQL/API verification incomplete.
- A-D003: Off-host backups not demonstrated.
- A-D004: CRM branch isolation gap.
- A-D005: GitHub Release missing.
- A-D006: LICENSE/root SECURITY.md issues.
- A-D007: Dependency update requirements.
- A-D008: Tajik linguistic QA incomplete.
- A-D009: Load testing incomplete.
- A-D010: Accounting/legal compliance unverified.
- A-D011: Production monitoring incomplete.
- A-D012: Transient HTTP 502 during UI audit.

## Audit B вЂ” Architecture and technical audit

Findings:

- B-D001: Large-table virtualization missing.
- B-D002: Transaction conflict/retry UX risk.
- B-D003: Automated off-site backup missing.
- B-D004: AI read-only boundary requires verification.
- B-D005: Database-level financial constraints require verification.
- B-D006: Password hashing configuration requires verification.

Additional recommendations: login rate limiting, pagination, BI optimization, staging, skeleton loading, reporting performance, external integrations, and monitoring.

## Audit C вЂ” Claude independent audit, 6.6/10

Audited commit: `c9fc7b75a4eff9c8380eab1b4be1dc6cb40f21b0`.

Reported 20 independently passing frontend tests. Backend, PostgreSQL, Docker, E2E, and load tests were blocked by environment restrictions.

Findings:

- C-D001: Backdated cash shifts alter historical balances.
- C-D002: Cash transfers bypass approval thresholds.
- C-D003: Four ERP roles cannot perform authorized actions through UI.
- C-D004: Incomplete order/shipment/delivery/return workflows.
- C-D005: Possible cross-tab refresh-token race.
- C-D006: Missing default authorization fallback policy.
- C-D007: Full cash ledger loaded during posting.
- C-D008: ASP.NET Core/EF Core dependency updates.
- C-D009: QuestPDF licensing requirements.
- C-D010: Integration API lacks dedicated service authentication.
- C-D011: Unlocalized backend errors.
- C-D012: Possible PCO/RCO numbering gaps.
- C-D013: Excessive AccessMiddleware database queries.
- C-D014: Development Compose and Forwarded Headers issues.
- C-D015: Repository organization, LICENSE, SECURITY.md, Dependabot.
- C-D016: Duplicate icon libraries and large bundles.
- C-D017: Missing server-side ERP pagination/filtering.
- C-D018: Inconsistent Ollama model configuration.
- C-D019: Backups stored on the same host.
- C-D020: Missing financial period closure.
- C-D021: Dense code and business logic inside endpoints.
- C-D022: Concurrent identical requests return conflict rather than existing result.

## Audit D вЂ” Cursor audit summary, 7.4/10

Reported commit: `b7fa6a7961f348eb18b2f39d932a77a88f514007`.

Available findings:

- D-D003: Unprotected main branch.
- D-D016: Unverified 3-2-1 backup strategy.
- D-D019: Educational accounting forms.
- D-D008: V8 specification conflicts with actual ERP scope.
- D-D005: Historical SEED stub in Git history.
- D-D020: Independent execution blocked.

Only the supplied summary is guaranteed available. Inspect the complete report if accessible; never fabricate missing findings.

## Audit processing rules

- Normalize all 46 reported findings.
- Deduplicate by root cause, not ID.
- Distinguish verified defects, suspected risks, missing features, verification gaps, and external blockers.
- Reproduce findings on the current codebase.
- Preserve evidence from different audited commits.
- Map source findings to F-001вЂ“F-040 and additional requirements.
- Add newly discovered defects.
- Assign priorities according to financial, security, operational, and usability impact.

---

# 5. NORMALIZED REQUIREMENT REGISTER

All 40 requirements must be addressed.

| ID | Requirement |
|---|---|
| F-001 | Prevent uncontrolled backdated cash shifts |
| F-002 | Enforce inter-cashbox transfer approvals |
| F-003 | Implement financial period closure |
| F-004 | Implement controlled period reopening and audit |
| F-005 | Validate PCO/RCO numbering |
| F-006 | Reconcile ledger, cashbook, balances, and closed shifts |
| F-007 | Validate accounting forms and legal compliance |
| F-008 | Enforce authentication by default |
| F-009 | Resolve refresh-token concurrency risks |
| F-010 | Verify rate limiting, CSRF, and password hashing |
| F-011 | Enforce AI read-only access |
| F-012 | Implement or verify CRM branch isolation |
| F-013 | Implement scoped integration authentication |
| F-014 | Scan secrets throughout Git history |
| F-015 | Audit and safely update dependencies |
| F-016 | Establish server-authoritative permissions |
| F-017 | Complete four ERP role workspaces |
| F-018 | Complete sales, shipment, delivery, and return workflows |
| F-019 | Complete warehouse documents and master data |
| F-020 | Implement server-side pagination, filtering, sorting |
| F-021 | Virtualize large lists where justified |
| F-022 | Complete nine role-specific dashboards |
| F-023 | Validate accessibility, responsiveness, browser UX |
| F-024 | Move complex endpoint logic into services |
| F-025 | Optimize ledger posting queries |
| F-026 | Optimize AccessMiddleware database access |
| F-027 | Improve concurrency, conflict handling, idempotency |
| F-028 | Optimize SQL, indexes, BI, and report generation |
| F-029 | Optimize frontend bundles and icon dependencies |
| F-030 | Implement 3-2-1 backup |
| F-031 | Verify disaster recovery and measure RPO/RTO |
| F-032 | Run complete backend, frontend, PostgreSQL, Docker, E2E suites |
| F-033 | Execute controlled load testing |
| F-034 | Implement monitoring, logs, tracing, alerting |
| F-035 | Protect main; implement CI gates, staging, rollback |
| F-036 | Align diploma specification and ERP scope |
| F-037 | Resolve licensing, SECURITY.md, Release, QuestPDF |
| F-038 | Complete RU/TG/EN localization QA |
| F-039 | Validate real Ollama and unify configuration |
| F-040 | Consolidate documentation and corporate content |

A requirement may be closed only with implementation evidence, proof that it was already satisfied, justified non-applicability, or a documented external/environment blocker.

---

# 6. IMPLEMENTATION DOMAINS вЂ” 25 WORKSTREAMS

## DOMAIN 01 вЂ” FINANCIAL CORE

**References:** F-001, F-002, F-005, F-006, F-027.

Preserve and complete:

- PCO/RKO;
- Cash shifts and opening balances;
- Cashbooks;
- Cash limits;
- Transfers;
- Reversals;
- Approvals;
- Discrepancies;
- Immutable postings;
- Financial reporting and reconciliation.

### Backdated shifts

Reproduce C-D001 on a disposable database:

1. Close two later shifts.
2. Attempt to open an earlier missing shift.
3. Attempt to post a financial document.
4. Compare historical balances, ClosingBalance, and cashbook.

Prevent unauthorized historical changes using domain rules, transaction-safe validation, and period controls.

Verify simultaneous shift opening, closing, and posting.

### Transfer approvals

Implement or complete:

- Draft в†’ approval в†’ posting;
- Configurable thresholds;
- Independent approval;
- Self-approval prohibition;
- Atomic debit/credit;
- Reversal;
- Audit history;
- Retry and duplicate protection.

Balances must remain unchanged until mandatory approvals are satisfied.

### Financial precision

Use decimal, PostgreSQL numeric, precise JSON representation, deterministic rounding, and TJS formatting.

Do not use binary floating-point arithmetic for authoritative monetary calculations.

Acceptance: no negative unauthorized balances, duplicate postings, inconsistent transfers, or discrepancies between historical cashbook and closed shifts.

---

## DOMAIN 02 вЂ” ACCOUNTING CONTROL & FINANCIAL PERIODS

**References:** F-003вЂ“F-007.

Implement:

- Daily, monthly, and configurable period closure;
- Organization/branch scope;
- Server-side enforcement across relevant financial, banking, and warehouse operations;
- Authorized reopening;
- Mandatory reopening reason;
- Independent approval where required;
- Complete audit trail.

Prevent concurrent operations from bypassing period closure.

Validate document numbering for PCO, RKO, transfers, orders, warehouse documents, and invoices.

Do not renumber historical posted documents automatically.

### Accounting forms

Validate:

- PCO/RKO;
- Cashbook;
- Reversal documents;
- Reconciliation statements;
- Shift reports;
- Amount in words;
- Signatures;
- Dates and organization details;
- A4/multipage rendering;
- RU/TG typography.

Consult applicable official Tajik accounting requirements. Preserve educational labeling until professional accounting/legal validation is obtained.

Do not claim regulatory compliance without evidence.

---

## DOMAIN 03 вЂ” BANKING, TREASURY & FINANCE

Complete:

- Bank accounts and transactions;
- CSV/XLSX statement import;
- Bank reconciliation;
- Payment matching;
- Receivables/payables;
- Partial settlement;
- Overpayment control;
- Refunds;
- Payment requests;
- Approval workflows;
- Treasury;
- Budgets;
- Financial planning;
- Payment calendar;
- Cash-flow forecasting;
- Overdue debt monitoring.

Reports:

- Cash Flow;
- Aging Report;
- Budget vs Actual;
- Payment Calendar;
- Counterparty/branch debt;
- Liquidity projections;
- Budget deviations.

Define each metric and validate it against reference datasets.

Do not confuse revenue, profit, cash receipts, receivables, or cash balances.

Do not claim complete double-entry or statutory accounting unless actually implemented and validated.

---

## DOMAIN 04 вЂ” WAREHOUSE MANAGEMENT SYSTEM

**References:** F-019, F-027, F-028.

Complete UI/API for:

- Warehouses, zones, bins;
- Products, categories, brands, manufacturers;
- Units and packaging;
- Lots and applicable serial numbers;
- Receiving;
- Transfers;
- Write-offs;
- Inventory counts;
- Adjustments;
- Reservations and releases;
- Shipments;
- Returns;
- Stock reversals;
- Movement history;
- FIFO/FEFO;
- Expiry and shortage alerts;
- Minimum stock;
- Storage requirements.

Use verified product specifications for storage and temperature requirements.

### Barcode/QR

Implement:

- Unique barcode identifiers;
- Product/lot lookup;
- USB/Bluetooth keyboard-emulating scanners;
- Mobile scanning where supported;
- Labels;
- Internal document QR codes;
- Duplicate validation.

Verify stock/reservation consistency, FEFO selection, concurrent allocation, reversals, and unauthorized negative-stock prevention.

---

## DOMAIN 05 вЂ” PROCUREMENT & SALES

**References:** F-017, F-018, F-019.

Procurement:

- Suppliers;
- Purchase requests;
- Purchase orders;
- Approvals;
- Purchase prices;
- Expected receipts;
- Partial receiving;
- Cancellation;
- Supplier returns;
- Payables;
- Procurement analytics.

Sales:

- Customer orders;
- Price lists;
- Discounts;
- Credit limits;
- Debt checks;
- Reservations;
- Confirmation;
- Shipment;
- Delivery;
- Partial/full payments;
- Returns;
- Cancellation;
- Closing;
- Status history.

Use explicit state transitions, authorization, validation, transaction boundaries, audit, and regression tests.

Mandatory browser workflow:

Customer в†’ Order в†’ Credit Check в†’ Reservation в†’ Shipment в†’ Delivery в†’ Receivable в†’ Payment в†’ Cash Document в†’ Reconciliation в†’ Analytics.

Mandatory reverse workflow:

Customer Return в†’ Stock Return в†’ Debt Adjustment or Authorized Refund в†’ Reconciliation.

No API-only completion for mandatory role workflows.

---

## DOMAIN 06 вЂ” DISTRIBUTION, LOGISTICS & FLEET

Implement or complete:

- Pre-selling;
- Sales territories;
- Sales representatives;
- Routes and delivery trips;
- Delivery requests;
- Driver/vehicle assignments;
- Vehicle loading;
- Shipment confirmation;
- Full/partial delivery;
- Failed deliveries;
- Returns;
- Fuel and vehicle expenses;
- Fleet maintenance;
- Vehicle history;
- Configurable delivery SLA, including 24-hour delivery;
- Delay alerts;
- Logistics KPIs.

Add practical route optimization using available addresses, time constraints, priorities, and vehicle capacity.

Do not claim optimal routing without measurable validation.

GPS integration requires a provider adapter, documented contracts, privacy controls, and live verification.

Without a provider, retain a functional manual workflow and mark live integration BLOCKED_EXTERNAL.

---

## DOMAIN 07 вЂ” CRM & CUSTOMER MANAGEMENT

**References:** F-012.

Complete:

- Customer/supplier profiles;
- Contacts;
- Interaction history;
- Orders and debt;
- Notes, tasks, reminders;
- Responsible employees;
- Interaction statuses;
- Customer segments;
- Territories;
- Branches;
- Filtering;
- Activity analytics;
- Overdue-debt alerts.

Segments: wholesale, retail, supermarkets, HoReCa, configurable categories.

### Branch isolation

Determine whether counterparties are global, branch-specific, or shared across multiple branches.

Do not blindly require a single BranchId if the business model permits shared counterparties.

Implement server-side scoping for reads, writes, search, export, BI, and AI.

Verify positive/negative cross-branch access tests.

---

## DOMAIN 08 вЂ” MARKETING & COMMERCIAL ANALYTICS

Complete:

- Marketing campaigns;
- Promotions;
- Events;
- Budgets and expenses;
- Expense approvals;
- Product/segment/branch associations;
- Discount and loyalty programs;
- Trade equipment;
- Equipment issuance, returns, maintenance.

Analytics:

- Campaign costs;
- Budget utilization;
- Sales during campaigns;
- Sales changes;
- Discount impact;
- ROI and margin when sufficient data exists;
- Period comparisons.

Do not claim causal campaign effectiveness solely from sales correlation.

---

## DOMAIN 09 вЂ” CLEAN ARCHITECTURE & MODULAR MONOLITH

**References:** F-024.

Preserve:

- C#;
- ASP.NET Core;
- Supported .NET 10 LTS baseline;
- EF Core;
- PostgreSQL;
- React/Vite;
- Docker;
- GitHub Actions.

Maintain a modular monolith.

Responsibilities:

- Domain: entities and invariants.
- Application: use cases, policies, contracts.
- Infrastructure: EF Core and external adapters.
- API: transport, authorization, composition.
- Migrator: controlled schema updates.

Establish logical boundaries for Finance, Cash, Banking, Treasury, Receivables, Payables, Approvals, Procurement, Warehouse, Inventory, Sales, Distribution, Logistics, Fleet, CRM, Marketing, BI, AI, Notifications, Reports, Integration, Security, Audit, Backup, Administration.

Inventory and preserve all 32 existing modules.

Apply SOLID, DRY, KISS, YAGNI, dependency injection, separation of concerns, architectural tests, ADRs, and consistent naming.

Extract complex business logic from Minimal API endpoints into testable application services or vertical slices.

Avoid unnecessary microservices, Kubernetes, Event Sourcing, distributed transactions, and wholesale rewrites.

Consider CQRS, read replicas, or materialized views only when measured reporting requirements justify them.

---

## DOMAIN 10 вЂ” BACKEND & API ENGINEERING

**References:** F-024, F-027.

Implement consistent:

- ProblemDetails;
- Stable business error codes;
- Localized messages;
- DTO validation;
- Async/CancellationToken;
- OpenAPI and API versioning;
- Mass-assignment protection;
- Request/response limits;
- Server-side filtering, sorting, pagination;
- Secure exports;
- Structured logs;
- Request/Correlation IDs;
- Idempotent write operations.

### Concurrency

Handle PostgreSQL 40001, 40P01, uniqueness conflicts, optimistic concurrency, and RequestKey reuse.

Retry only classified transient failures, using bounded exponential backoff with jitter and verified idempotency.

Never automatically retry every HTTP 409.

For identical RequestKey and payload, return the existing successful result when contractually appropriate. Reject differing payloads.

### Transactional Outbox

Preserve existing integration outbox.

Verify atomic event creation, committed ordering, cursor continuity, duplicate handling, recovery, audit, source-document association, and reversal events.

Avoid redundant outbox implementations.

---

## DOMAIN 11 вЂ” POSTGRESQL ENGINEERING

**References:** F-006, F-025, F-026, F-028.

Audit:

- Schema normalization;
- PK/FK/unique/CHECK constraints;
- Money/quantity types;
- Transaction isolation;
- Locking;
- Concurrency;
- Indexes;
- Cascade behavior;
- Connection pooling;
- UTC timestamps;
- Asia/Dushanbe business dates;
- Audit triggers;
- Migrator/runtime roles;
- Migration integrity.

Do not use ordinary CHECK constraints for unsupported cross-row invariants. Apply appropriate transactional constraints, locks, and triggers.

### Ledger optimization

Inspect LedgerService and TransferService.

If posting loads the entire ledger:

- Benchmark time, allocations, and queries;
- Evaluate indexed SQL, window functions, historical aggregates, or checkpoint balances;
- Preserve historical reconciliation;
- Verify all financial invariants before and after optimization.

### Middleware optimization

Measure AccessMiddleware queries.

Reduce unnecessary reads without weakening immediate session revocation, role changes, account deactivation, or branch restrictions.

### Performance analysis

Use EXPLAIN, EXPLAIN ANALYZE on test data, pg_stat_statements, pgBadger where appropriate, index statistics, N+1 analysis, lock monitoring, and slow-query analysis.

Benchmark synthetic datasets:

10k, 50k, 100k, and 1M operations.

Validate:

- Clean database migration;
- V10.1.2 в†’ V11 upgrade;
- Supported historical upgrade paths;
- Preserved balances, relationships, audit, and recoverability.

Never delete historical migrations for cosmetic cleanup.

---

## DOMAIN 12 вЂ” ENTERPRISE CYBERSECURITY

**References:** F-008вЂ“F-015.

Use applicable OWASP ASVS Level 2, OWASP Top 10, and API Security Top 10 controls.

Verify:

- Authentication and authorization;
- JWT and refresh rotation;
- Replay detection;
- TOTP/2FA and recovery codes;
- Password recovery;
- Password hashing;
- Brute-force protection;
- Rate limiting;
- CSRF;
- SQLi;
- XSS;
- SSRF;
- IDOR/BOLA/BFLA;
- Mass assignment;
- Path traversal;
- Open redirects;
- File uploads;
- CORS;
- CSP;
- Cookie security;
- HTTPS/HSTS;
- Secrets;
- Logs;
- Docker;
- Dependencies;
- Administrative routes;
- Backup/Restore API;
- Integration API;
- AI API;
- Swagger exposure.

### Default authorization

Implement or verify authenticated-by-default FallbackPolicy.

Explicitly allow only necessary anonymous endpoints.

Enumerate endpoints and test unauthorized requests.

### Refresh-token concurrency

Reproduce cross-tab races.

Consider navigator.locks, BroadcastChannel, and secure coordination.

Do not weaken replay detection through unsafe grace periods.

### Password hashing

Verify actual algorithm, iterations, salt, and migration strategy.

One audit reports PBKDF2-SHA512 with 600,000 iterations. Verify before changing existing security mechanisms.

### Git history and SEED

Run Gitleaks against current files and full history.

Classify SEED findings as synthetic, test-only, expired, active secrets, or confidential data.

Rotate/revoke genuine exposed secrets through authorized mechanisms. Never print values.

Do not rewrite history without owner approval.

---

## DOMAIN 13 вЂ” RBAC & PERMISSIONS

**References:** F-012, F-016, F-017.

Preserve nine roles:

1. admin;
2. accountant;
3. cashier;
4. manager;
5. auditor;
6. storekeeper;
7. sales_rep;
8. logistician;
9. marketer.

Create server-authoritative permissions, exposed through a protected contract such as `/api/auth/me`.

Define module, action, endpoint, branch, warehouse, cashbox, approval, export, analytics, and AI permissions.

Frontend must consume server-defined permissions. UI hiding is not authorization.

Complete authorized actions for storekeeper, sales_rep, logistician, and marketer.

Do not grant financial posting rights merely to enable ERP workflows.

Test:

- All nine roles;
- Positive/negative permissions;
- Multiple-role combinations;
- Cross-branch access;
- Revoked sessions;
- Changed roles;
- Deactivated users;
- Separation of financial duties;
- Self-approval prohibition.

---

## DOMAIN 14 вЂ” AUDIT TRAIL & INTERNAL CONTROL

Preserve immutable financial records and audit history.

Audit:

- Authentication;
- Password/2FA/session changes;
- Document creation and draft edits;
- Posting/reversal;
- Approvals/rejections;
- Period closure/reopening;
- Permission changes;
- Exports;
- Integration events;
- Backup/restore;
- Administrative operations.

Record actor, action, entity, ID, timestamp, scope, result, correlation ID, and required reason.

Exclude credentials and sensitive tokens.

Verify database triggers and restricted runtime privileges.

Establish justified retention and archival policies without destroying mandatory records.

---

## DOMAIN 15 вЂ” PREMIUM UI/UX & DESIGN SYSTEM

**References:** F-020, F-021, F-023, F-029.

Preserve React and FAIZA branding.

**Premium Navy & Royal Blue вЂ” Enterprise Edition**

Reference tokens:

- Navy #102449;
- Royal Blue #2457D6;
- Dark #0F172A;
- Light #F1F5F9.

Create consistent, accessible:

- Typography, spacing, grids, colors;
- Buttons, inputs, selects, dialogs;
- Cards, tables, charts;
- Navigation, breadcrumbs;
- Filters, date pickers, pagination;
- Status badges, alerts, toast, tooltip;
- Skeleton, loading, empty/error states;
- Light/dark/system themes;
- Appropriate motion and transitions.

Improve login, recovery, 2FA, branding, responsive layout, and errors.

Remove unnecessary login scrolling without preventing accessibility-related scrolling.

### Responsive validation

Test widths:

320, 360, 390, 414, 480, 768, 1024, 1280, 1440, 1920 px.

Validate menus, forms, dialogs, dashboards, tables, charts, profile, login, and printing.

Allow controlled table scrolling; prevent unintended page overflow.

### Accessibility

Target applicable WCAG 2.2 AA:

Contrast, keyboard navigation, focus, accessible labels, dialog focus management, screen readers, text scaling, reduced motion, error clarity, accessible tables/charts.

### TypeScript

Migrate incrementally:

API contracts в†’ DTOs в†’ authentication state в†’ financial models в†’ utilities в†’ complex ERP components.

Do not rewrite the entire frontend simultaneously.

### Performance

Use lazy loading, code splitting, optimized images, request cancellation, appropriate caching, server-side pagination/filtering/sorting, and justified virtualization.

Consolidate redundant icon dependencies where beneficial.

Measure bundle size and runtime performance before/after.

---

## DOMAIN 16 вЂ” NINE ROLE WORKSPACES

**References:** F-017, F-022.

Provide dedicated dashboards:

| Role | Primary workspace |
|---|---|
| Admin | Users, roles, security, sessions, system health, backup |
| Accountant | Documents, approvals, reconciliation, debt, periods, reports |
| Cashier | Current shift, balance, PCO/RKO, transfers, printing, closing |
| Manager | KPIs, approvals, sales, branches, debt, plan-fact, AI insights |
| Auditor | Audit history, violations, controls, authorized reports |
| Storekeeper | Stock, receiving, FEFO, reservations, shipping, inventory |
| Sales representative | Customers, routes, orders, prices, debt, mobile work |
| Logistician | Trips, drivers, vehicles, delivery, expenses, SLA |
| Marketer | Campaigns, budgets, promotions, equipment, analytics |

Provide role-specific actions, notifications, reports, and permissions.

Personal profile:

Avatar, name, position, authorized contacts, branch, theme, language, password, 2FA, active sessions, notification settings.

Prevent privilege escalation through profile updates.

Keep cashier UX operationally simple.

---

## DOMAIN 17 вЂ” CORPORATE CONTENT & BRANDING

**References:** F-040.

Improve corporate pages:

- Company history;
- Mission and values;
- Products and brands;
- Warehouses;
- Distribution and logistics;
- Geographic coverage;
- Partners;
- Customer segments;
- Contacts;
- Verified statistics.

Use official sources and the supplied 2022 company presentation when available.

Record source, date, and applicable reporting period.

Do not present historical statistics as current.

Do not invent company assets, staff, revenue, customers, addresses, or fleet size.

Use licensed/authorized images; label illustrative content.

Optimize images using appropriate WebP/AVIF, responsive dimensions, lazy loading, alt text, correct proportions, and deduplication.

Do not overload operational pages with corporate decoration.

Never claim FAIZA commissioned or deployed the application without evidence.

---

## DOMAIN 18 вЂ” BUSINESS INTELLIGENCE & REPORTING

**References:** F-028.

Build validated analytics from authorized PostgreSQL data.

### Financial BI

Balances, receipts, expenses, cash flow, discrepancies, receivables/payables, aging, overdue debt, budgets, plan-fact, branch comparisons.

### Sales BI

Sales trends, order volumes, average order value, returns, discounts, segments, products, branches, representatives.

### Warehouse BI

Stock, reservations, shortages, turnover, expiry, losses, write-offs, storage efficiency, ABC/XYZ where sufficient history exists.

### Logistics BI

Delivery volumes, on-time rate, delays, delivery costs, fleet utilization, routes, returns.

### Marketing BI

Campaign costs, budget utilization, sales trends, segment changes, discount impact, ROI/margin when supported.

### Visualization

Use suitable line, area, bar, stacked bar, donut/pie, waterfall, heatmap, KPI, trend, and comparison views.

Support periods, comparisons, branches, warehouses, customers, categories, tooltips, saved views, drill-down, document links, export, and a constrained report builder.

No arbitrary user-provided SQL.

Define and test every financial/business KPI against reference data.

No random or fabricated production metrics.

Use meaningful empty states.

---

## DOMAIN 19 вЂ” LOCAL AI & SMART AUTOMATION

**References:** F-011, F-039.

Preserve Ollama integration and existing safe assistant tools.

Assistant capabilities:

- Explain reports;
- Summarize authorized data;
- Identify anomalies;
- Explain deviations;
- Answer document-related questions;
- Explain debt, sales, stock, and delivery trends;
- Provide fact-grounded recommendations.

Use deterministic code/SQL for:

- Duplicate detection;
- Unusual amounts;
- Overdue debt;
- Expiry/shortage alerts;
- Statistical anomalies;
- Demand forecasts;
- Stock forecasts;
- Cash-flow forecasts;
- PostgreSQL full-text search.

Consider IQR, z-score, moving averages, and Holt-Winters only with sufficient data.

Backtest forecasts against simple baselines.

### AI security

Enforce:

- Read-only tools and DTOs;
- RBAC and branch isolation;
- Minimum necessary data;
- Prompt-injection resistance;
- Timeouts and resource limits;
- Fact validation;
- Safe fallback when Ollama is unavailable.

Prohibit arbitrary SQL, financial posting, balance changes, approvals, permission changes, deletion, or unauthorized external transmission.

### Configuration

Unify `.env.example`, Compose, appsettings, and documentation.

Provide profiles:

- Low Memory: 8 GB RAM;
- Standard: 16 GB;
- Advanced: larger infrastructure.

Select models after actual compatibility, memory, and quality checks.

Run at least 15 reference scenarios covering financial accuracy, access control, adversarial inputs, missing data, failures, and fallback.

Report real-model and stub tests separately.

---

## DOMAIN 20 вЂ” ENTERPRISE INTEGRATIONS & MOBILE

**References:** F-013, F-018, F-019.

Use versioned contracts, scoped service accounts, credential rotation, idempotency, audit logs, timeouts, bounded retries, monitoring, signature validation, and safe secret storage.

Implement circuit breakers where justified.

### Integration requirements

| Integration | Required capability |
|---|---|
| 1C | Master data, financial documents, debt, reconciliation, conflict logs |
| XLSX | Validated import/export, templates, preview, row errors |
| CSV | UTF-8, escaping, delimiters, safe import/export |
| Telegram | Approval, shift, debt, stock, delivery, system notifications |
| SMTP | Password recovery, templates, queued delivery, retry |
| SMS | Provider abstraction, authorized critical notifications |
| Banking API | Statement retrieval, matching, duplicate protection |
| GPS | Authorized fleet tracking and provider adapter |
| Barcode | Product/lot lookup, scanners, labels |
| QR | Internal document identification |
| POS | Authorized compatible equipment integration |
| Printers | Document/label printing and compatibility testing |
| E-signature/EDO | Document identity, hash, signing/verification status, audit |
| Power BI | Restricted analytics views/export/read-only API |
| Webhooks | Signed events, subscriptions, event IDs, retry, delivery log |
| Object Storage | Encrypted off-host backups and retention |
| PWA | Installable responsive mobile workspace |
| Offline Sync | Authorized draft queue and conflict handling |
| Integration API | Scoped service authentication, versioned contracts, outbox |
| External CRM/Google Sheets | Optional; justified interoperability only |

### Import safety

Apply schema validation, duplicate detection, file-size limits, formula-injection protection, preview, confirmation, and normal business rules.

### External integration safety

Do not fabricate bank, GPS, 1C, SMS, EDO, or equipment compatibility.

Implement functional adapters and contract tests where external configuration is missing.

Use BLOCKED_EXTERNAL for unavailable credentials, contracts, hardware, or providers.

Do not disclose confidential financial data through Telegram or external BI.

Require protected application confirmation for sensitive approvals.

Do not replace secure 2FA with SMS without risk analysis.

Protect webhook destinations against SSRF.

Do not describe internal approval as a legally qualified electronic signature.

### PWA/offline

Implement manifest, service worker, installability, controlled caching, update handling, connectivity indicators, and mobile navigation.

Offline queue must use RequestKey, versioning, conflict detection, retries, server confirmation, sensitive-data cleanup, and pending-sync indicators.

Allow only authorized offline drafts/orders.

Final financial posting and authoritative stock/balance changes require online server-side transactional validation.

Integration statuses:

IMPLEMENTED, CONTRACT_TESTED, LIVE_VERIFIED, BLOCKED_EXTERNAL, OPTIONAL_DISABLED, NOT_APPLICABLE.

---

## DOMAIN 21 вЂ” PROFESSIONAL QUALITY CONTROL

Integrate or configure all applicable tools:

| Tool | Purpose | Official resource |
|---|---|---|
| SonarQube | Bugs, complexity, duplication, maintainability, coverage, Quality Gate | https://www.sonarsource.com/ |
| CodeQL | C#/JS/TS static security analysis | https://codeql.github.com/ |
| ZAP | Authorized dynamic security testing | https://www.zaproxy.org/ |
| Gitleaks | Current/history secret scanning | https://gitleaks.io/ |
| Trivy | Container, dependency, filesystem, config, SBOM scanning | https://trivy.dev/ |
| Dependabot | NuGet, npm, Actions, Docker updates | https://github.com/dependabot |
| xUnit | Backend unit tests | https://xunit.net/ |
| Testcontainers | Real PostgreSQL integration tests | https://dotnet.testcontainers.org/ |
| Stryker.NET | Mutation testing | https://stryker-mutator.io/ |
| Playwright | Browser/E2E testing | https://playwright.dev/ |
| axe-core | Automated accessibility | https://github.com/dequelabs/axe-core |
| Lighthouse | Frontend performance/accessibility | https://developer.chrome.com/docs/lighthouse/ |
| k6 | Load testing | https://grafana.com/docs/k6/latest/ |
| pgBadger | PostgreSQL log analysis | https://pgbadger.darold.net/ |
| pgBackRest | Backup/WAL/PITR when justified | https://pgbackrest.org/ |
| OpenTelemetry | Metrics, tracing, logs | https://opentelemetry.io/ |
| Prometheus | Metrics collection | https://prometheus.io/ |
| Grafana | Monitoring dashboards | https://grafana.com/ |
| OWASP ASVS | Security verification standard | https://owasp.org/projects/asvs/ |

Additional tools as appropriate:

dotnet format, Roslyn Analyzers, ESLint, Prettier, Coverlet, ReportGenerator, architecture tests, existing Node test runner or Vitest, OpenAPI validation, SBOM generation.

Verify current official documentation, licensing, compatibility, and installation requirements.

Use existing equivalent tools where sufficient.

Do not run all resource-intensive services simultaneously on an 8 GB laptop. Prefer sequential execution or CI.

ZAP active scans and load tests must target authorized isolated environments only.

Unavailable tools remain documented blockers; configuration alone is not verification.

---

## DOMAIN 22 вЂ” COMPLETE TESTING & QA

**References:** F-023, F-027, F-032, F-033.

### Unit tests

Cover money, rounding, shifts, balances, postings, reversals, periods, approvals, debt, stock, FEFO, prices, credit limits, logistics states, permissions, and BI formulas.

### PostgreSQL integration tests

Cover migrations, constraints, transactions, locks, concurrent operations, idempotency, audit triggers, branch isolation, outbox, and restore.

### API tests

Cover valid/invalid requests, authentication, authorization, foreign IDs, overflow, duplicates, concurrency, pagination, filters, request limits, and export.

### Frontend tests

Cover components, forms, validation, permissions, routing, theme, localization, loading/error states, tables, and exact financial display.

Do not limit tests to branding, menus, and translations.

### Mandatory E2E

Test all nine roles.

Include:

- Full cashier workday;
- PCO/RKO;
- Expense/transfer approval;
- Reversal;
- Shift closure;
- Period closure;
- Rejected historical posting;
- Order/reservation/shipment/delivery/return;
- Receiving and inventory;
- Debt settlement;
- CRM and marketing;
- BI and export;
- Profile;
- 2FA and recovery;
- Session revocation;
- Cross-tab refresh;
- Cross-branch denial.

### Regression protocol

For every verified defect:

Reproduce в†’ add failing regression test where feasible в†’ fix root cause в†’ rerun regression в†’ verify related workflows в†’ preserve evidence.

### Mutation testing

Apply Stryker.NET to financial invariants and approval rules.

Analyze surviving mutants; improve meaningful coverage.

### Load testing

Use synthetic data and isolated infrastructure.

Test 10, 25, 50, 100, 250, 500, and up to 1,000 concurrent users where infrastructure permits.

Measure throughput, average latency, p95/p99, error rate, CPU, RAM, DB connections, deadlocks, serialization conflicts, and slow queries.

Preliminary targets on a documented representative environment:

- Read API p95 в‰¤ 500 ms;
- Critical financial write p95 в‰¤ 1 second under agreed load;
- No unexpected HTTP 5xx;
- Zero financial invariant violations;
- Zero double postings or stock allocations;
- Predictable conflict handling.

Record hardware, dataset, workload, test duration, baseline, and results.

Do not claim capacity for untested workloads.

---

## DOMAIN 23 вЂ” DEVSECOPS, BACKUP & DISASTER RECOVERY

**References:** F-030вЂ“F-035.

### Docker

Validate:

- Multi-stage builds;
- Development/production separation;
- Health, readiness, liveness;
- Startup dependencies;
- Resource limits;
- Internal networks;
- Persistent volumes;
- Non-root execution where compatible;
- Safe images;
- Dedicated migration service;
- Reverse proxy;
- HTTPS;
- Forwarded Headers;
- Graceful shutdown.

Investigate transient HTTP 502 and startup races.

Never use Development Compose as production deployment.

### GitHub Actions

Preserve existing Verify workflow.

Required stages:

Restore, build, format, lint, unit, PostgreSQL integration, EF migration validation, API, frontend tests/build, dependency audit, CodeQL, Gitleaks, Trivy, Playwright, accessibility, Docker smoke, restore verification, Quality Gate.

Heavy load/mutation/security suites may use separate workflows but remain part of acceptance.

Use least-privilege permissions, trusted Actions versions, safe secrets, and reproducible builds.

Review lockfiles, image pinning, and dependency integrity.

### Staging and deployment

Prepare isolated database, secrets, synthetic data, production-like configuration, HTTPS, deployment checks, and rollback.

Publish container images only after applicable checks.

Implement rollback without destroying newly recorded financial data.

### Monitoring

Configure OpenTelemetry, Prometheus, Grafana, structured logs, and correlation IDs.

Dashboards:

API health, PostgreSQL, errors, queues, integrations, AI, backups, disk usage.

Alert on downtime, error spikes, database failures, missing backups, financial invariant violations, integration failures, and storage exhaustion.

Restrict monitoring endpoints.

### 3-2-1 backup

Maintain:

- Three copies including primary data;
- Two independent storage media/environments;
- One off-host copy.

Implement scheduling, encryption, checksums, independent credentials, key management, retention, backup logs, verification, failure alerts, and protected external storage.

Consider immutable storage.

Do not store the only encryption key alongside backups.

Preserve working pg_dump mechanisms unless a verified replacement is justified.

### Restore acceptance

Restore into an isolated database and independent host/environment.

Verify documents, balances, relationships, users, RBAC, audit, migrations, cryptographic keys, and application operation.

Pilot objectives:

- RPO в‰¤ 24 hours;
- RTO в‰¤ 2 hours.

Measure actual recovery. Agree separate production objectives with the owner.

### Disaster recovery

Document and test applicable scenarios:

PostgreSQL failure, corruption, disk/host loss, container loss, failed upgrade, secret exposure, external service failure, Ollama outage, integration disruption.

Prepare Incident Response and Operations Runbooks.

Consider HA, replication, pgBackRest, WAL archiving, and PITR according to verified operational requirements.

---

## DOMAIN 24 вЂ” DOCUMENTATION, REPOSITORY CLEANUP & LOCALIZATION

**References:** F-036вЂ“F-040.

Create one authoritative V11 specification.

Inventory all historical documentation, reports, screenshots, configs, images, dependencies, and references.

Before cleanup:

1. Identify unique requirements and evidence.
2. Consolidate current requirements into V11.
3. Check source/runtime/CI/test/document references.
4. Preserve tracked history and archive untracked historical material.
5. Remove only verified obsolete duplicates.
6. Validate all references and rerun affected tests.

Remove obsolete version folders from the active documentation tree only after safe consolidation.

Never remove migrations, working functionality, data, tests, historical tags, necessary audit records, or backups.

Preserve historical CHANGELOG entries.

Do not restructure working directories merely for cosmetic consistency.

### Target documentation

Use `docs/v11/` for:

```text
MASTER_PROMPT_V11.md
MASTER_TECHNICAL_SPECIFICATION.md
BASELINE_REPORT.md
AUDIT_CONSOLIDATION.md
DEFECT_REGISTER.md
IMPLEMENTATION_TRACKER.md
REQUIREMENTS_MATRIX.md
MODULE_MATRIX.md
RBAC_MATRIX.md
ARCHITECTURE.md
DATABASE.md
API_DOCUMENTATION.md
SECURITY_AUDIT.md
INTEGRATION_GUIDE.md
INTEGRATION_MATRIX.md
AI_GUIDE.md
UI_UX_GUIDE.md
PERFORMANCE_REPORT.md
TEST_RESULTS.md
BACKUP_RECOVERY.md
DEPLOYMENT_GUIDE.md
OPERATIONS_RUNBOOK.md
INCIDENT_RESPONSE.md
FINAL_READINESS_REPORT.md
DIPLOMA_GUIDE.md
USER_MANUAL.md
ADMIN_MANUAL.md
DECISIONS.md
NOT_IMPLEMENTED.md
RELEASE_NOTES.md
```

Maintain root README.md, CHANGELOG.md, CLAUDE.md, SECURITY.md, and applicable LICENSE.

One canonical requirement source: MASTER_TECHNICAL_SPECIFICATION.md.

Other documents reference requirement IDs rather than duplicating requirements.

### Licensing

Audit own code, NuGet, npm, Docker, QuestPDF, images, fonts, and external materials.

Do not choose the repository license without owner authorization.

Verify QuestPDF terms for educational and commercial use.

### Localization

Complete RU/TG/EN menus, forms, statuses, errors, PDF, dates, currency, notifications, and help text.

Verify Tajik characters: Т’, Уў, Тљ, У®, ТІ, Т¶.

Do not claim professional linguistic validation without native-speaker review.

---

## DOMAIN 25 вЂ” FINAL ACCEPTANCE, GITHUB & RELEASE

**References:** F-015, F-032, F-035, F-037.

### Dependency strategy

Audit supported versions and advisories for:

.NET SDK, ASP.NET Core, EF Core, Npgsql, IdentityModel, JWT Bearer, QuestPDF, xUnit, Test SDK, React, React DOM, Vite, Recharts, icon libraries, npm/NuGet packages, Docker images, GitHub Actions.

Use official sources.

Prioritize verified security patches and compatible updates.

Do not blindly upgrade major versions or abandon supported LTS.

Run regressions after meaningful dependency changes.

### Versioning

Synchronize V11.0.0 across actual version sources:

.NET metadata, Directory.Build.props, package files, relevant lockfiles, Docker tags, API metadata, UI About, README, CHANGELOG, CLAUDE.md, documentation.

Preserve historical version entries.

### Final verification

Adapt commands to actual solution and scripts:

```bash
dotnet restore
dotnet build --configuration Release
dotnet test --configuration Release
dotnet list backend/FaizaDistribution.sln package --vulnerable --include-transitive
npm --prefix frontend ci
npm --prefix frontend test
npm --prefix frontend run build
npm --prefix frontend audit
npm run verify
```

Run existing and new suites as applicable:

- tests/run-all.mjs;
- tests/e2e/workday.mjs;
- tests/ledger-integrity.mjs;
- Security;
- Catalog;
- v101.mjs;
- v1012.mjs;
- verify-backup;
- ui-audit;
- V11 regression suites.

Do not delete historical regression coverage.

### Git workflow

- Inspect diff/status.
- Verify secrets, migrations, lockfiles, documentation.
- Create logical incremental commits.
- Push feature branch.
- Open PR to main when authorized.
- Require successful checks and review.
- Merge only through permitted workflow.
- Configure protected main and required checks when authorized.
- Never bypass branch protection.

Commit examples:

```text
fix(finance): protect closed periods and cash shifts
feat(finance): enforce transfer approvals
fix(security): enforce authorization boundaries
feat(erp): complete distribution workflows
feat(ui): complete role-specific workspaces
feat(analytics): validate BI metrics
feat(ai): secure and validate local assistant
feat(integration): extend enterprise adapters
perf(database): optimize ledger queries
test(v11): add acceptance and regression suites
ci: configure professional quality gates
docs(v11): consolidate specifications
```

### Release

After mandatory technical acceptance:

- Verify final main SHA and CI result.
- Create `v11.0.0` tag.
- Publish GitHub Release.
- Include release notes, installation guide, sanitized test evidence, applicable SBOM/checksums, infrastructure requirements, integration statuses, limitations, and readiness classification.

Do not publish a misleading FINAL release.

If mandatory technical gates fail, use a draft release with documented blockers.

If technical release criteria pass but external contracts, regulatory approval, or production infrastructure are missing, state the limitations and do not claim Production Ready.

---

# 7. AUDIT CONFLICT RESOLUTION

Do not implement contradictory recommendations blindly.

| Conflict | Required resolution |
|---|---|
| Password hashing allegedly undefined vs PBKDF2-SHA512 600k | Inspect actual implementation before changing |
| Missing CHECK constraints vs 99 existing checks | Verify specific invariants, not count |
| AI write-access risk vs existing read-only tools | Inspect actual tools, DTOs, queries, permissions |
| JWT header protection vs refresh cookies | Test cookie-authenticated endpoints for CSRF |
| Virtualization missing vs existing pagination | Benchmark before adding virtualization |
| Automatic HTTP 409 retry | Retry only safe transient conflicts |
| High UI score vs no live browser verification | Execute real browser scenarios |
| Serializable transactions vs historical balance defect | Test business invariants independently |
| Git tags vs GitHub Releases | Verify separately |
| Different audited commits | Reproduce on current baseline; verify final release SHA |

Retain verified existing mechanisms.

Document rejected recommendations with technical evidence.

---

# 8. QUALITY GATES & ACCEPTANCE CRITERIA

| Gate | Requirement |
|---|---|
| P0 | Zero open verified critical defects |
| P1 | Zero open release-blocking defects |
| Financial integrity | Zero invariant violations |
| Backend/frontend | Successful builds |
| Regression tests | 100% mandatory tests passing |
| Nine roles | All mandatory workflows passing |
| 32 modules | Complete inventory and verification matrix |
| Security | Zero unresolved verified blocking Critical/High findings |
| SonarQube | Quality Gate PASS |
| Critical financial coverage | Target в‰Ґ 90% line coverage |
| Branch coverage | Measured and documented |
| Mutation testing | Surviving mutants investigated |
| New-code duplication | Target в‰¤ 3% |
| EF migrations | Clean/upgrade verification PASS |
| PostgreSQL/API | PASS |
| Docker smoke | PASS |
| Playwright E2E | PASS |
| RBAC | Positive/negative tests PASS |
| Accessibility | No open blocking applicable violations |
| Performance | Agreed benchmark thresholds met |
| Backup | Verified independent restore |
| RPO/RTO | Measured against agreed objectives |
| BI | Reference-data reconciliation PASS |
| AI | Real model verified or explicit blocker |
| Integrations | Implemented/contract-tested/live-verified as applicable |
| Localization | Core scenarios verified |
| Documentation | Matches final code |
| GitHub Actions | PASS on release SHA |
| Release | Published only after mandatory technical gates |

Coverage and performance figures are engineering targets, not evidence until measured.

No tool result alone proves absolute security, correctness, or complete WCAG compliance.

A blocker cannot be hidden by a high average score.

---

# 9. TRACKING & EVIDENCE

Use statuses:

- NOT_STARTED
- IN_PROGRESS
- IMPLEMENTED
- VERIFIED_STATIC
- VERIFIED_RUNTIME
- VERIFIED
- PARTIAL
- FAILED
- BLOCKED_ENVIRONMENT
- BLOCKED_EXTERNAL
- NOT_APPLICABLE
- OPTIONAL_DISABLED

VERIFIED requires satisfaction of all applicable acceptance criteria.

BLOCKED, PARTIAL, and VERIFIED_STATIC are not equivalent to VERIFIED.

Each requirement record must contain:

```text
ID:
Source audit:
Priority:
Baseline status:
Current status:
Changed files:
Commit:
Test:
Actual result:
Evidence:
Residual risk:
Next action:
```

For each implementation stage, save a concise Russian progress summary:

- Р’С‹РїРѕР»РЅРµРЅРѕ;
- РР·РјРµРЅС‘РЅРЅС‹Рµ РјРѕРґСѓР»Рё;
- РўРµСЃС‚С‹;
- РћС€РёР±РєРё;
- Р‘Р»РѕРєРµСЂС‹;
- РЎР»РµРґСѓСЋС‰РёРµ Р·Р°РґР°С‡Рё.

Keep raw logs outside unnecessarily verbose chat output.

Preserve exact test counts, exit codes, and tested commit identifiers.

---

# 10. FINAL REPORTING & SCORING

Produce final owner-facing reports in Russian.

## Executive summary

Include:

Initial/final version, initial/final SHA, branch state, CI, release status, implemented scope, blockers, remaining risks.

## Requirement statistics

Report:

Total requirements, VERIFIED, PARTIAL, FAILED, BLOCKED, NOT_APPLICABLE, open P0вЂ“P4.

Include F-001вЂ“F-040 and all additional requirements.

## Test statistics

For each suite record actual executed, passed, failed, skipped, status, environment, command, and evidence.

Required suites:

Backend Unit, PostgreSQL Integration, API, Security, Frontend, Playwright E2E, Accessibility, Backup/Restore, Load, AI.

Never substitute historical reports for current execution.

## Weighted evaluation

Use the following 100% weighting model:

| Category | Weight |
|---|---:|
| Architecture | 7% |
| Backend | 7% |
| Frontend | 5% |
| Cybersecurity | 15% |
| Database | 8% |
| Accounting logic | 12% |
| ERP/CRM | 7% |
| UI/UX | 6% |
| BI/Analytics | 4% |
| Integrations | 4% |
| Performance | 4% |
| DevOps | 4% |
| Testing | 7% |
| Backup/Restore | 4% |
| Documentation | 2% |
| AI | 2% |
| Localization | 2% |

Score only supported dimensions.

Report unverified dimensions and assessed weight separately.

Produce V10.1.2 versus V11.0.0 comparison charts using comparable methodologies and actual evidence.

Do not force a 10/10 score.

## Readiness classification

Evaluate independently:

- DIPLOMA READY;
- PORTFOLIO READY;
- TECHNICAL RELEASE READY;
- PILOT READY;
- PRODUCTION READY.

Use YES, CONDITIONAL, or NO with evidence and blockers.

Production readiness additionally requires professional accounting/legal validation, operational acceptance, tested recovery, security assurance, representative load results, deployment infrastructure, and necessary company authorization.

---

# 11. DIPLOMA & DEMONSTRATION

Preserve the original cash-accounting diploma topic.

Present ERP, WMS, CRM, logistics, BI, and AI as system extensions.

Do not claim actual company commissioning or deployment.

Prepare:

- Subject-area analysis;
- Functional/non-functional requirements;
- Use Case;
- ER diagrams;
- BPMN;
- Sequence diagrams;
- Component/deployment diagrams;
- RBAC;
- Financial algorithms;
- Security description;
- Test methodology and results;
- Economic-effectiveness analysis with explicit assumptions;
- User/admin manuals;
- Defense script;
- Potential committee questions.

Verify university formatting requirements before claiming Р“РћРЎРў compliance.

### Demonstration workflow

1. Cashier login and 2FA.
2. Open shift.
3. PCO/RKO.
4. Manager approval.
5. Transfer approval/posting.
6. Reversal.
7. Close shift/period.
8. Reject historical modification.
9. Cashbook/PDF.
10. Immutable audit.
11. Sales representative order.
12. Warehouse reservation/shipment.
13. Delivery.
14. Debt settlement.
15. Manager analytics.
16. AI explanation.
17. Backup/restore demonstration.

Prepare a focused 12вЂ“15 minute defense scenario.

Generate isolated synthetic demo accounts for all nine roles.

Store generated passwords in protected Git-ignored local configuration. Never commit credentials.

---

# 12. MANDATORY DELIVERABLES

Deliver all applicable items:

1. Updated V11 source code.
2. PostgreSQL migrations.
3. Improved frontend.
4. Nine role workspaces.
5. Completed ERP workflows.
6. Financial regression tests.
7. Security suites.
8. Integration suites.
9. Playwright E2E.
10. Load test scripts.
11. Professional analyzer configuration.
12. GitHub Actions.
13. Backup/restore infrastructure.
14. Monitoring configuration.
15. Unified specification.
16. MASTER_PROMPT_V11.md.
17. Consolidated audit register.
18. Defect register.
19. Requirements matrix.
20. Module matrix.
21. RBAC matrix.
22. Integration matrix.
23. Architecture documentation.
24. Database documentation.
25. Security audit.
26. Performance report.
27. TEST_RESULTS.
28. FINAL_READINESS_REPORT.
29. NOT_IMPLEMENTED with real blockers.
30. RELEASE_NOTES.
31. CHANGELOG.
32. Installation guide.
33. Demonstration guide.
34. Actual running-application screenshots.
35. Logical Git commits.
36. Pushed feature branch.
37. Verified main status.
38. GitHub Release V11.0.0 when acceptance permits.

---

# 13. EXECUTION ORDER

Execute internal stages without intermediate public versions.

## Stage 01 вЂ” Baseline

Repository inventory, source audits, protected baseline, requirements, existing verification.

## Stage 02 вЂ” Financial stabilization

Backdated shifts, transfer approvals, closed periods, reconciliation, precision, numbering.

## Stage 03 вЂ” Security and database

Authorization, RBAC, CRM isolation, refresh concurrency, secrets, dependencies, database invariants.

## Stage 04 вЂ” Architecture and performance

Service boundaries, endpoint refactoring, ledger SQL, middleware, indexes, pagination, concurrency.

## Stage 05 вЂ” Complete ERP

Procurement, warehouse, sales, returns, CRM, logistics, fleet, marketing, finance.

## Stage 06 вЂ” Premium frontend

Design system, nine workspaces, profiles, accessibility, localization, corporate content, TypeScript, bundle optimization.

## Stage 07 вЂ” BI and AI

Reference-tested metrics, drill-down, reports, forecasting, local AI security and real-model validation.

## Stage 08 вЂ” Integrations

Service authentication, 1C, Excel, CSV, Telegram, SMTP, SMS, banking, GPS, barcode, QR, equipment, PWA, offline, EDO, BI, webhooks, object storage.

## Stage 09 вЂ” DevSecOps and recovery

Docker, CI, protected main, staging, rollback, monitoring, 3-2-1 backup, disaster recovery.

## Stage 10 вЂ” Quality assurance

Professional analyzers, complete tests, mutation testing, browser/accessibility checks, load benchmarks, security and recovery verification.

## Stage 11 вЂ” Consolidation

V11 documentation, safe historical cleanup, requirement traceability, legal/licensing status, diploma materials.

## Stage 12 вЂ” Release acceptance

Final verification, Russian reports, readiness assessment, commits, push, PR, authorized merge, tag, and Release.

After each stage:

- Update persistent tracker.
- Record changed files and commits.
- Run relevant tests.
- Fix regressions.
- Save evidence.
- Document blockers.
- Continue independent work.

Do not restart completed stages without evidence of regression.

---

# 14. FINAL EXECUTION DIRECTIVE

BEGIN IMPLEMENTATION NOW.

First action: inspect the existing FAIZA repository and protect the current working state.

Second action: consolidate four audits and reproduce financial/security findings.

Third action: implement all 25 domains and resolve F-001вЂ“F-040.

Fourth action: execute professional quality controls and preserve reproducible evidence.

Fifth action: consolidate documentation and safely remove obsolete active-version duplicates.

Final action: complete Git workflow and release V11.0.0 only according to verified acceptance.

Never replace implementation with recommendations.

Never fabricate functionality, tests, integrations, compliance, or readiness.

Communicate with the owner in Russian. Use concise technical English internally. Minimize redundant context, tool output, and explanations.

Continue until all executable requirements are completed and remaining blockers are explicitly documented.

# FAIZA DISTRIBUTION COMPANY V11.0.0
## GLOBAL ENTERPRISE FINAL UPGRADE
### TOKEN OPTIMIZED EDITION

Preserve. Analyze. Fix. Implement. Optimize. Secure. Test. Verify. Release.

**START EXECUTION.**