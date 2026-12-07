# V11 operations runbook

## Startup

- Check PostgreSQL health.
- Check pending migrations.
- Run Migrator before API deployment.
- Check API and frontend health.

## Routine

- Review backup logs and retention.
- Review failed integrations and audit anomalies.
- Review PostgreSQL slow queries and lock conflicts.
- Review disk, database and key-volume usage.

## Recovery

- Stop writes before restore.
- Restore to an isolated environment.
- Verify migration history and financial invariants.
- Record RPO/RTO and affected operations.
- Resume only after acceptance.
