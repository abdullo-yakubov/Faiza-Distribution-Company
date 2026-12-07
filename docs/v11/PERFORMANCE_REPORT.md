# V11 performance report

## Verified baseline

- 220 unit tests.
- 48 integration checks.
- 23 security checks.
- 92 catalog checks.
- 7 ledger-integrity checks.
- 8 feature checks.
- Frontend 20 tests and production build.

## Existing benchmark tooling

- `tests/load-readonly.mjs`
- `tests/perf/api-benchmark.mjs`
- `tests/cashbook-benchmark.mjs`
- synthetic seed scripts

## Pending evidence

- p50/p95/p99 for 10/25/50/100/250/500/1000-user workloads.
- Machine and dataset specifications.
- Database plan review for ledger and reporting.
- AccessMiddleware query count and latency.
- Docker resource and restart evidence.

No load capacity or production performance is claimed until measured evidence exists.
