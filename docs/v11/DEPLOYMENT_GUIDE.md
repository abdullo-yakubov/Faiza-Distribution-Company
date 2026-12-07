# V11 deployment guide

## Supported deployment

Use Docker Compose only for the documented local/integration environment. Production deployments require the dedicated Migrator, HTTPS, trusted forwarded headers, secrets and persistent volumes.

## Required steps

1. Configure PostgreSQL and restore-test databases.
2. Apply migrations through `FaizaDistribution.Migrator`.
3. Start the API after migration success.
4. Start the frontend behind the production reverse proxy.
5. Verify `/health/live`, `/health/ready` and `/health`.
6. Verify login, 2FA, backup and audit paths.
7. Publish only after build and quality gates pass.

## Rollback

Rollback application containers without deleting recorded financial data. Database rollback requires tested migration-specific recovery and owner approval.
