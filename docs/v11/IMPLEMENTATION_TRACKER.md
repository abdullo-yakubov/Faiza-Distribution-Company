# FAIZA Distribution Company V11.0.0 - Implementation Tracker

Target: V11.0.0
Baseline: V10.1.2
Baseline HEAD: `c9fc7b75a4eff9c8380eab1b4be1dc6cb40f21b0`

## Stage status

| Stage | Status | Acceptance evidence |
|---|---|---|
| 01 Baseline | VERIFIED | Repository state, toolchain, build, unit, frontend test/build recorded |
| 02 Financial stabilization | IN_PROGRESS | F-001..F-004 verified on PostgreSQL (ledger-integrity 13/13, v11-finance 9/9); F-005 report done, concurrent allocation test and UI pending |
| 03 Security and database | IN_PROGRESS | F-008/F-011/F-012/F-013 verified; F-009/F-010/F-016 implemented with unit and API evidence; live multi-tab run pending |
| 04 Architecture and performance | IN_PROGRESS | Posting window, one-query AccessMiddleware, indexes, settlement/receipt services; v11-performance 7/7; benchmarks and EXPLAIN pending |
| 05 Complete ERP | IN_PROGRESS | Server pagination for ERP lists, order-shipment-delivery-return workflow, FEFO journal and alerts; v11-erp 9/9; browser sales leg and CRM cross-branch E2E pending |
| 06 Premium frontend | IN_PROGRESS | 31 frontend tests; nine role dashboards, transfer approval queue, period closing UI; axe and width audit pending |
| 07 BI and AI | IN_PROGRESS | F-011 verified; real Ollama (F-039) blocked by environment; BI/report work pending |
| 08 Integrations | IN_PROGRESS | F-013 scoped integration clients verified; admin UI for clients pending |
| 09 DevSecOps and recovery | IN_PROGRESS | Metrics, correlation id, OTLP, alerts, 3-2-1 backup and restore-drill scripts, CI gates, secret scan (0 unreviewed); RTO/RPO not measured; off-host and branch protection blocked by owner action |
| 10 Quality assurance | IN_PROGRESS | 2026-12-09: all 15 PostgreSQL suites and Playwright workday PASS; load test and Docker smoke pending |
| 11 Consolidation | IN_PROGRESS | V11 docs updated by every stream; TEST_RESULTS has the integration run |
| 12 Release acceptance | NOT_STARTED | Verified main, push, PR, tag, Release |

## Applied commits

| Commit | Scope |
|---|---|
| `186b126` | V11 baseline documents, financial period controls, backdated posting guards, fallback authorization, tests |

## Baseline evidence

| Check | Result |
|---|---|
| Release backend build | PASS, 0 warnings, 0 errors |
| xUnit | PASS, 218/218 |
| Frontend tests | PASS, 20/20 |
| Frontend build | PASS |
| Initial worktree | One pre-existing migration line-ending/BOM change preserved |
| Financial period migration | Generated `20261207131249_V11FinancialPeriods`; reviewed, no existing-table/data changes |
| Backdated/period unit tests | PASS, 220/220 |
| PostgreSQL integration suite | PASS, 48/48 |
| PostgreSQL security suite | PASS, 23/23; default fallback authorization plus explicit public routes |
| PostgreSQL catalog suite | PASS, 92/92 |
| Ledger integrity suite | PASS, 7/7 |
| Features suite | PASS, 8/8 checks |
| Combined unit suite | PASS, 224/224 |
| Combined frontend suite | PASS, 21/21 |
| Ledger reconciliation suite | PASS, 10/10 |
| V10.1 ERP suite | PASS, 32/32 |
| V10.1.2 WMS/RBAC/backup suite | PASS, 16/16 |
| Playwright browser workday | PASS, 15/15 |
| Database suites | Not run in the baseline pass |
| Docker/E2E/real Ollama/load tests | Not run in the baseline pass |

## Next actions

1. Complete Stage 02 financial stabilization: reproduce backdated shifts and period behavior.
2. Implement period closure/reopening and transfer approval invariants.
3. Add targeted financial reconciliation and idempotency regression tests.
4. Update evidence after each implementation commit.


## V11 integration (2026-12-09)

