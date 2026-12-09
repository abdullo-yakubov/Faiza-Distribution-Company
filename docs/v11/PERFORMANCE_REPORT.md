# V11 performance report

## Verified baseline (before the V11 performance stream)

- 220 unit tests.
- 48 integration checks.
- 23 security checks.
- 92 catalog checks.
- 7 ledger-integrity checks.
- 8 feature checks.
- Frontend 20 tests and production build.

## Performance stream F-024..F-028: what was changed

| Item | Change | Commit |
|---|---|---|
| F-025 / D-V11-010 | `LedgerService` no longer loads every posted operation of the cashbox. `IBalanceService.PostingWindowAsync` returns one row: `MAX(PostingSeq)`, movement total through the posting date and the minimum running balances before/after it (window function). `BalanceRules.CanPost(window)` is proven equivalent to the list-based rule on 5000 randomized ledgers (`PostingWindowTests`). Serializable isolation and lock order operation → cashbox → shift are unchanged. | 7299f6e |
| F-026 / D-V11-011 | `AccessMiddleware` reads user, roles, session, idle interval and cashbox access in one SQL statement (`AccessSnapshot`). No cache: session revocation, role change, deactivation and password/2FA requirements apply on the very next request. | 1ca492c |
| F-028 | Migration `20261209045845_V11PerformanceIndexes` (generated with `dotnet ef`, index-only, no data changes): covering partial `IX_Operations_PostedLedger (CashboxId, Date, PostingSeq) INCLUDE (Id, Type, Amount) WHERE Status='posted'`, `IX_Operations_PendingApproval`, `IX_Shifts_Open`, `IX_DistSalesOrders_WarehouseId_OrderDate`. `dotnet ef migrations has-pending-model-changes`: "No changes have been made to the model since the last migration." | 47f6a00 |
| F-024 | Settlement (create, responsible, cancel, allocate) and representative receipt (create, handover, accept, cancel) logic moved from endpoints into `IDebtDocumentService` / `IRepresentativeReceiptService` (registered as scoped in `DependencyInjection`). Messages, status codes, transactions, isolation and lock order unchanged. | 07c7958 |
| F-027 | `PostgresConflicts.IsTransient` recognises 40001 and 40P01 anywhere in the exception chain; `LedgerService.Post` now maps a deadlock to the same 409 as a serialization failure (previously only 40001 at depth ≤ 1; 40P01 reached the generic middleware 409). | a96026f |

## AccessMiddleware database round trips (code analysis, not a measurement)

Counted from the source before (`1ca492c^`) and after (`1ca492c`) for one authenticated request.

| Request kind | Reads before | Reads after |
|---|---|---|
| Admin, or non-admin without a cashbox in the route/query | 4 (Users, UserRoles, Sessions, Organizations) | 1 |
| Non-admin with `/api/cashboxes/{id}` or `?cashboxId=` | 5 (+ CashAccess) | 1 |
| Non-admin with `/api/operations/{id}` | 6 (+ Operations, CashAccess) | 1 |

Writes are unchanged in both versions: `LastActivityAt` update at most once per 15 s per session (not for `X-Faiza-Background`), and the lock update plus `session_locked` audit row when the idle interval has expired. Latency per request was **not** measured.

## Concurrency and retries (F-027)

- `RequestMiddleware` maps 40001/40P01 (directly or wrapped) and 23505 to 409; `LedgerService`, `BankingService` and `CashTransitService` turn 40001/40P01 into a business 409 after the transaction is rolled back.
- No automatic retry was added. Every Serializable path writes money; repeating it is left to the client, which is safe because creates carry a `RequestKey` (identical payload → saved row, different payload → 409) and posting carries `expectedVersion` (a second post of the same document returns 409 and changes nothing).
- Read-only paths do not need a retry: report endpoints open `REPEATABLE READ` transactions that only read; PostgreSQL raises 40001 at that level only for updates and row locks, and these take neither, so 40P01 cannot occur there. A retry loop would only add unverified code.

## Tooling

- `scripts/perf/ledger-bench.mjs` — compares the pre-F-025 full ledger read with `PostingWindowSql` on a `faiza_<name>_perf_<suffix>` database seeded by `tests/perf/seed-synthetic.mjs` (10k/50k/100k/1M operations): server-side `EXPLAIN (ANALYZE, BUFFERS)` p50/p95, rows returned, buffers, and an exact equivalence check of the window against a JS reference. Read-only; output `.runtime/perf/ledger-bench-*.json`.
- `tests/v11-performance.mjs` (in `tests/run-all.mjs`) — balances, PostingSeq, overdraft and concurrent overdraft, summary/cashbook/reconciliation agreement, receipt and settlement idempotency after the service extraction, immediate access/role/deactivation/session revocation.
- Existing: `tests/load-readonly.mjs`, `tests/perf/api-benchmark.mjs`, `tests/cashbook-benchmark.mjs`, `tests/perf/seed-synthetic.mjs`.

## Measured in this stream

- `dotnet build backend/FaizaDistribution.sln -m:2`: 0 warnings, 0 errors.
- `dotnet test backend/tests/FaizaDistribution.UnitTests`: 235 passed, 0 failed (includes `PostingWindowTests`, `AccessSnapshotTests`, `ConcurrencyConflictTests`, `LedgerInvariantSourceTests`). One earlier run failed `RecoveryLinkLifetimeTests.ExpiredLinkIsReportedSeparatelyFromInvalidOne` and passed on rerun; the test replaces the last two token characters with `AA`, which is a no-op when the token already ends with `AA` (unrelated pre-existing flake).

## Not measured (pending evidence)

