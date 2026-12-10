# V11 RBAC matrix (derived from code)

The earlier `docs/v10/RBAC_MATRIX.md` referenced by README and CLAUDE.md is not present in this checkout; this file is derived from the `[Authorize(Roles=...)]` attributes in `backend/src/FaizaDistribution.Api/Controllers/` and `Authorization/ErpRoles.cs`. Roles: `admin, accountant, cashier, manager, auditor` plus ERP roles `storekeeper, sales_rep, logistician, marketer` (ERP-only users reach only distribution, profile and reference routes; otherwise 403 `erp_scope`). Cashbox and branch scope still apply on top of roles; admin sees everything. Only routes reviewed for this pass are listed; verify others against the code.

| Route group | admin | accountant | cashier | manager | auditor |
|---|---|---|---|---|---|
| Operations create/edit/delete/post | yes | yes | yes | no | no |
| Operation reversal | yes | yes | no | no | no |
| Shift open/close | see `ShiftRoles` in ShiftEndpoints.cs | | | | |
| Shift difference review | no | yes | no | yes | no |
| Financial periods list | yes | yes | no | yes | no |
| Financial period close / reopen (reopen by a different employee, reason required) | yes | yes | no | no | no |
| Transfer create | yes | yes | yes | no | no |
| Transfer approve / reject (independent approver, rejection reason required) | yes | yes | no | no | no |
| Transfer approvals queue | yes | yes | yes | no | yes |
| Transfer approval settings: read / change | yes / yes | yes / no | no | yes / no | yes / no |
| PKO/RKO numbering report `GET /api/reports/document-numbering` | yes | yes | no | yes | yes |
| Cash reports (ReportEndpoints) | yes | yes | no | yes | yes |
| Integration clients `/api/integration-clients` (create, rotate, finish, deactivate, history) | yes | no | no | no | no |
| Security settings: read / change | yes / yes | no | no | no | yes / no |
| Security overview, audit integrity, audit CSV export | yes | no | no | no | yes |
| System health | yes | no | no | no | no |

## Role hierarchy and least privilege (V11)

New roles: `superadmin` (Супер-администратор), `director` (Директор), `chief_accountant` (Главный бухгалтер), `branch_manager` (Руководитель филиала), `hr` (Кадры). They are seeded at API start together with the older roles (`ApiEndpoints.Seed`, no EF migration needed: `Roles` is reference data).

Composite roles are stored together with their base roles (`RoleRules.Expand`), so every existing `[Authorize(Roles=...)]`, DB lookup and the sidebar keep working: `superadmin` = `admin` + `superadmin`; `chief_accountant` = `accountant` + `chief_accountant`; `branch_manager` = `manager` + `branch_manager` (cashbox-derived branch scope, as manager); `director` = `auditor` + `director`.

| Capability | superadmin | admin | director | chief_accountant | branch_manager | hr |
|---|---|---|---|---|---|---|
| Grant / revoke `admin`, `superadmin` (needs `confirmPassword`) | yes | no (403) | no | no | no | no |
| Modify, deactivate, reset password / 2FA, sessions, cash access of an admin or superadmin | yes | no (403) | no | no | no | no |
| Create / edit / deactivate / reset ordinary users, cash access | yes | yes | no | no | no | no |
| Last active superadmin: deactivate or demote | 409 | 409 | - | - | - | - |
| Security settings `PUT /api/settings/security`, restore-test, integration clients | yes | no (403) | no | no | no | no |
| Transfer approval threshold, approval limits | yes | yes | no | yes | no | no |
| Approve / reject operations, payment requests and transfers | yes | yes | yes (all branches) | yes | yes (own cashboxes) | no |
| Read finance, reports, analytics, distribution, audit | all | all | all branches (auditor scope + all cashboxes) | accountant scope | manager scope | no |
| Employee directory `GET /api/users` (without login, 2FA and password flags) | full | full | no | no | no | yes |
| Section `hr` | yes | yes | no | no | no | yes |
| See another employee's phone numbers (HR card) | yes | no | yes | no | no | yes |
| Change an employee's phone numbers `PUT /api/hr/employees/{id}` | yes | no | no | no | no | yes |
| Set both numbers when creating an account `POST /api/users` | yes | yes | no | no | no | no |

Phone numbers: every employee sees their own (`GET /api/hr/me`, read-only). The employee list exposes only the flag `contactsMissing`, never the numbers; audit rows record changed field names, not values. Covered by `tests/v11-hr.mjs`.

Rules: users are never deleted, only deactivated; every role change is audited (`user_roles_changed`, denied attempts as `user_role_change_denied` / `user_modify_denied`). Existing installations: at start the first administrator (`Seed__AdminLogin`, otherwise the oldest active admin) receives `superadmin` in addition to `admin` when nobody holds it yet. `hr` is limited by `ErpRoles.Allows` (403 `erp_scope` elsewhere); hidden sections answer 403, not 404, to stay compatible with existing tests. API suite: `tests/v11-roles.mjs`; unit tests: `RoleRulesTests`; UI matrix: `frontend/tests/permissions.test.js`.

V11 additions: integration clients are admin-only; the numbering report is read-only for accountant, manager and auditor; transfer approval is separated from creation (the approver must differ from the author, enforced by API 403 and DB constraint `CK_Transfers_IndependentDecision`). Isolation of these rules is covered by `tests/v11-isolation.mjs` (admin routes 403 for other roles) and `tests/v11-finance.mjs`.
