# V11 security audit

## Verified

- Anonymous access is denied by the default authorization fallback.
- Login, refresh, recovery, Apple status/start/callback and health probes have explicit public allowlist entries.
- CSRF header and foreign-Origin checks pass in the security suite.
- Refresh reuse revokes successor sessions and logout/session reset behavior passes tests.
- Cashbox access and role boundaries pass security and catalog suites.
- Secret scan and `.env.example` controls remain in CI.

## In progress

- Refresh-token cross-tab race proof.
- AI read-only boundary evidence on all assistant and outbox paths.
- Integration service identity and scoped service authentication.
- Server-authoritative permission parity for every ERP route.
- Password hashing, rate limiting and CSRF production configuration review.

## External blockers

- Independent penetration testing.
- Production credential rotation and key-management evidence.
- Branch protection and GitHub administrator configuration.
