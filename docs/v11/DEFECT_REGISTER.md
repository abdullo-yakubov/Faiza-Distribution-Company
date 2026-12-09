# V11 defect register

| Defect | Root cause / impact | Reproduction / verification | Status |
|---|---|---|---|
| D-V11-001 | Backdated shifts may alter historical cash balances | Added backdated shift and closed-period server guards; disposable DB reproduction pending | IN_PROGRESS |
| D-V11-002 | Inter-cashbox transfers lack proven approval enforcement | Atomic posting and duplicate protection exist; approval workflow not implemented | IN_PROGRESS |
| D-V11-003 | Period closure/reopening lacks consolidated evidence | Added closure/reopening API and migration; concurrency and DB suite pending | IN_PROGRESS |
| D-V11-004 | PCO/RCO numbering gaps may permit inconsistent sequences | Posted/unposted/cancelled sequence reconciliation | OPEN |
| D-V11-005 | Refresh-token race across tabs is not conclusively proven or fixed | Parallel 401 refresh test plus server concurrency test | OPEN |
| D-V11-006 | Default authorization fallback may not cover new endpoints | Added fallback policy and public-route allowlist; security sweep passed | VERIFIED |
| D-V11-007 | AI boundary needs server-side proof | Read-only tool policy, prompt injection, and endpoint access test | OPEN |
| D-V11-008 | CRM branch isolation needs end-to-end verification | Cross-branch create/read/update/delete test; V11 ERP stream added own-orders scoping for reservations, shipment details and returns but no CRM cross-branch suite | OPEN |
| D-V11-009 | Integration API lacks proven dedicated service authentication | Service identity, scope, secret rotation, and audit test | OPEN |
| D-V11-010 | Ledger posting loads or processes excessive history | Query plan, instrumentation, and reconciliation benchmark | OPEN |
| D-V11-011 | AccessMiddleware database cost may be excessive | Per-request query count and latency measurement | OPEN |
| D-V11-012 | ERP server pagination/filtering is incomplete or inconsistent | ListQuery applied to all large ERP lists incl. sales orders; UI on usePagedList; tests/v11-erp.mjs (contract, compatibility, roles) written but not yet run | IN_PROGRESS |
| D-V11-013 | Large tables lack justified virtualization | Server pages cap rendered rows at 100, so virtualization is not justified (F-021 decision); responsive 320-1920 px styles added; large-dataset browser test pending | IN_PROGRESS |
| D-V11-014 | Backup/restore and off-host recovery are not demonstrated | Isolated restore and 3-2-1 evidence | OPEN |
| D-V11-015 | Monitoring, tracing, and alerting are incomplete | Health, metrics, logs, trace, and alert evidence | OPEN |
| D-V11-016 | Real Ollama validation remains incomplete | Controlled real-model test in available environment | OPEN |
| D-V11-017 | Dependencies, license, and repository metadata require resolution | Audits, LICENSE, SECURITY.md, Release, and owner decisions | OPEN |

