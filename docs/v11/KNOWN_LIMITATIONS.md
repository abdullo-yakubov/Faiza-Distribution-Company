# V11 known limitations

Authoritative status per requirement: [REQUIREMENTS_MATRIX.md](REQUIREMENTS_MATRIX.md). Blocked items with owner actions: [NOT_IMPLEMENTED.md](NOT_IMPLEMENTED.md) and [FINAL_READINESS_REPORT.md](FINAL_READINESS_REPORT.md).

- **Docker**: build, compose, smoke test and restart persistence were not executed (Docker Desktop stopped, ~0.5 GB free RAM). Image tags `faiza-distribution-api/web/migrator:1.0.0` exist only in the compose files.
- **Write load**: write p95 at 25/50 virtual users is 0.94 s / 1.98 s, mixed-load conflict rate 32% / 58% (targets missed). Measured on a loaded laptop with synthetic data; see [PERFORMANCE_REPORT.md](PERFORMANCE_REPORT.md).
- **Backups**: no off-host copy (rclone not installed) and no restore on an independent host. Restore to a separate DB is proven ([BACKUP_RESTORE.md](BACKUP_RESTORE.md)).
- **AI assistant**: real Ollama model answer not validated (RAM). Behaviour is tested against a fake Ollama server.
- **Licensing**: no LICENSE file; QuestPDF Community eligibility unconfirmed ([THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md)).
- **Accounting forms**: PKO/RKO printed forms carry an educational label; no professional validation.
- **Accessibility**: static audit only; input border contrast 1.4:1; no axe or screen-reader run ([ACCESSIBILITY_REPORT.md](ACCESSIBILITY_REPORT.md)).
- **Localization**: 216 Tajik strings await native-speaker review ([TAJIK_REVIEW.md](TAJIK_REVIEW.md)).
- **Repository**: no merge, tag or release; draft PR not created; branch protection and staging absent.
- **Telephony**: no telephony provider is connected. The HR card offers two explicit `tel:` links (primary and secondary number); the system cannot detect a call result, so automatic failover to the second number is BLOCKED_EXTERNAL.
- **Legacy contacts**: employees created before the two-number rule may have no numbers; they are flagged in the HR list and card until HR fills them in. Numbers are never generated.
- **Monitoring**: Prometheus rules exist; Grafana dashboards and live alert delivery are not demonstrated.
