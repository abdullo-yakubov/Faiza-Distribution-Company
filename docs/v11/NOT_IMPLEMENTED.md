# V11 unimplemented and blocked items

| Area | Status | Blocker / remaining work |
|---|---|---|
| Transfer approval workflow | IN_PROGRESS | Existing atomic posting exists, but draft/approval/threshold/self-approval UI and service workflow remain |
| PCO/RCO reconciliation | NOT_STARTED | Number sequence audit and disposable DB concurrency checks |
| Accounting/legal validation | BLOCKED_OWNER_ACTION | Official professional requirements and approved forms |
| Tajik localization QA | BLOCKED_OWNER_ACTION | Qualified Tajik linguistic reviewer |
| Real Ollama | BLOCKED_OWNER_ACTION | Resource-capable environment and real model |
| 3-2-1 off-host backup | BLOCKED_OWNER_ACTION | Scripts ready (`scripts/backup/backup-321.mjs`, rclone target via `FAIZA_BACKUP_REMOTE`); owner must provide external storage, separate credentials and key custody |
| RPO/RTO | NOT_MEASURED | `scripts/backup/restore-verify.mjs` measures them; first drill run and an independent recovery host are pending |
| Load testing | NOT_EXECUTED | `tests/load/read-mix.mjs` ready for a local synthetic stand; no results yet; write-load scenario not implemented |
| GitHub branch protection/Release | BLOCKED_OWNER_ACTION | CI gates exist in `.github/workflows/verify.yml`; required checks, branch protection, staging and Release need repository administration |
| QuestPDF licensing | BLOCKED_OWNER_ACTION | Licence terms and QuestPDF 2026.9 update need the owner decision; LICENSE file intentionally not created |
| Grafana dashboards / Alertmanager | NOT_IMPLEMENTED | Prometheus rules exist (`deploy/monitoring/`); dashboards, notification routing and live alert evidence need monitoring infrastructure |