- `scripts/perf/ledger-bench.mjs` and `tests/v11-performance.mjs` have **not been executed**; no ledger timings, query plans or index usage are claimed.
- API suites (`tests/*.mjs`) were not run in this stream; the F-024 refactor and F-026 middleware are covered by unit tests and code review only until they are.
- p50/p95/p99 for 10/25/50/100/250/500/1000-user workloads; machine and dataset specifications.
- AccessMiddleware latency; `pg_stat_statements` evidence of the round-trip reduction.
- V10.1.2 → V11 upgrade run of the index migration on a populated database.
- Docker resource and restart evidence.

No load capacity or production performance is claimed until measured evidence exists.

## Phase 03 measurements (2026-12-09, `tests/perf/v11-bench.mjs`)

**Stand.** Intel Core i7-1260P (16 threads), 7.7 GB RAM (0.4–0.5 GB free at start: other user applications were running), Windows 11, PostgreSQL 18.3 local cluster, .NET SDK 10.0.404, Release build, environment Test (2FA required). Rate limits raised to 1 000 000/min for the run. Dataset: `seed-synthetic.mjs` 100 000 documents (100 100 operations, 5 000 settlements, 8 synthetic cashboxes, 500 products, 1 000 stock balances) plus 8 fresh write cashboxes. Reads: 1 cold call + 200 requests, 8 parallel workers. Load: 10/25/50 virtual users × 45 s, 80 % reads / 20 % draft+post. Thresholds: read p95 ≤ 500 ms, write p95 ≤ 1000 ms, error rate ≤ 1 %. Raw results: `.runtime/perf/v11-bench-2026-12-09T17-03-00-591Z.json` (before) and `…T17-14-47-653Z.json` (after the fix); not committed.

### Reads after the fix (ms)

| Endpoint | p50 | p95 | p99 | req/s |
|---|---|---|---|---|
| dashboard (30 days) | 288.9 | 378.0 | 1093.2 | 25.3 |
| operations journal page | 16.9 | 24.5 | 27.1 | 439.9 |
| operations journal text search | 45.0 | 56.8 | 64.7 | 174.6 |
| cashbook report (30 / 180 days) | 33.7 / 36.8 | 43.4 / 41.7 | 47.1 / 45.7 | 228.8 / 212.6 |
| cash reconciliation | 35.3 | 48.3 | 58.5 | 218.8 |
| PKO/RKO numbering report | 9.2 | 14.4 | 15.9 | 791.3 |
| CRM partners search | 5.8 | 10.2 | 14.2 | 1265.4 |
| ERP products search | 16.3 | 22.8 | 33.2 | 471.0 |
| inventory stock search | 20.8 | 35.8 | 55.5 | 336.9 |
| sales orders / audit page | 10.2 / 11.2 | 18.2 / 18.1 | 32.6 / 24.7 | 693.2 / 659.9 |

All read endpoints met p95 ≤ 500 ms with 0 errors. The dashboard is the slowest read (p99 above 1 s in the second run).

### Confirmed bottleneck and fix: false serialization conflicts

Before the fix, 8 cashiers posting into **their own** cashboxes got 151 of 200 postings refused with 409 ("conflicts with another transaction"). The PostgreSQL log showed `could not serialize access … Canceled on identification as a pivot` at `UPDATE "Operations"` and at `COMMIT`. Cause: SSI predicate locks are page-level on indexes and relation-level on sequential scans (`Sequences` and `Shifts` are small and seq-scanned, as shown by `EXPLAIN`), and posting is a non-HOT update that inserts entries into every `Operations` index, so independent cashboxes collide. Fix: `SerializableRetry` repeats the whole Serializable transaction (max 6 attempts, change tracker cleared, jittered delay) for posting and for transfer create/approve/reject. Isolation, lock order and idempotency are unchanged; after the last attempt the client still gets 409.

| Metric | Before | After |
|---|---|---|
| post into own cashbox: refused / p95 | 151 of 200 / 66.1 ms | 27 of 200 / 324.9 ms |
| 40 documents, 8 parallel, one cashbox | 252 conflicts, 7.3 docs/s | 0 conflicts, 27.0 docs/s |
| mixed load 10 VU: post conflict rate / read p95 | 51.6 % / 530.5 ms | 7.1 % / 270.7 ms |
| mixed load 25 VU | 70.5 % / 743.7 ms | 32.5 % / 426.0 ms |
| mixed load 50 VU | 82.6 % / 925.1 ms | 57.9 % / 552.8 ms |
| throughput 10 / 25 / 50 VU (req/s) | 114 / 171 / 150 | 148 / 163 / 151 |
| API memory peak | 317–353 MB | 341–400 MB |

Financial consistency after all concurrent writes passed in both runs: per-cashbox API balance equals the SQL ledger sum, numbering reports are consistent, no duplicate document numbers, every posted transfer has two equal sides, pending transfers have no operations.

### Open items

- Write p95 at 25/50 VU (0.94 s / 1.98 s) and the conflict rate above 25 VU exceed the targets. The next step is to remove the shared predicate-lock hot spots (for example index access for `Sequences`/`Shifts`, or a per-cashbox serialization design), which changes the core ledger and needs a separate decision.
- The ~7 % error rate in the mixed load is a benchmark artifact: cashier tokens call report endpoints that return 403 for the cashier role. Fix the token choice in the benchmark before quoting an error rate.
- Ledger posting EXPLAIN: `PostingWindowSql` uses `Index Only Scan using IX_Operations_PostedLedger` (1.0 ms, 251 rows); `Sequences` and `Shifts` lookups use `Seq Scan`.
- Measured on a loaded developer laptop, not on production hardware.
