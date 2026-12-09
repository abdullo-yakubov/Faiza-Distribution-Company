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
