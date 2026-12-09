# V11 defect register

| Defect | Root cause / impact | Reproduction / verification | Status |
|---|---|---|---|
| D-V11-001 | Backdated shifts may alter historical cash balances | Backdated shift and closed-period server guards; `ledger-integrity.mjs` check "backdated shifts and postings are blocked" (F-001); closed-period transfer refusal added to `tests/v11-finance.mjs`, not yet executed | IN_PROGRESS |
| D-V11-002 | Inter-cashbox transfers lack proven approval enforcement | Fixed in code: threshold -> pending_approval draft -> independent approval -> atomic posting; self-decision refused by API and DB constraint; xUnit pass; DB proof (`tests/v11-finance.mjs`: self-approval, concurrent approvals, retries, rejection) not yet executed | IN_PROGRESS |
| D-V11-003 | Period closure/reopening lacks consolidated evidence | API + UI added; `tests/v11-finance.mjs` covers close/overlap/RBAC/independent reopen/audit and rollback of approval in a closed period; not yet executed | IN_PROGRESS |
| D-V11-004 | PCO/RCO numbering gaps may permit inconsistent sequences | Reconciliation report `/api/reports/document-numbering` + xUnit; DB check in `tests/v11-finance.mjs` not yet executed; concurrent allocation test pending | IN_PROGRESS |
| D-V11-005 | Refresh-token race across tabs is not conclusively proven or fixed | Fixed in 053e633 (cross-tab lock, superseded-token classification without issuing tokens); unit and frontend tests pass; live multi-tab run pending | FIXED_PENDING_VERIFICATION |
| D-V11-006 | Default authorization fallback may not cover new endpoints | Added fallback policy and public-route allowlist; security sweep passed | VERIFIED |
| D-V11-007 | AI boundary needs server-side proof | Server policy in 20ac51b; unit tests pass; API refusal/audit case in `tests/v11-security.mjs` not yet run | FIXED_PENDING_VERIFICATION |
| D-V11-008 | CRM branch isolation needs end-to-end verification | Cross-branch create/read/update/delete test; V11 ERP stream added own-orders scoping for reservations, shipment details and returns but no CRM cross-branch suite | OPEN |
| D-V11-009 | Integration API lacks proven dedicated service authentication | Scoped service clients with hashed secrets, rotation, audit and rate limit added; xUnit pass; API scope/rotation suite `tests/v11-security.mjs` not yet run | FIXED_PENDING_VERIFICATION |
| D-V11-010 | Ledger posting loaded the whole posted ledger of the cashbox on every posting | Fixed in code (7299f6e): one-row window query, equivalence unit tests; benchmark scripts/perf/ledger-bench.mjs and API checks not run | IN_PROGRESS |
| D-V11-011 | AccessMiddleware issued 4-6 database reads per authenticated request | Fixed in code (1ca492c): one read by code analysis, no cache; revocation API checks and latency measurement pending | IN_PROGRESS |
| D-V11-012 | ERP server pagination/filtering is incomplete or inconsistent | ListQuery applied to all large ERP lists incl. sales orders; UI on usePagedList; tests/v11-erp.mjs (contract, compatibility, roles) written but not yet run | IN_PROGRESS |
| D-V11-013 | Large tables lack justified virtualization | Server pages cap rendered rows at 100, so virtualization is not justified (F-021 decision); responsive 320-1920 px styles added; large-dataset browser test pending | IN_PROGRESS |
| D-V11-014 | Backup/restore and off-host recovery are not demonstrated | 3-2-1 and restore-drill scripts with RTO/RPO measurement and unit tests added; drill not executed yet; off-host target and independent host BLOCKED_OWNER_ACTION | PARTIAL |
| D-V11-015 | Monitoring, tracing, and alerting are incomplete | Correlation ids, protected `/metrics`, optional OTLP, health probes and Prometheus alert rules (promtool check in CI); live alert delivery not demonstrated | IMPLEMENTED |
| D-V11-016 | Real Ollama validation remains incomplete | Controlled real-model test needs a resource-capable environment (see NOT_IMPLEMENTED); not in this stream | BLOCKED_OWNER_ACTION |
| D-V11-017 | Dependencies, license, and repository metadata require resolution | Audits clean, patch updates applied, SECURITY.md added; LICENSE, QuestPDF terms and Release are owner decisions | PARTIAL |