| Commit | Scope |
|---|---|
| `589eaa7` | Merge performance and architecture stream (F-024..F-028) |
| `c31c55a` | Merge financial core stream (F-002..F-005) |
| `4e71268` | Merge ERP and role workspace stream (F-017..F-023) |
| `8510970` | Merge security stream (F-009..F-016) |
| `71f5cd8` | Merge DevSecOps, observability and docs stream |
| `5b0f09f` | Fixes found by the first V11 API suite run |
| `57ee089` | Ledger F-001 checks isolated (pre-existing failure on main) |
| `0272cfe` | /api/time public under fallback policy (pre-existing failure on main) |

## Checkpoint 2026-12-10: employee contacts (release target 1.0.0)

Branch `feature/v11-global-enterprise-upgrade`, HEAD `6f4166f` (equal to origin; 58 commits ahead of `main` `45afb04`, 0 behind). The changes below are **uncommitted**. Commits after the integration table above: role hierarchy (`b76099a`..`3591bf9`), notification center (`4304384`), HR module (`6f4166f`).

### Two mandatory phone numbers: VERIFIED

- `POST /api/users` requires `phone` and `phone2` (+992, different); account, roles, employee profile and audit are saved in one transaction. No migration: `EmployeeProfiles.Phone/Phone2` already existed. The bootstrap administrator is seeded in code and is not affected.
- HR edit: a stored number can be replaced, not removed; identical numbers are rejected. Legacy employees without numbers stay editable and are flagged (`contactsMissing`).
- UI: two required fields in the new-employee form, `tel:` buttons and a missing-contact note in the HR card, ru/tg/en strings. Automatic call failover: BLOCKED_EXTERNAL (no telephony provider).
- Main files: `HrRules.cs`, `UserEndpoints.cs`, `HrEndpoints.cs`, `UserInput.cs`, `OperationDialog.jsx`, `HrCard.jsx`, `HrPage.jsx`, `tests/v11-hr.mjs`, `tests/support/phones.mjs`.

### Test evidence (local Windows, real PostgreSQL)

| Command | Result |
|---|---|
| `node tests/run-all.mjs` | PASS, exit 0: build 0 warnings; xUnit 505/505; frontend 47/47 and build; integration 48; security 23; catalog 92/92; ledger 13/13; features; V8.1 19; V10 15/15; V10.1 32/32; V10.1.1 10/10; V10.1.2 16/16; V11 performance 7/7, finance 10/10, ERP 9/9, security 10/10, isolation 9/9, notifications 9/9, roles 9/9, HR 19/19 |
| `node tests/e2e/workday.mjs` | PASS, all steps including the new HR card contacts step |
| CI, Docker, load benchmark, demo seed scripts | NOT RUN for these changes |

Native-speaker review of the new Tajik strings: BLOCKED_EXTERNAL.

### Next task

1. Commit these changes after owner approval, push and check CI.
2. Reconcile the requirement statuses in `REQUIREMENTS_MATRIX.md` with the role, notification, HR and contact changes.
3. Financial stabilization: serialization conflicts under concurrent writes, with before/after measurements.

## Checkpoint 2026-12-10 (2): write queue, input contrast, CI suites

HR increment committed and pushed as `0114b26`. This checkpoint:

- F-027: `SerializableRetry` runs money transactions one at a time inside the API process; Serializable isolation, row locks and retry are unchanged. **Effect not measured**: the benchmark run was not permitted in this session, so F-025/F-027/F-033 stay PARTIAL.
- F-023: input, select and textarea borders use `--control-border` (target 3:1); short microanimations with `prefers-reduced-motion`. No browser or axe run.
- CI: the eight `tests/v11-*.mjs` suites added to `.github/workflows/verify.yml`.

| Check | Result |
|---|---|
| `dotnet build` | PASS, 0 warnings |
| xUnit | PASS, 505/505 |
| Frontend tests and build | PASS, 47/47 |
| PostgreSQL API suites, browser E2E, benchmark | NOT RUN for this checkpoint |

Next: `node tests/run-all.mjs`; `node tests/perf/v11-bench.mjs --db=faiza_distribution_perf_10k` before and after the write queue; check CI.
