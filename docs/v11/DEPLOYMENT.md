# V11 deployment summary

Full procedures: [DEPLOYMENT_GUIDE.md](DEPLOYMENT_GUIDE.md), [OPERATIONS_RUNBOOK.md](OPERATIONS_RUNBOOK.md), [BACKUP_RESTORE.md](BACKUP_RESTORE.md).

## Status

- Local run (`node scripts/pg-start.mjs`, `npm run setup`, `FAIZA_API_PORT=5090 FAIZA_WEB_PORT=5190 npm run dev`): verified 2026-12-09, including the browser E2E workday 17/17.
- Docker (`docker-compose.yml`, `docker-compose.production.yml`): **BLOCKED**. Build, compose, smoke and restart persistence were not executed in this pass because Docker Desktop was stopped and only ~0.5 GB RAM was free. The owner must start Docker Desktop with enough free RAM and run the stand.
- Off-host backup and independent recovery host: BLOCKED (rclone not installed, no storage).
- Production: NOT READY (see [FINAL_READINESS_REPORT.md](FINAL_READINESS_REPORT.md)).

## Image tags (compose files)

`faiza-distribution-api:1.0.0`, `faiza-distribution-web:1.0.0`, `faiza-distribution-migrator:1.0.0`. The public version is 1.0.0 (backend assembly, `package.json`, UI footer/login, OpenAPI title "FAIZA Distribution Company API"); the internal milestone is V11.0.0.

## Secrets

Never commit credentials. `.env.example` keeps `SEED__ADMINPASSWORD` empty; the first administrator must change the password and enrol 2FA at first login.
