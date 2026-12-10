# V11 test results

Date: 2026-12-07

| Check | Result |
|---|---|
| Release backend build | PASS, 0 warnings, 0 errors |
| xUnit unit tests | PASS, 220/220 |
| Frontend tests | PASS, 20/20 |
| Frontend production build | PASS |
| EF model/pending migration check | PASS, no pending model changes |
| Integration PostgreSQL API suite | PASS, 48/48 |
| Security PostgreSQL API suite | PASS, 23/23 |
| Catalog PostgreSQL API suite | PASS, 92/92 |
| Ledger-integrity PostgreSQL API suite | PASS, 7/7 |
| Features PostgreSQL API suite | PASS, 8/8 |
| Combined unit suite | PASS, 224/224 |
| Combined frontend suite | PASS, 21/21 |
| Ledger reconciliation suite | PASS, 10/10 |
| V10.1 ERP suite | PASS, 32/32 |
| V10.1.2 WMS/RBAC/backup suite | PASS, 16/16 |
| Playwright browser workday | PASS, 15/15 |

## Baseline vs V11

- Baseline frontend test count was 20/20.
- Baseline unit test count was 218/218.
- V11 added two ShiftRules cases; unit count is 220/220.
- No existing financial or security suite failure was observed after the V11 changes.

## Implementation commit

- `186b126` - V11 baseline, financial period controls, backdated shift/posting guards, default authorization fallback.

## Not run yet

- Complete Docker smoke and restart checks.
- E2E workday.
- Real Ollama validation.
- Controlled load testing.
- Off-host restore and RPO/RTO evidence.
- External linguistic, accounting/legal, and licensing review.


## V11 integration run — 2026-12-09

Branch `feature/v11-global-enterprise-upgrade` after merging five parallel streams
(performance, finance, ERP, security, DevSecOps). Local PostgreSQL 18 cluster (C locale), synthetic data only.

| Check | Result |
|---|---|
| Release/Debug backend build | PASS, 0 warnings, 0 errors |
| EF model vs migrations | PASS, no pending model changes (V11PerformanceIndexes, V11TransferApprovals, V11IntegrationClients) |
| xUnit unit tests | PASS, 446/446 |
| Frontend tests | PASS, 31/31 |
| Frontend production build | PASS |
| Integration PostgreSQL API suite | PASS, 48/48 |
| Security PostgreSQL API suite | PASS, 23/23 |
| Catalog PostgreSQL API suite | PASS, 92/92 |
| Ledger-integrity suite | PASS, 13/13 |
| Features suite | PASS, 8/8 |
| V8.1 suite | PASS, 19/19 |
| V10 suite | PASS, 15/15 |
| V10.1 suite | PASS, 32/32 |
| V10.1.1 suite | PASS, 10/10 |
| V10.1.2 suite (incl. OpenAPI anonymous sweep) | PASS, 16/16 |
| V11 performance suite | PASS, 7/7 |
| V11 finance suite | PASS, 9/9 |
| V11 ERP suite | PASS, 9/9 |
| V11 security suite | PASS, 10/10 |
| Playwright browser workday | PASS, 15/15 |

### Defects found by the first run and fixed

- `GET /api/financial-periods` returned 403 to branch-scoped users without `branchId` (endpoint bug).
- ERP search did not fold Cyrillic case on C-locale clusters; search now uses ICU collation `und-x-icu`.
- `confirm` accepted a reserved sales order and reverted its status while keeping the stock reservation; confirm now applies to drafts only.
- Two suite defects (invalid `dueDate`, wrong order status filter) corrected in the tests.

### Pre-existing failures on `main` (reproduced on clean `main`, fixed here)

- `ledger-integrity`: two F-001 checks depended on an open shift closed by an earlier check and hard-coded a balance; isolated on dedicated cashboxes.
- `v81` / `v1012`: `/api/time` became 401 under the authorization fallback although documented as public; registration stub (404) added to the public allowlist of the sweep.
- `features`: a leftover `fin_stream` schema (2026-12-07) in `faiza_distribution_test` propagated into `_restore`; dumped to `.runtime/backups/` and removed with owner approval.

### Not run

- `scripts/perf/ledger-bench.mjs` on 10k–1M synthetic data, EXPLAIN plans.
- `scripts/backup/restore-verify.mjs` (RTO/RPO not measured), off-host copy.
- `tests/load/read-mix.mjs` load scenario.
- Docker Compose smoke, real Ollama, axe/accessibility audit, Tajik linguistic review.
