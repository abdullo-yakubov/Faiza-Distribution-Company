# FAIZA Distribution Company — V11 release readiness

Date: 2026-12-09. Integration branch: `feature/v11-global-enterprise-upgrade`. Official release `v1.0.0` has **not** been published or merged into `main`.

## Delivered in this completion pass

- Added the cash order numbering screen to Reports. It filters accessible cashboxes by branch and year, shows gaps, duplicates, numbers beyond the counter, unparsed numbers and unnumbered drafts, and exports a spreadsheet-safe UTF-8 CSV.
- Corrected the numbering API so a posted document without a number is reported as an anomaly.
- Added an admin-only integration client screen to Security: create a client with a separate service account, choose scopes and rate limit, rotate and revoke credentials, finish rotation and view audit history. Newly issued secrets are displayed only in the create/rotate response and can be dismissed.
- Added Russian interface strings to English and Tajik dictionaries. Tajik copy still requires a qualified native-speaker review.
- Increased the cold-start wait in the PostgreSQL integration suite from 20 to 40 seconds after a first run timed out while applying migrations. Assertions were not changed.

## Evidence available in this pass

| Check | Result |
|---|---|
| Release backend build before the final numbering API change | PASS, 0 warnings, 0 errors |
| Debug backend build after the numbering API change | PASS, 0 warnings, 0 errors |
| xUnit Release | PASS, 446/446 |
| Frontend tests | PASS, 31/31 |
| Frontend production build | PASS |
| PostgreSQL integration suite after startup-wait fix | PASS, 67 checks including access isolation and concurrency |
| Backup crypto/manifest unit tests | PASS, 5/5 |
| Secret scan over 194 commits | 0 unreviewed findings; 17 reviewed allowlisted fixtures/placeholders |
| Full `tests/run-all.mjs` | PARTIAL: initial run timed out on cold migration; subsequent run passed build, xUnit, frontend, and integration suite before this report, remaining API suites not yet confirmed here |

The previous V11 integration run recorded 15 PostgreSQL suites and browser workday 15/15 in [TEST_RESULTS.md](TEST_RESULTS.md). Those are historical evidence and are not presented as a fresh pass for this code change.

## Requirement status

The [40-item requirements matrix](REQUIREMENTS_MATRIX.md) assigns each original V11 item one of VERIFIED, PARTIAL, BLOCKED or NOT_STARTED. Current totals: 12 VERIFIED, 25 PARTIAL, 1 BLOCKED, 2 NOT_STARTED. F-005 remains PARTIAL until the new screen and concurrency allocation are checked end to end. F-013 API controls are VERIFIED in the earlier PostgreSQL suite; the new administrator screen requires browser verification.

## Release gates still open

- Docker Compose production build, startup, smoke test and restart persistence need a completed isolated Compose run. A Docker Engine is available only with elevated local access.
- Restoration of a newly made backup into an isolated database, financial balance comparison, and measured RTO/RPO remain open. Off-host storage and independent recovery host require owner infrastructure.
- Synthetic performance benchmarks, PostgreSQL EXPLAIN evidence, concurrent write-load measurements and accessibility browser audit remain open.
- Real Ollama model response and AI boundary validation remain open; installed models were detected but no response has been verified in this pass.
- Commercial deployment needs a confirmed QuestPDF entitlement, accounting/form review, Tajik linguistic review, staging and CI/branch-protection evidence. See [QuestPDF's license selection guide](https://www.questpdf.com/license/guide.html); no assumption about the organisation's eligibility is made.
- No merge, tag or GitHub Release is authorized until the acceptance gates pass and the owner approves the final release.

## Local startup and demo access

From the repository root run `npm run setup`, configure `.runtime/local.json` as described in [README](../../README.md), then `npm run dev`. Default UI: `http://127.0.0.1:5173`; default API: `http://localhost:5080`. Use `FAIZA_API_PORT` and `FAIZA_WEB_PORT` for occupied ports. Create demo accounts with the documented seed/setup scripts and change the initial administrator password at first login; do not place demo credentials in Git.

## Readiness assessment

The project has substantial diploma demonstration coverage and a verified financial/API baseline. The official production release is **PARTIAL** because restoration, Docker, performance, accessibility, licensing and external reviews are not yet fully verified. Do not claim 100% readiness.
