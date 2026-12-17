# FAIZA V1.0.1 Phase 01 — handoff

Target version: **1.0.1**. State: uncommitted working copy on `main` (base `ce42486`). Nothing is committed, tagged, pushed or deployed.

## Implemented

| Area | Where |
|------|-------|
| 18 canonical roles, permission registry, duty conflicts | `Application/Services/PermissionRegistry.cs`, `RBAC_MATRIX.md` |
| Server permission checks, branch scope, delegation | `Api/Authorization/PermissionAccess.cs` |
| Organization: departments, positions, assignments, cycle protection, delegation | `Controllers/Enterprise/`, `ORGANIZATIONAL_STRUCTURE.md` |
| Modules M01–M10 | `Controllers/Enterprise/`, `frontend/src/pages/modules/` |
| Purchase requests with fail-closed approval limits | `PurchaseApprovalRules.cs`, `/api/procurement/requests` |
| Tailwind 4, Motion, Radix, shared components, Navy/Royal Blue palette | `FRONTEND_DESIGN_SYSTEM.md` |
| Server-driven module menu, RU/TG/EN texts | `ModuleSections`, `i18n/*-v101-enterprise.js` |

Decisions: `DECISIONS.md` (D1–D17).

## Migration

`20261211054856_EnterpriseOrganization` — additive only: six new tables, no change to existing data; `Down` drops those six tables. Applied to the **test database only**. Back up before applying it anywhere else.

The new roles are added by the idempotent role seed. No existing user receives a new role.

## Other uncommitted work in the same copy

Employee activity tracking was already uncommitted before this phase and is not part of it: `EmployeeActivityEndpoints.cs`, `ActivityRetentionService.cs`, migration `20261211120000_EmployeeActivity`, `ActivityPage.jsx`, `PersonalReminders.jsx`, `useActivityPulse.js`, `i18n/*-activity.js`, `utils/activity.js`, `utils/employeeAddress.js`, `docs/EMPLOYEE_ACTIVITY_SPEC.md`, `tests/v12-activity.mjs`, plus edits in HR, profile and user files. Review and commit it separately.

## Remaining and known limits

- **No per-warehouse isolation.** The system has no user-to-warehouse assignment, so a storekeeper is not restricted to particular warehouses.
- Department scope is applied to objectives only. Branch scope is derived from assigned cashboxes (D13).
- Older endpoints keep role attributes; the registry governs V1.0.1 endpoints (D3). Delegation does not extend to older financial approvals (D11).
- No approval limits are seeded: purchase requests cannot be approved until limits are configured (D10).
- No margin or gross profit indicators (D14).
- Accessibility is checked automatically (labels, overflow, contrast tokens). No screen reader or full WCAG 2.2 AA audit was done.

## Test commands

Run from the repository root. API suites wipe the `public` schema of the `_test` database and need port 5081.

```bash
dotnet build backend/FaizaDistribution.sln
dotnet test backend/tests/FaizaDistribution.UnitTests --no-build
npm --prefix frontend test
npm --prefix frontend run build
node tests/run-all.mjs
node tests/e2e/workday.mjs
node tests/e2e/v101-modules.mjs --screenshots=<dir>
```

## Test results

Run on 2026-12-11 against the local test database.

| Check | Result |
|---|---|
| `dotnet build` | PASS, 0 warnings, 0 errors |
| xUnit | PASS 531/531 (baseline 506) |
| Frontend tests | PASS 57/57 (baseline 52/53) |
| `vite build` | PASS |
| `v101-enterprise` (new) | PASS 17/17 |
| `v101`, `v11-security`, `v11-roles`, `v11-hr` | PASS 32/32, 10/10, 9/9, 20/20 |
| `integration`, `security`, `catalog`, `ledger-integrity`, `features` | PASS 48, 23, 92, 13, 8; no failures |
| `v81`, `v10`, `v1011`, `v1012` | PASS 19, 15, 10, 16; no failures |
| `v11-performance`, `v11-finance`, `v11-erp`, `v11-isolation`, `v11-notifications`, `v12-activity` | PASS 7, 10, 10, 9, 9, 3; no failures |
| `e2e/workday` | PASS, all 18 steps |
| `e2e/v101-modules` (new) | PASS, all 18 roles |
| Docker build, real Ollama (`ollama-real`), screen reader | NOT RUN |

The build, unit, frontend, `v101-enterprise`, `v101`, `v11-security`, `v11-roles`, `v11-hr` and both e2e checks ran after the last code change. The other API suites ran in the full pass before the last small fixes (driver access to `/api/organization/me`, notification bell for HR, header layout under 400 px); `run-all` was not repeated as a single command afterwards.

The interface still shows the version label `v1.0.0`: the version number was not changed, because releasing is outside this phase.

## Bundle size, before → after

| Chunk (kB, gzip in brackets) | Before | After |
|---|---|---|
| index.js | 293.37 (90.08) | 293.36 (90.29) |
| charts | 389.57 (114.89) | 389.58 (114.90) |
| icons | 289.09 (66.62) | 289.12 (66.64) |
| en dictionary | 150.39 (44.41) | 179.22 (51.76) |
| tg dictionary | 198.18 (47.40) | 235.42 (55.44) |
| CSS, bytes | 148 461 | about 155 700 |

New lazy chunks, loaded with the new modules: shared kit 86 kB (31), Motion features 111 kB (40), layout animation 29 kB (11). Regressions: larger dictionaries (+7–8 kB gzip each) and about 7 kB more CSS.

## For the independent auditor

1. Compare `RBAC_MATRIX.md` with `PermissionRegistry.cs`, then try each denied action through the API, not the UI.
2. Try cross-branch access by id on `/api/command-center/*`, `/api/procurement/requests/*`, `/api/distribution/my-trips/*`.
3. Try self-approval and approval without a configured limit.
4. Try delegating more than the delegator holds, and using a delegation after it is revoked or expired.
5. Check that `superadmin` and `admin` cannot post financial documents when duties are separated.
6. Apply the migration to a copy of real data and confirm ledger totals are unchanged.
