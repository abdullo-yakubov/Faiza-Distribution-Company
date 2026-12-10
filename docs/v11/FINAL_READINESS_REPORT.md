# FAIZA Distribution Company — V11 readiness report

Date: 2026-12-09. Branch `feature/v11-global-enterprise-upgrade` (latest commits `1e44536`, `68897fd`, `5a507d1`). Public version `1.0.0`, internal milestone V11.0.0. The release is **not** published: no merge into `main`, no tag, no GitHub Release.

## Verdict

| Target | Status |
|---|---|
| Diploma demonstration | READY with documented limitations (see below and [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md)) |
| Production | **NOT READY**: Docker run not executed, no off-host backups, licensing undecided, write-load targets missed, accounting forms not validated |

No claim of 100% readiness is made. Requirement totals in the [matrix](REQUIREMENTS_MATRIX.md) (40 items): 13 VERIFIED, 23 PARTIAL, 3 BLOCKED, 1 NOT_STARTED.

## Test results (2026-12-09)

| Check | Result |
|---|---|
| Backend Debug and Release build | 0 warnings, 0 errors |
| xUnit | 446/446 |
| Frontend tests | 31/31; production build OK |
| `node tests/run-all.mjs` (full) | integration, security, catalog, ledger-integrity, features, v81 pass |
| V10 / V10.1 / V10.1.1 / V10.1.2 | 15/15, 32/32, 10/10, 16/16 |
| `v11-performance` | pass |
| V11 finance | 10/10 (new: 20 concurrent postings get unique consecutive PKO numbers) |
| V11 ERP | 9/9 |
| V11 security | 10/10 (after a harness fix) |
| V11 isolation (new `tests/v11-isolation.mjs`) | 9/9: anonymous 401; cross-branch IDOR read/write/create refused with rows unchanged; audit hidden across branches; CRM interactions isolated; admin routes 403 for non-admin roles; integration client secret shown once and scope enforced; rate-limit regression |
| Browser E2E workday | 17/17 (new steps: PKO/RKO numbering screen with CSV export; integration client create, one-time secret, rotate, finish, deactivate, history) |
| Backup crypto/manifest unit tests | 5/5 |
| Secret scan, full Git history | 0 unreviewed findings (17 reviewed, allowlisted); `.env.example` has empty `SEED__ADMINPASSWORD` |

## Defects found and fixed in this pass

- **D1** `/api/integration-clients` shared the password rate limit, so listing and revoking clients returned 429 during normal admin work. A separate `credentials` policy now applies only to create/rotate; regression test added.
- **D2** False serialization conflicts: postings into independent cashboxes were refused with 409 (151 of 200). `SerializableRetry` (whole-transaction retry, max 6) now wraps `LedgerService.Post` and transfer create/approve/reject (27 of 200 after; details in [PERFORMANCE_REPORT.md](PERFORMANCE_REPORT.md)).
- **D3** Select controls lacked accessible names; focus outline restored.
- Earlier in the pass: numbering API now reports a posted document without a number; cold-start wait in the integration suite raised from 20 to 40 s.

## Measured performance and recovery

- Performance: [PERFORMANCE_REPORT.md](PERFORMANCE_REPORT.md), section "Phase 03 measurements". Reads meet p95 <= 500 ms. Write p95 at 25/50 virtual users is 0.94 s / 1.98 s and the conflict rate 32% / 58%: both exceed targets, so F-025, F-027 and F-033 stay PARTIAL.
- Backup and recovery: [BACKUP_RESTORE.md](BACKUP_RESTORE.md). Restore into a separate database, RTO 5.7 s on 121 MB, balances equal, tampering detected.

## Blockers and open items (owner action unless noted)

| Item | Status | Detail |
|---|---|---|
| Docker build, compose, smoke, restart persistence | BLOCKED | Docker Desktop service stopped and ~0.5 GB free RAM; not executed. Start Docker Desktop with enough free RAM and run the stand. Image tags `faiza-distribution-api/web/migrator:1.0.0` are set in the compose files |
| Off-host backup (S3 via rclone), independent recovery host | BLOCKED | rclone not installed; storage and credentials needed |
| Real Ollama answer | PARTIAL | `qwen-coding:4b` installed, `/api/tags` responds; not validated (needs ~3 GB RAM, ~0.5 GB free). Fake-server checks pass |
| Licensing | BLOCKED | No LICENSE file: project license and copyright owner need a decision. QuestPDF 2026.2.4 Community license is set in code; eligibility not confirmed. Inventory: [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md), regenerate with `node scripts/license-inventory.mjs` |
| Pull request, branch protection | BLOCKED | Draft PR not created (GitHub integration 403, `gh` not installed). Open manually: https://github.com/abdullo-yakubov/Faiza-Distribution-Company/compare/main...feature/v11-global-enterprise-upgrade?expand=1 . Branch protection not configured (no permission) |
| Accounting/legal validation of forms (F-007) | BLOCKED | Educational label retained; professional review needed |
| Accessibility | PARTIAL | Static audit only ([ACCESSIBILITY_REPORT.md](ACCESSIBILITY_REPORT.md)); input border contrast 1.4:1 needs a decision; no axe or screen-reader run |
| Tajik localization | NOT_STARTED | 216 strings need native-speaker review ([TAJIK_REVIEW.md](TAJIK_REVIEW.md)) |
| Write-load targets | PARTIAL | Needs a ledger design change (shared predicate-lock hot spots), a separate decision |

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

## Diploma readiness vs production readiness

Diploma: the cash, ERP, security and AI-assistant scope is demonstrable end to end on a local stand (browser workday 17/17, 446 unit tests, 15+ PostgreSQL suites); limitations are listed openly. Production: not ready until Docker evidence, off-host backup and restore on an independent host, licensing decisions, load targets and accounting-form validation are closed.
