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

