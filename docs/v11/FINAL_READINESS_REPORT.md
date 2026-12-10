# FAIZA Distribution Company 1.0.0 — readiness report

Date: 2026-12-10. Official version `1.0.0`, internal milestone V11.0.0.

## Verdict

| Target | Status |
|---|---|
| Diploma demonstration | READY with documented limitations ([KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md)) |
| Pilot in a company | NOT READY: accounting forms not validated, no off-host backup, write-load targets missed |
| Production | NOT READY: the above, plus independent recovery host, monitoring in operation, commercial license check |

Requirement totals in the [matrix](REQUIREMENTS_MATRIX.md) (40 items): 17 VERIFIED, 21 PARTIAL, 2 BLOCKED.

## Verification

GitHub Actions runs on every push: backend build and xUnit, frontend tests and build, dependency and secret scans, EF model check, all PostgreSQL API suites, the browser workday, and a Docker Compose build with smoke checks. Results: [Actions](https://github.com/abdullo-yakubov/Faiza-Distribution-Company/actions/workflows/verify.yml).

## Measured performance and recovery

- Performance: [PERFORMANCE_REPORT.md](PERFORMANCE_REPORT.md), section "Phase 03 measurements". Reads meet p95 <= 500 ms. Write p95 at 25/50 virtual users is 0.94 s / 1.98 s and the conflict rate 32% / 58%: both exceed targets, so F-025, F-027 and F-033 stay PARTIAL.
- Backup and recovery: [BACKUP_RESTORE.md](BACKUP_RESTORE.md). Restore into a separate database, RTO 5.7 s on 121 MB, balances equal, tampering detected.

## Open items

| Item | Status | Detail |
|---|---|---|
| Accounting and legal validation of printed forms (F-007) | BLOCKED | Needs a professional accountant; the forms carry an educational label |
| Branch protection, staging (F-035) | BLOCKED | Repository settings and a second environment are owner actions |
| Write-load targets | PARTIAL | Needs a ledger design change (shared predicate-lock hot spots) |
| Real Ollama answer | PARTIAL | The model needs about 3 GB of free RAM; behaviour is tested with a fake server |
| Off-host backup, restore on another computer | PARTIAL | Not provisioned for the diploma stand |
| Accessibility | PARTIAL | No axe or screen-reader run |
| Tajik localization | PARTIAL | AI proofreading only |
| Project license | PARTIAL | No LICENSE file |
| Automatic telephone failover | BLOCKED_EXTERNAL | No telephony provider |

## Local startup

From the repository root:

```
node scripts/pg-start.mjs
npm run setup
FAIZA_API_PORT=5090 FAIZA_WEB_PORT=5190 npm run dev
```

UI: http://127.0.0.1:5190, API: http://localhost:5090 (defaults without the port variables: 5173 and 5080). See [README](../../README.md) and [DEPLOYMENT.md](DEPLOYMENT.md).

## Secure demo accounts

1. Create the first administrator through setup; it is created with `MustChangePassword` and mandatory two-factor authentication, so the first login forces a new password and 2FA enrolment.
2. Create demo users in the UI (Users) and set their own passwords; assign cashboxes and roles per [RBAC_MATRIX.md](RBAC_MATRIX.md).
3. Never commit credentials, `.runtime/` files or demo password lists. Keep `SEED__ADMINPASSWORD` empty in `.env.example`.
