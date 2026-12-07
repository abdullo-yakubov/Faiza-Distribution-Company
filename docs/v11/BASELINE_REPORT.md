# FAIZA Distribution Company V11.0.0 - Baseline Report

Date: 2026-12-07
Audited HEAD: `c9fc7b75a4eff9c8380eab1b4be1dc6cb40f21b0`
Working branch: `abdullo-yakubov-implement-v11`
Source baseline: V10.1.2

## Repository state

- `origin/main` points to `c9fc7b75a4eff9c8380eab1b4be1dc6cb40f21b0`.
- The worktree is on `abdullo-yakubov-implement-v11`.
- Existing dirty change: `backend/src/FaizaDistribution.Infrastructure/Migrations/20261204192019_V10PaymentRequests.cs` differs from HEAD only in line-ending/BOM presentation; it was preserved unchanged.
- Multiple worktrees exist, but no database-test lock or active background suite process was detected.

## Toolchain

- .NET SDK: `10.0.404`
- Node.js: `22.22.0`
- npm: `10.9.4`
- Docker: `29.9.3`
- Docker Compose: `5.7.1`

## Baseline verification

| Check | Result |
|---|---|
| Release backend build | PASS, 0 warnings, 0 errors |
| xUnit unit tests | PASS, 218/218 |
| Frontend tests after `npm ci` | PASS, 20/20 |
| Frontend production build | PASS |
| PostgreSQL/API suites | NOT RUN in the baseline pass; require isolated `_test`/`_restore` databases |
| Docker smoke | NOT RUN; separate Compose project required |
| E2E workday | NOT RUN in the baseline pass |
| Real Ollama | NOT VERIFIED |

## Initial risks

- Historical backdated shifts and period closure require reproduction and domain enforcement.
- Transfer approval workflow, period reopening, PCO/RCO numbering, and reconciliation require evidence.
- Refresh-token concurrency and default authorization need targeted validation.
- Large-table virtualization, ERP pagination, ledger SQL, and middleware query volume remain optimization targets.
- 3-2-1 backups, off-host restore, monitoring, and RPO/RTO require infrastructure evidence.
- QuestPDF licensing and repository/legal documentation require owner-facing decisions.

