# V11 known limitations

Authoritative status per requirement: [REQUIREMENTS_MATRIX.md](REQUIREMENTS_MATRIX.md). Blocked items with owner actions: [NOT_IMPLEMENTED.md](NOT_IMPLEMENTED.md) and [FINAL_READINESS_REPORT.md](FINAL_READINESS_REPORT.md).

- **Docker**: build, start and smoke test run in GitHub Actions; restart persistence of the volumes is not tested automatically.
- **Write load**: write p95 at 25/50 virtual users is 0.94 s / 1.98 s, mixed-load conflict rate 32% / 58% (targets missed). Measured on a loaded laptop with synthetic data; see [PERFORMANCE_REPORT.md](PERFORMANCE_REPORT.md).
- **Backups**: the second copy goes to another disk or USB drive (`FAIZA_BACKUP_SECOND_DIR`); no cloud copy and no restore on an independent host. Restore to a separate DB is proven ([BACKUP_RESTORE.md](BACKUP_RESTORE.md)).
- **AI assistant**: real Ollama model answer not validated (RAM). Behaviour is tested against a fake Ollama server.
- **Licensing**: the project has no LICENSE file. QuestPDF is used under the Community license for an educational project; commercial use needs a new check ([THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md)).
- **Accounting forms**: PKO/RKO printed forms carry an educational label; no professional validation.
- **Accessibility**: static audit only; no axe or screen-reader run ([ACCESSIBILITY_REPORT.md](ACCESSIBILITY_REPORT.md)).
- **Localization**: Tajik strings were proofread by AI, not by a native speaker ([TAJIK_REVIEW.md](TAJIK_REVIEW.md)).
- **Repository**: branch protection and a staging environment are not configured.
- **Product serial numbers**: goods are tracked by lot and expiry date; per-unit serial numbers exist only for trade equipment.
- **Telephony**: no telephony provider is connected. The HR card offers two explicit `tel:` links (primary and secondary number); the system cannot detect a call result, so automatic failover to the second number is BLOCKED_EXTERNAL.
- **Legacy contacts**: employees created before the two-number rule may have no numbers; they are flagged in the HR list and card until HR fills them in. Numbers are never generated.
- **1C exchange (stage 1.1)**: checked only with the simulator `scripts/simulate-1c.mjs`. `integrations/1c/FaizaExchange.bsl` has not been compiled or run in a real 1C database. A temporary 1C failure (for example a table lock) is acknowledged as rejected and must be repeated manually with `ПовторитьОтклоненные()`.
- **QR on cash orders (stage 1.1)**: the code opens the verification page at the configured address; a phone can open it only if that address is reachable over the network, and the viewer must sign in.
- **Endpoint transactions (technical debt)**: 28 endpoint files still open database transactions themselves (78 places); moving them into services is planned file by file, see [DECISIONS.md](../v1.1/DECISIONS.md).
- **CSS size**: the main style sheet is 126 KB (25 KB gzip); the 100 KB target was not reached.
- **Monitoring**: Prometheus rules exist; Grafana dashboards and live alert delivery are not demonstrated.
