# FAIZA Distribution Company 1.0.0 (milestone V11.0.0) — release notes

## Release status

**Not published.** Branch `feature/v11-global-enterprise-upgrade` is pushed; no draft PR, merge, tag or GitHub Release exists. Production readiness: NOT READY. See [FINAL_READINESS_REPORT.md](FINAL_READINESS_REPORT.md).

## Included in the branch

- Financial period close/reopen, backdated shift/posting/transfer guards, inter-cashbox transfer approvals with an independent approver.
- PKO/RKO numbering reconciliation report and Reports screen with CSV export; concurrency test (20 parallel postings, unique consecutive numbers).
- Scoped integration clients (hashed one-time secret, scopes, rotation) and admin UI.
- Default authentication fallback, cross-branch isolation suite, server-authoritative permissions, AI read-only policy.
- Fixes: integration client admin calls no longer hit the password rate limit (D1); `SerializableRetry` removes false 409 conflicts on postings into independent cashboxes (D2); select accessible names and focus outline (D3).
- Backup/restore verification, performance measurements, secret scan of full history (0 unreviewed findings), third-party license inventory.
- Version 1.0.0 across backend, frontend, UI and OpenAPI; image tags `:1.0.0` in compose files.

## Tests (2026-12-09)

Build 0 warnings/0 errors, xUnit 446/446, frontend 31/31, full `node tests/run-all.mjs` including V11 finance 10/10, ERP 9/9, security 10/10, isolation 9/9; browser workday 17/17.

## Open blockers

Docker run, off-host backup, licensing (LICENSE, QuestPDF eligibility), write-load targets, accounting form validation, real Ollama answer, Tajik review, accessibility tools run, PR and branch protection. Details: [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md), [REQUIREMENTS_MATRIX.md](REQUIREMENTS_MATRIX.md).
