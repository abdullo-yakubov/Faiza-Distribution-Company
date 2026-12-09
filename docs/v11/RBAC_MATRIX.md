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

V11 additions: integration clients are admin-only; the numbering report is read-only for accountant, manager and auditor; transfer approval is separated from creation (the approver must differ from the author, enforced by API 403 and DB constraint `CK_Transfers_IndependentDecision`). Isolation of these rules is covered by `tests/v11-isolation.mjs` (admin routes 403 for other roles) and `tests/v11-finance.mjs`.
