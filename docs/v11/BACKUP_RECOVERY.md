# V11 backup and recovery

## Existing mechanisms

- `pg_dump` backup and isolated restore-test support.
- Encrypted backup configuration and restore verification.
- Separate restore database support.

## Requirements

- Three copies, two media/environments, one off-host copy.
- Independent credentials and encrypted key management.
- Retention, checksums, scheduling, failure alerting and verification.
- Restore into an isolated database and independent host.
- Verify migration history, documents, balances, users, RBAC, audit and application operation.

## Pilot objectives

- RPO <= 24 hours.
- RTO <= 2 hours.
- Production objectives require owner agreement and verified infrastructure.

## Current status

Isolated restore and backup tests exist; off-host storage, independent host recovery and measured RPO/RTO are blocked on infrastructure.
